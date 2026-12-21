import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import server


class BatchTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        scene = {"status": "done", "key": "sample", "camera": {"position": [0, 1, 2]}}
        worker = ThreadPoolExecutor(max_workers=1)
        self.addCleanup(worker.shutdown)
        changes = patch.multiple(server, ROOT=self.root, CACHE=self.root, worker=worker, jobs={"scene": scene})
        changes.start()
        self.addCleanup(changes.stop)
        self.shot = server.SavedShot(
            number=1, position=(0, 2, 6), rotation=(0, 0, 0, 1), scale=1,
            lens=35, ratio=16/9, direction=(1, 1, 1), energy=2,
            sunColor=(1, 1, 1), skyColor=(1, 1, 1), ambient=1,
        )

    def test_import_progress(self):
        self.assertEqual(server.progress("scene")["camera"]["position"], [0, 1, 2])

    def test_batch_continues_after_failure(self):
        sizes = []

        def simulate(folder, source, script, output, *, collect):
            (folder / "device.txt").write_text("CPU")
            names = json.loads((folder / "batch.json").read_text())
            self.assertEqual(names, ["Camera-01", "Camera-02", "Camera-03"])
            for name in names:
                work = folder / name
                sizes.append(json.loads((work / "shot.json").read_text())["size"])
                if name == "Camera-02":
                    (work / "failed").touch()
                else:
                    (work / "still.png").write_bytes(b"test")
                (work / "complete").touch()
                self.assertTrue(collect())
                self.assertFalse(work.exists())

        shots = [self.shot.model_copy(update={"number": 3, "ratio": 9/16}),
                 self.shot.model_copy(update={"number": 2, "ratio": 1}), self.shot]
        with patch.object(server, "blender", side_effect=simulate) as launch:
            job = server.batch("scene", shots)["id"]
            server.worker.submit(lambda: None).result(timeout=5)
        launch.assert_called_once()
        result = server.progress(job)
        self.assertEqual(result["status"], "done")
        self.assertEqual(result["failed"], [2])
        self.assertEqual(sizes, [[3840, 2160], [3840, 3840], [2160, 3840]])
        self.assertEqual(sorted(p.name for p in Path(result["output"]).iterdir()),
                         ["Scene-001-Camera-01-cycles.png", "Scene-001-Camera-03-cycles.png"])

    def test_reject_empty_or_duplicate_cameras(self):
        for shots in ([], [self.shot, self.shot]):
            with self.assertRaises(server.HTTPException):
                server.batch("scene", shots)

    def test_draft_dimensions_and_scene_lighting(self):
        for edge in (1280, 1920, 2048, 3840):
            shot = self.shot.model_copy(update=dict(
                ratio=9/16, resolution=edge, samples=2, originalLighting=True))
            size = server.prepare_shot(self.root, shot)
            self.assertEqual(size, [round(edge * 9/16), edge])
            params = json.loads((self.root / "shot.json").read_text())
            self.assertEqual(params["samples"], 2)
            self.assertTrue(params["originalLighting"])

    def test_denoise_is_opt_in(self):
        for shot, enabled in [(self.shot, False), (self.shot.model_copy(update={"denoise": True}), True)]:
            server.prepare_shot(self.root, shot)
            params = json.loads((self.root / "shot.json").read_text())
            self.assertIs(params["denoise"], enabled)

    def test_preview_batch_files(self):
        import asyncio
        from base64 import b64decode

        class Upload:
            async def stream(self):
                yield b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")

        styles = ("viewport", "clay", "flat", "depth")
        batch = server.start_guides(server.Guides(
            modelName="My Set.blend", frames={f"3-{style}": None for style in styles}))
        for style in styles:
            asyncio.run(server.save_guide(batch["id"], 3, style, Upload()))
            self.assertTrue((Path(batch["output"]) / f"My-Set-001-Camera-03-{style}.png").is_file())
        with self.assertRaises(server.HTTPException):
            asyncio.run(server.save_guide(batch["id"], 3, "depth", Upload()))

    def test_folder_sequence_and_sanitization(self):
        first = server.create_output("../My Set.BLEND")
        self.assertEqual(first, self.root / "Renders/My-Set/001")
        (first.parent / "009").mkdir()
        self.assertEqual(server.create_output("My Set.blend"), first.parent / "010")
        self.assertEqual(server.create_output("New.glb").name, "001")

    def test_metadata_and_no_overwrite(self):
        import struct
        import zlib
        from base64 import b64decode

        png = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        folder = server.create_output("Garden.blend")
        metadata = {"source": "Jardín.blend", "camera": {"lensMm": 50}}
        image = server.save_frame(folder, png, "cycles", None, metadata)
        data = image.read_bytes()
        size = struct.unpack(">I", data[33:37])[0]
        chunk = data[37:41+size]
        self.assertEqual(struct.pack(">I", zlib.crc32(chunk)), data[41+size:45+size])
        self.assertEqual(data[:33] + data[45+size:], png)
        payload = image.with_suffix(".json").read_bytes()
        self.assertEqual(chunk, b"iTXtPreViz Studio\0\0\0\0\0" + payload)
        self.assertEqual(json.loads(payload), dict(metadata, image=image.name))
        with self.assertRaises(FileExistsError):
            server.save_frame(folder, png, "cycles", None, None)
        self.assertEqual(image.read_bytes(), data)
        plain = server.save_frame(folder, png, "flat", None, None)
        self.assertEqual(plain.read_bytes(), png)
        self.assertFalse(plain.with_suffix(".json").exists())

    def test_metal_failure_retries_on_cpu_for_rest_of_batch(self):
        import subprocess
        attempts = []

        def simulate(folder, source, script, output, *, collect):
            cpu = (folder / "force-cpu").exists()
            names = json.loads((folder / "batch.json").read_text())
            attempts.append((names, cpu))
            (folder / "device.txt").write_text("CPU" if cpu else "METAL")
            for name in names:
                work = folder / name
                image = work / "still.png"
                self.assertFalse(image.exists())
                if name == "Camera-02" and not cpu:
                    image.write_bytes(b"partial")
                    raise subprocess.CalledProcessError(1, "blender")
                image.write_bytes(b"complete")
                (work / "complete").touch()

        shots = [self.shot.model_copy(update={"number": i}) for i in range(1, 4)]
        with patch.object(server, "blender", simulate):
            key = server.batch("scene", shots)["id"]
            server.worker.submit(lambda: None).result(timeout=5)
        result = server.progress(key)
        self.assertEqual(attempts, [(["Camera-01", "Camera-02", "Camera-03"], False),
                                    (["Camera-02", "Camera-03"], True)])
        self.assertEqual(result["failed"], [])
        self.assertEqual([p.read_bytes() for p in Path(result["output"]).glob("*.png")], [b"complete"] * 3)

    def test_cpu_failure_is_not_retried(self):
        (self.root / "device.txt").write_text("CPU")
        with patch.object(server, "blender") as blender, self.assertRaisesRegex(RuntimeError, "Missing render"):
            server.cycles({}, self.root, None)
        blender.assert_called_once()

    def test_render_progress_includes_device_and_samples(self):
        work = self.root / "render"
        work.mkdir()
        server.jobs["render"] = {"status": "Rendering in Cycles"}
        (work / "device.txt").write_text("METAL")
        (work / "blender.log").write_text("Sample 1/2")
        self.assertEqual(server.progress("render")["status"], "Rendering in Cycles · Metal GPU · Samples 1/2")

    def test_release_waits_for_render_and_keeps_saved_result(self):
        from threading import Event
        folder = self.root / "scene"
        folder.mkdir()
        for name in ("source.blend", "preview.glb", "preview.json", "blender.log"):
            (folder / name).touch()
        server.preview_loaded("scene")
        self.assertEqual(list(folder.iterdir()), [folder / "source.blend"])
        ready = Event()

        def simulate(job, work, source):
            ready.wait(timeout=5)
            if not source.is_file():
                raise RuntimeError("Source released too early")
            (work / "still.png").write_bytes(b"saved")

        with patch.object(server, "cycles", simulate):
            key = server.render("scene", self.shot)["id"]
            server.release_scene("scene")
            with self.assertRaises(server.HTTPException):
                server.scene_source("scene")
            ready.set()
            server.worker.submit(lambda: None).result(timeout=5)
        self.assertFalse(folder.exists())
        self.assertFalse((self.root / key).exists())
        self.assertEqual(server.progress(key)["status"], "done")
        self.assertEqual(Path(server.asset(key, "still.png").path).read_bytes(), b"saved")

    def test_camera_names_are_safe_and_optional_without_metadata(self):
        folder = server.create_output("Courtyard.blend")
        for number, name, expected in [
            (1, "Camera 01", "Camera-01"),
            (2, "Entrance Wide Shot", "Camera-02-Entrance-Wide-Shot"),
            (3, "../Door\\Way:*?", "Camera-03-Door-Way"),
            (4, "...", "Camera-04"),
            (5, "A" * 80, "Camera-05-" + "A" * 40),
        ]:
            path = server.save_frame(folder, b"png", "clay", number, None, name)
            self.assertEqual(path, folder / f"Courtyard-001-{expected}-clay.png")
            self.assertFalse(path.with_suffix(".json").exists())

    def test_multibyte_camera_name_and_notes_fit_sidecar(self):
        folder = server.create_output("景" * 48 + ".blend")
        camera = {"number": 12, "name": "景" * 40, "notes": "First line\nSecond / : 🎥"}
        path = server.save_frame(folder, bytes(33), "viewport", 12, {"camera": camera}, camera["name"])
        sidecar = path.with_suffix(".json")
        self.assertLessEqual(len(sidecar.name.encode()), 255)
        self.assertEqual(json.loads(sidecar.read_text())["camera"], camera)
        self.assertIn(sidecar.read_bytes(), path.read_bytes())
