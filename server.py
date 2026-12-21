"""Single-user local Blender bridge. Only open trusted, packed scenes."""
import asyncio
from time import monotonic
import hashlib
import sys
import json
import math
import os
import re
import shutil
import subprocess
from contextlib import asynccontextmanager
from threading import Lock
from typing import Literal
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from project_files import save_project
from render_files import output_folder, save_frame
from session_cache import discard, session_cache

ROOT = Path(__file__).resolve().parent
CACHE = cache_lock = worker = None
scene_lock = Lock()
jobs = {}
guide_batches = {}


def sweep(now):
    # Claimed models stay live until released. Never expire queued/running work.
    with scene_lock:
        finished = []
        for key, job in jobs.copy().items():
            completed = job.get("_finished")
            if completed is None:
                continue
            if "key" in job and job["status"] == "done":
                if not job.get("_claimed") and now - completed > 1800:
                    jobs.pop(key)
                    worker.submit(discard, CACHE / key)
            else:
                finished.append((completed, key))
        for index, (completed, key) in enumerate(sorted(finished, reverse=True)):
            if now - completed > 86400 or index >= 100:
                jobs.pop(key, None)
        for key, batch_info in guide_batches.copy().items():
            if now - batch_info["touched"] > 3600 and not batch_info["active"]:
                guide_batches.pop(key, None)


async def maintain_cache():
    while True:
        await asyncio.sleep(60)
        sweep(monotonic())


@asynccontextmanager
async def lifespan(app):
    global CACHE, cache_lock, worker
    with session_cache() as (CACHE, cache_lock):
        try:
            # Drain queued Blender work before the cache context deletes its inputs.
            with ThreadPoolExecutor(max_workers=1) as worker:
                cleanup = asyncio.create_task(maintain_cache())
                try:
                    yield
                finally:
                    cleanup.cancel()
                    await asyncio.gather(cleanup, return_exceptions=True)
        finally:
            jobs.clear()
            guide_batches.clear()
            CACHE = cache_lock = worker = None


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.middleware("http")
async def local_only(request: Request, call_next):
    if request.method != "GET" and (
        request.headers.get("x-stillframe") != "1"
        or request.headers.get("origin", str(request.base_url).rstrip("/")) != str(request.base_url).rstrip("/")
    ):
        return JSONResponse({"detail": "Use the local PreViz Studio app."}, 403)
    return await call_next(request)


@app.get("/")
def home():
    return FileResponse(ROOT / "dist/index.html")


@app.get("/api/health")
def health():
    return {"service": "PreViz Studio", "exports": True, "blender": bool(shutil.which(os.getenv("BLENDER", "blender")))}


class ModelReference(BaseModel):
    name: str = Field(min_length=1, max_length=512)
    sha256: str | None = Field(pattern=r"^[0-9a-f]{64}$")


class Project(BaseModel):
    format: Literal["PreViz Studio"]
    version: Literal[1]
    model: ModelReference
    savedAt: str
    cameras: dict
    settings: dict


@app.post("/api/projects")
def write_project(project: Project, backup: bool = False):
    try:
        return {"path": save_project(ROOT, project.model_dump(), backup)}
    except (ValueError, OSError):
        raise HTTPException(500, "Could not save the project. Check disk space and permissions.")


def blender(folder, source, script, output, *, collect=None):
    command = [
        os.getenv("BLENDER", "blender"), "--background", "--factory-startup",
        "--disable-autoexec", str(source), "-t", str(min(8, os.cpu_count() or 4)), "--python-exit-code", "1",
        "--python", str(ROOT / "scripts" / script), "--", str(output)
    ]
    # Keep the session locked if the server dies before Blender exits.
    inherited = (cache_lock.fileno(),) if cache_lock and os.name == "posix" else ()
    with (folder / "blender.log").open("wb") as log:
        with subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, cwd=folder,
                              pass_fds=inherited) as process:
            deadline = monotonic() + 3600
            try:
                while True:
                    try:
                        code = process.wait(timeout=.25 if collect else 3600)
                        break
                    except subprocess.TimeoutExpired:
                        if collect and collect():
                            deadline = monotonic() + 3600
                        if monotonic() >= deadline or not collect:
                            raise subprocess.TimeoutExpired(command, 3600)
                if code:
                    raise subprocess.CalledProcessError(code, command)
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()


def render_attempt(folder, source):
    blender(folder, source, "render.py", folder)
    if not (folder / "still.png").is_file():
        raise RuntimeError("Missing render")


def cycles(job, folder, source):
    job["status"] = "Rendering in Cycles"
    device = folder / "device.txt"
    if job.get("cpuFallback"):
        (folder / "force-cpu").touch()
    try:
        render_attempt(folder, source)
    except (subprocess.SubprocessError, RuntimeError):
        if not device.exists() or device.read_text() != "METAL":
            raise
        # Start clean after a GPU error and avoid repeating it for every batch camera.
        job.update(cpuFallback=True, status="Retrying Cycles on CPU")
        (folder / "still.png").unlink(missing_ok=True)
        (folder / "blender.log").replace(folder / "metal.log")
        (folder / "force-cpu").touch()
        render_attempt(folder, source)


def save_cycles(work, output, shot):
    metadata = shot.metadata
    if metadata is not None:
        metadata.setdefault("render", {}).update(
            device=(work / "device.txt").read_text(), denoise=shot.denoise)
        metadata["colour"] = json.loads((work / "colour.json").read_text())
    return save_frame(output, (work / "still.png").read_bytes(), "cycles",
                      shot.number, metadata, shot.cameraName)


def report_failure(folder, exc):
    # Keep diagnostics in the server terminal before discarding the job files.
    print(f"Blender job {folder.name}: {exc}", flush=True)
    try:
        with (folder / "blender.log").open("rb") as log:
            log.seek(max(0, log.seek(0, os.SEEK_END) - 2048))
            print(log.read().decode(errors="replace"), flush=True)
    except OSError:
        pass


def run(folder, source, preview, shot=None):
    job = jobs[folder.name]
    try:
        if preview:
            job["status"] = "Building GLB preview"
            blender(folder, source, "export_glb.py", folder / "preview.glb")
            job["camera"] = json.loads((folder / "preview.json").read_text())
            job["url"] = f"/api/jobs/{folder.name}/preview.glb"
        else:
            cycles(job, folder, source)
            job["status"] = "Saving PNG"
            output = output_folder(ROOT, shot.modelName)
            image = save_cycles(folder, output, shot)
            job.update(output=str(output), filename=image.name, url=f"/api/jobs/{folder.name}/still.png")
        job["status"] = "done"
    except Exception as exc:
        report_failure(folder, exc)
        job["error"] = ("Blender could not open the set. Check the file and Blender installation."
                        if preview else "Cycles failed. See the Blender log in the local server terminal.")
        if job["status"] == "Saving PNG":
            job["error"] = "Could not save the render in the project’s Renders folder."
        job["status"] = "error"
    finally:
        job["_finished"] = monotonic()
        if not preview or job.get("error"):
            discard(folder)


def new_job():
    folder = CACHE / uuid.uuid4().hex
    folder.mkdir()
    return folder


@app.post("/api/import")
async def load(request: Request, demo: bool = False):
    folder = new_job()
    try:
        return await import_scene(request, folder, demo)
    except BaseException:
        discard(folder)
        raise


async def import_scene(request, folder, demo):
    source = folder / "source.blend"
    digest = hashlib.sha256()
    if demo:
        data = (ROOT / "samples/Courtyard.blend").read_bytes()
        source.write_bytes(data)
        digest.update(data)
    else:
        with source.open("wb") as out:
            async for block in request.stream():
                if out.tell() + len(block) > 512 * 1024**2:
                    raise HTTPException(413, "Set exceeds 512 MiB.")
                digest.update(block)
                out.write(block)
    with source.open("rb") as f:
        if not f.read(8).startswith((b"BLENDER", b"\x28\xb5\x2f\xfd", b"\x1f\x8b")):
            raise HTTPException(400, "Expected a Blender file.")
    jobs[folder.name] = {"status": "Queued", "key": digest.hexdigest()}
    worker.submit(run, folder, source, True)
    return {"id": folder.name}


Vec = tuple[float, float, float]


class Shot(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    modelName: str = "Scene"
    number: int | None = Field(default=None, gt=0, le=2**53 - 1)
    cameraName: str = ""
    metadata: dict | None = None
    resolution: Literal[1280, 1920, 2048, 3840] = 3840
    samples: Literal[2, 16, 64] | None = None
    denoise: bool = False
    originalLighting: bool = False
    position: Vec
    rotation: tuple[float, float, float, float]
    scale: float = Field(gt=0)
    lens: float = Field(ge=1, le=500)
    ratio: float = Field(ge=.5, le=3)
    direction: Vec
    cover: float = Field(default=0, ge=0, le=1)
    energy: float = Field(ge=0, le=10)
    sunColor: Vec
    skyColor: Vec
    ambient: float = Field(ge=0, le=5)


def scene_source(scene_id):
    source_job = jobs.get(scene_id, {})
    if source_job.get("status") != "done" or "key" not in source_job:
        raise HTTPException(404, "Reopen the Blender set to render it.")
    source_job["_claimed"] = True
    return CACHE / scene_id / "source.blend"


@app.post("/api/scenes/{scene_id}/release")
def release_scene(scene_id: str):
    with scene_lock:
        source = scene_source(scene_id)
        jobs.pop(scene_id)
        # The single worker processes this after every render using this source.
        worker.submit(discard, source.parent)
    return {"released": True}


@app.post("/api/scenes/{scene_id}/loaded")
def preview_loaded(scene_id: str):
    with scene_lock:
        folder = scene_source(scene_id).parent
    for name in ("preview.glb", "preview.json", "blender.log"):
        (folder / name).unlink(missing_ok=True)
    return {"loaded": True}


def prepare_shot(folder, shot):
    size = [math.floor(shot.resolution * min(1, aspect) + .5) for aspect in (shot.ratio, 1/shot.ratio)]
    params = shot.model_dump(exclude={"metadata", "modelName", "cameraName", "number"})
    params.update(size=size, samples=shot.samples or int(os.getenv("SAMPLES", "16")))
    (folder / "shot.json").write_text(json.dumps(params))
    return size


@app.post("/api/render/{scene_id}")
def render(scene_id: str, shot: Shot):
    with scene_lock:
        source = scene_source(scene_id)
        folder = new_job()
        try:
            size = prepare_shot(folder, shot)
            jobs[folder.name] = {"status": "Queued", "size": size}
            worker.submit(run, folder, source, False, shot)
        except Exception:
            discard(folder)
            raise
    return {"id": folder.name}


class SavedShot(Shot):
    number: int = Field(gt=0, le=2**53 - 1)


def run_batch(folder, source, shots, output):
    job = jobs[folder.name]
    pending = {}
    saved = set()
    device = folder / "device.txt"

    def collect():
        # Blender only marks a shot complete after closing all of its files.
        count = len(pending)
        while pending:
            name = next(iter(pending))
            work = folder / name
            index, shot = pending[name]
            job.update(batch_camera=name, index=index)
            if not (work / "complete").exists():
                break
            pending.pop(name)
            try:
                if (work / "failed").exists():
                    raise RuntimeError("Blender could not render this camera")
                (work / "device.txt").write_text(device.read_text())
                save_cycles(work, output, shot)
                saved.add(shot.number)
            except Exception as exc:
                report_failure(folder, exc)
            finally:
                discard(work)
        return len(pending) < count

    try:
        for index, shot in enumerate(shots, 1):
            name = f"Camera-{shot.number:02d}"
            work = folder / name
            try:
                work.mkdir()
                prepare_shot(work, shot)
                pending[name] = (index, shot)
            except OSError as exc:
                report_failure(folder, exc)
        while pending:
            collect()
            (folder / "batch.json").write_text(json.dumps(list(pending)))
            job["status"] = "Retrying Cycles on CPU" if job.get("cpuFallback") else "Rendering in Cycles"
            try:
                blender(folder, source, "render.py", folder, collect=collect)
                collect()
                if pending:
                    raise RuntimeError("Incomplete Blender batch")
            except (subprocess.SubprocessError, RuntimeError) as exc:
                collect()
                report_failure(folder, exc)
                if not pending:
                    break
                if device.exists() and device.read_text() == "METAL" and not job.get("cpuFallback"):
                    job["cpuFallback"] = True
                    (folder / "force-cpu").touch()
                    (folder / next(iter(pending)) / "still.png").unlink(missing_ok=True)
                elif device.exists():
                    # Fatal CPU crash. Skip just the interrupted camera.
                    pending.pop(next(iter(pending)))
                else:
                    raise
                device.unlink(missing_ok=True)
    except Exception as exc:
        report_failure(folder, exc)
    finally:
        discard(folder)
        failed = [shot.number for shot in shots if shot.number not in saved]
        job.update(failed=failed, status="done", _finished=monotonic())


def create_output(model):
    try:
        return output_folder(ROOT, model)
    except OSError:
        raise HTTPException(500, "Cannot create a folder in the project’s Renders folder.")


class Guides(BaseModel):
    modelName: str
    frames: dict[str, dict | None] = Field(min_length=1)
    cameraNames: dict[int, str] = Field(default_factory=dict)


@app.post("/api/guides")
def start_guides(plan: Guides):
    output = create_output(plan.modelName)
    key = uuid.uuid4().hex
    with scene_lock:
        guide_batches[key] = dict(output=output, frames=plan.frames, names=plan.cameraNames,
                                  touched=monotonic(), active=set())
    return {"id": key, "output": str(output)}


@app.post("/api/guides/{batch_id}/{number}/{style}")
async def save_guide(batch_id: str, number: int,
                     style: Literal["viewport", "clay", "flat", "depth"], request: Request):
    key = f"{number}-{style}"
    with scene_lock:
        plan = guide_batches.get(batch_id)
        if not plan or key not in plan["frames"] or key in plan["active"] or not 0 <= number < 2**53:
            raise HTTPException(404, "Unknown batch or camera.")
        plan["active"].add(key)
    try:
        image = await upload_frame(plan, key, number, style, request)
        plan["frames"].pop(key)
        return {"saved": True, "filename": image.name}
    finally:
        with scene_lock:
            plan["active"].remove(key)
            plan["touched"] = monotonic()
            if not plan["frames"]:
                guide_batches.pop(batch_id, None)


async def upload_frame(plan, key, number, style, request):
    data = bytearray()
    async for block in request.stream():
        if len(data) + len(block) > 64 * 1024**2:
            raise HTTPException(413, "Preview exceeds 64 MiB.")
        data.extend(block)
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or not data.endswith(b"IEND\xaeB`\x82"):
        raise HTTPException(400, "Expected a PNG image.")
    try:
        return await asyncio.to_thread(save_frame, plan["output"], data, style, number,
                                       plan["frames"][key], plan["names"].get(number, ""))
    except OSError:
        raise HTTPException(500, "Could not save the preview PNG.")


@app.post("/api/batch/{scene_id}")
def batch(scene_id: str, shots: list[SavedShot]):
    if not shots or len({shot.number for shot in shots}) != len(shots):
        raise HTTPException(400, "Choose saved cameras with unique numbers.")
    with scene_lock:
        source = scene_source(scene_id)
        output = create_output(shots[0].modelName)
        folder = new_job()
        jobs[folder.name] = {"status": "Queued", "total": len(shots), "output": str(output)}
        worker.submit(run_batch, folder, source, sorted(shots, key=lambda shot: shot.number), output)
    return {"id": folder.name}


@app.get("/api/jobs/{job_id}")
def progress(job_id: str):
    state = {k: v for k, v in jobs.get(job_id, {}).copy().items() if not k.startswith("_")}
    if not state:
        raise HTTPException(404, "Job expired. Reopen your set.")
    work = CACHE / job_id
    device = work / "device.txt"
    if state["status"] == "Rendering in Cycles":
        try:
            backend = device.read_text()
        except FileNotFoundError:
            backend = None
        if backend:
            state["status"] += " · " + ("Metal GPU" if backend == "METAL" else "CPU")
    if state["status"].startswith(("Rendering in Cycles", "Retrying Cycles")):
        try:
            with (work / "blender.log").open("rb") as log:
                log.seek(max(0, log.seek(0, os.SEEK_END) - 4096))
                matches = re.findall(rb"(?:Rendered (\d+/\d+) Tiles, )?Sample (\d+/\d+)", log.read())
        except FileNotFoundError:
            matches = []
        if matches:
            tiles, samples = matches[-1]
            if tiles:
                state["status"] += " · Tiles " + tiles.decode()
            state["status"] += " · Samples " + samples.decode()
    if "batch_camera" in state and state["status"] != "done":
        state["status"] = (f'{state["index"]}/{state["total"]} · {state["batch_camera"]} · '
                           + state["status"])
    return state


@app.get("/api/jobs/{job_id}/{asset}")
def asset(job_id: str, asset: str):
    job = jobs.get(job_id, {})
    if job.get("url") != f"/api/jobs/{job_id}/{asset}":
        raise HTTPException(404)
    path = CACHE / job_id / asset
    if asset == "still.png":
        path = Path(job["output"]) / job["filename"]
        if not path.resolve().is_relative_to((ROOT / "Renders").resolve()):
            raise HTTPException(404)
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path)


if __name__ == "__main__":
    import uvicorn
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=8000, access_log=False))
    if "--open" in sys.argv:
        import threading
        import time
        import webbrowser

        def launch_browser():
            for _ in range(100):
                if server.started:
                    webbrowser.open("http://127.0.0.1:8000")
                    return
                time.sleep(.1)

        threading.Thread(target=launch_browser, daemon=True).start()
    server.run()
