"""Single-user local Blender bridge. Only open trusted, packed scenes."""
import hashlib
import importlib.util
import sys
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
from typing import Literal
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from render_files import output_folder, save_frame

ROOT = Path(__file__).resolve().parent
scratch = tempfile.TemporaryDirectory(prefix="stillframe-")
CACHE = Path(scratch.name)
worker = ThreadPoolExecutor(max_workers=1)
jobs = {}
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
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


def blender(folder, source, script, output):
    command = [
        os.getenv("BLENDER", "blender"), "--background", "--factory-startup",
        "--disable-autoexec", str(source), "-t", str(min(8, os.cpu_count() or 4)), "--python-exit-code", "1",
        "--python", str(ROOT / "scripts" / script), "--", str(output)
    ]
    with (folder / "blender.log").open("wb") as log:
        subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, cwd=folder,
                       check=True, timeout=3600)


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
    if importlib.util.find_spec("oidn"):
        job["status"] = "Denoising"
        cleaned = folder / "clean.png"
        result = subprocess.run([sys.executable, str(ROOT / "scripts/denoise.py"),
                                 str(folder / "still.png"), str(cleaned)])
        if result.returncode == 0:
            cleaned.replace(folder / "still.png")


def save_cycles(work, output, shot, number=None):
    metadata = shot.metadata
    if metadata is not None:
        metadata.setdefault("render", {})["device"] = (work / "device.txt").read_text()
        metadata["colour"] = json.loads((work / "colour.json").read_text())
    return save_frame(output, (work / "still.png").read_bytes(), "cycles", number, metadata)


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
            shutil.copyfile(image, folder / "still.png")
            job.update(output=str(output), filename=image.name, url=f"/api/jobs/{folder.name}/still.png")
        job["status"] = "done"
    except Exception as exc:
        print(f"Blender job {folder}: {exc}", flush=True)
        job["error"] = ("Blender could not open the set. Check the file and Blender installation."
                        if preview else "Cycles failed. See the Blender log in the local server terminal.")
        if job["status"] == "Saving PNG":
            job["error"] = "Could not save the render in the project’s Renders folder."
        job["status"] = "error"


def new_job():
    folder = CACHE / uuid.uuid4().hex
    folder.mkdir()
    return folder


@app.post("/api/import")
async def load(request: Request, demo: bool = False):
    folder = new_job()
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
    metadata: dict | None = None
    resolution: Literal[1280, 1920, 2048, 3840] = 3840
    samples: Literal[2, 16, 64] | None = None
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
    return CACHE / scene_id / "source.blend"


def prepare_shot(folder, shot):
    size = [math.floor(shot.resolution * min(1, aspect) + .5) for aspect in (shot.ratio, 1/shot.ratio)]
    params = shot.model_dump(exclude={"metadata", "modelName"})
    params.update(size=size, samples=shot.samples or int(os.getenv("SAMPLES", "16")))
    (folder / "shot.json").write_text(json.dumps(params))
    return size


@app.post("/api/render/{scene_id}")
def render(scene_id: str, shot: Shot):
    source = scene_source(scene_id)
    folder = new_job()
    size = prepare_shot(folder, shot)
    jobs[folder.name] = {"status": "Queued", "size": size}
    worker.submit(run, folder, source, False, shot)
    return {"id": folder.name}


class SavedShot(Shot):
    number: int = Field(gt=0, le=2**53 - 1)


def run_batch(folder, source, shots, output):
    job = jobs[folder.name]
    failed = []
    for index, shot in enumerate(shots, 1):
        name = f"Camera-{shot.number:02d}"
        work = folder / name
        job.update(status="Preparing", batch_camera=name, index=index)
        try:
            work.mkdir()
            prepare_shot(work, shot)
            cycles(job, work, source)
            job["status"] = "Saving PNG"
            save_cycles(work, output, shot, shot.number)
            (work / "still.png").unlink()
        except Exception as exc:
            print(f"Batch render {work}: {exc}", flush=True)
            failed.append(shot.number)
    job.update(failed=failed, status="done")


def create_output(model):
    try:
        return output_folder(ROOT, model)
    except OSError:
        raise HTTPException(500, "Cannot create a folder in the project’s Renders folder.")


class Guides(BaseModel):
    modelName: str
    frames: dict[str, dict | None] = Field(min_length=1)


guide_batches = {}


@app.post("/api/guides")
def start_guides(plan: Guides):
    output = create_output(plan.modelName)
    key = uuid.uuid4().hex
    guide_batches[key] = (output, plan.frames)
    return {"id": key, "output": str(output)}


@app.post("/api/guides/{batch_id}/{number}/{style}")
async def save_guide(batch_id: str, number: int,
                     style: Literal["viewport", "clay", "flat", "depth"], request: Request):
    key = f"{number}-{style}"
    output, frames = guide_batches.get(batch_id, (None, {}))
    if key not in frames or not 0 <= number < 2**53:
        raise HTTPException(404, "Unknown batch or camera.")
    data = bytearray()
    async for block in request.stream():
        if len(data) + len(block) > 64 * 1024**2:
            raise HTTPException(413, "Preview exceeds 64 MiB.")
        data.extend(block)
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or not data.endswith(b"IEND\xaeB`\x82"):
        raise HTTPException(400, "Expected a PNG image.")
    try:
        image = save_frame(output, data, style, number, frames[key])
    except OSError:
        raise HTTPException(500, "Could not save the preview PNG.")
    frames.pop(key, None)
    if not frames:
        guide_batches.pop(batch_id, None)
    return {"saved": True, "filename": image.name}


@app.post("/api/batch/{scene_id}")
def batch(scene_id: str, shots: list[SavedShot]):
    source = scene_source(scene_id)
    if not shots or len({shot.number for shot in shots}) != len(shots):
        raise HTTPException(400, "Choose saved cameras with unique numbers.")
    folder = new_job()
    output = create_output(shots[0].modelName)
    jobs[folder.name] = {"status": "Queued", "total": len(shots), "output": str(output)}
    worker.submit(run_batch, folder, source, sorted(shots, key=lambda shot: shot.number), output)
    return {"id": folder.name}


@app.get("/api/jobs/{job_id}")
def progress(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job expired. Reopen your set.")
    state = jobs[job_id].copy()
    work = CACHE / job_id / state.get("batch_camera", "")
    device = work / "device.txt"
    if state["status"] == "Rendering in Cycles" and device.exists():
        backend = device.read_text()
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
    if jobs.get(job_id, {}).get("url") != f"/api/jobs/{job_id}/{asset}":
        raise HTTPException(404)
    return FileResponse(CACHE / job_id / asset)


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
