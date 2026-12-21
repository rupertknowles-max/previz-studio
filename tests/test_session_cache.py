import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server
from session_cache import MARKER, SIGNATURE, session_cache


class SessionCacheTest(unittest.TestCase):
    def test_only_abandoned_marked_sessions_are_reaped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            abandoned = root / "previz-studio-abcd1234"
            abandoned.mkdir()
            (abandoned / MARKER).write_bytes(SIGNATURE)
            (abandoned / "still.png").touch()
            unrelated = root / "previz-studio-abcd5678"
            unrelated.mkdir()
            (unrelated / MARKER).write_text("unrelated")
            with session_cache(root) as (active, _):
                self.assertFalse(abandoned.exists())
                with session_cache(root) as (second, _):
                    self.assertTrue(active.is_dir())
                    self.assertTrue(second.is_dir())
                self.assertFalse(second.exists())
            self.assertFalse(active.exists())
            self.assertTrue(unrelated.is_dir())

    def test_invalid_upload_leaves_no_scratch_data(self):
        class Invalid:
            async def stream(self):
                yield b"invalid"

        with tempfile.TemporaryDirectory() as tmp, patch.object(server, "CACHE", Path(tmp)):
            with self.assertRaises(server.HTTPException):
                asyncio.run(server.load(Invalid()))
            self.assertEqual(list(Path(tmp).iterdir()), [])
