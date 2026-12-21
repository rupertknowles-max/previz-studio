import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import server
from render_files import save_frame


class Reliability(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        state = patch.multiple(server, ROOT=self.root, CACHE=self.root, jobs={}, guide_batches={})
        state.start()
        self.addCleanup(state.stop)
        self.project = server.Project(
            format="PreViz Studio", version=1, model={"name": "../Test.blend", "sha256": "1" * 64},
            savedAt="today", settings={"lens": 35}, cameras={"next": 1, "views": []})

    def test_backup_rotation_and_recovery(self):
        for i in range(13):
            self.project.cameras["next"] = i + 1
            path = self.root / server.write_project(self.project)["path"]
        self.assertEqual(path.parent.parent, self.root / "Projects")
        self.assertEqual(json.loads(path.read_bytes())["cameras"]["next"], 13)
        copies = sorted((path.parent / "Backups").glob("*.json"))
        self.assertEqual([json.loads(p.read_bytes())["cameras"]["next"] for p in copies],
                         list(range(3, 13)))
        self.project.cameras["next"] = 42
        backup = self.root / server.write_project(self.project, backup=True)["path"]
        self.assertEqual(json.loads(backup.read_bytes())["cameras"]["next"], 42)
        self.assertEqual(json.loads(path.read_bytes())["cameras"]["next"], 13)

    def test_failed_project_save_preserves_last_version(self):
        path = self.root / server.write_project(self.project)["path"]
        data = path.read_bytes()
        self.project.settings["lens"] = 50
        with patch("os.fsync", side_effect=OSError("disk full")), self.assertRaises(server.HTTPException):
            server.write_project(self.project)
        self.assertEqual(path.read_bytes(), data)
        self.assertFalse(list(self.root.rglob("*.tmp")))

    def test_failure_during_publication_rolls_back_only_new_files(self):
        link = os.link

        def fail_image(src, dest):
            if dest.suffix == ".png":
                raise OSError("publication failed")
            link(src, dest)

        with patch("os.link", side_effect=fail_image), self.assertRaises(OSError):
            save_frame(self.root, bytes(33), "clay", None, {"lens": 35})
        self.assertEqual(list(self.root.iterdir()), [])
        path = save_frame(self.root, bytes(33), "clay", None, {"lens": 35})
        sidecar = path.with_suffix(".json")
        path.unlink()
        with self.assertRaises(FileExistsError):
            save_frame(self.root, bytes(33), "clay", None, {"lens": 50})
        self.assertEqual(json.loads(sidecar.read_bytes())["lens"], 35)
        self.assertEqual(list(self.root.iterdir()), [sidecar])

    def test_expiry_respects_live_scenes_active_uploads_and_render_files(self):
        for name in ("claimed", "abandoned", "running"):
            (self.root / name).mkdir()
            server.jobs[name] = {"status": "done", "key": name, "_finished": 1}
        server.jobs["running"] = {"status": "Rendering in Cycles"}
        server.preview_loaded("claimed")
        server.jobs.update({str(i): {"status": "done", "_finished": i} for i in range(105)})
        server.guide_batches.update(idle={"touched": 1, "active": set()},
                                    uploading={"touched": 1, "active": {"1-clay"}})
        image = self.root / "saved.png"
        image.write_bytes(b"saved")
        with ThreadPoolExecutor(1) as worker, patch.object(server, "worker", worker):
            server.sweep(4000)
            self.assertEqual(len(server.jobs), 102)
            server.sweep(90000)
        self.assertEqual(set(server.jobs), {"claimed", "running"})
        self.assertEqual(set(server.guide_batches), {"uploading"})
        self.assertFalse((self.root / "abandoned").exists())
        self.assertTrue((self.root / "claimed").exists())
        self.assertEqual(image.read_bytes(), b"saved")
