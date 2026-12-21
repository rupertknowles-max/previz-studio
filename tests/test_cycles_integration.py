"""Opt-in smoke test with real Blender and draft Cycles renders."""
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch
import zlib

import server


def pixels(image):
    data = image.read_bytes()
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    offset = 8
    compressed = bytearray()
    while offset < len(data):
        length, kind = struct.unpack_from(">I4s", data, offset)
        if kind == b"IDAT":
            compressed.extend(data[offset + 8:offset + 8 + length])
        offset += length + 12
    # Decode 8-bit RGB scanlines. PNG filtering can amplify even a one-level
    # difference into a very different byte stream on two GPU renders.
    raw = zlib.decompress(compressed)
    width = struct.unpack_from(">I", data, 16)[0] * 3
    prev = bytearray(width)
    result = bytearray()
    for offset in range(0, len(raw), width + 1):
        mode = raw[offset]
        row = bytearray(raw[offset + 1:offset + width + 1])
        for i, value in enumerate(row):
            a = row[i-3] if i >= 3 else 0
            b = prev[i]
            c = prev[i-3] if i >= 3 else 0
            if mode == 4:
                pa, pb, pc = abs(b-c), abs(a-c), abs(a+b-2*c)
                predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
            else:
                predictor = (0, a, b, (a + b) // 2)[mode]
            row[i] = (value + predictor) % 256
        result.extend(row)
        prev = row
    return result


@unittest.skipUnless(os.getenv("PREVIZ_TEST_CYCLES"), "Set PREVIZ_TEST_CYCLES=1 to render")
class CyclesIntegration(unittest.TestCase):
    def test_single_process_with_mixed_lighting_and_camera_settings(self):
        shot = server.SavedShot(
            number=1, position=(0, 2, 6), rotation=(0, 0, 0, 1), scale=1,
            lens=35, ratio=16/9, direction=(1, 1, 1), energy=2,
            sunColor=(1, 1, 1), skyColor=(1, 1, 1), ambient=1,
            resolution=1280, samples=2, metadata={"camera": {"number": 1}},
        )
        shots = [shot, shot.model_copy(update=dict(number=2, ratio=1, lens=50,
                 originalLighting=True, metadata={"camera": {"number": 2}})),
                 shot.model_copy(update=dict(number=3, metadata={"camera": {"number": 3}}))]
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            job = {"status": "Queued", "total": 3}
            work = root / "job"
            work.mkdir()
            output = server.output_folder(root, "Courtyard")
            source = server.ROOT / "samples/Courtyard.blend"
            with patch.object(server, "jobs", {"job": job}), patch.object(
                    server, "blender", wraps=server.blender) as launch:
                server.run_batch(work, source, shots, output)
                self.assertEqual(job["failed"], [])
                launch.assert_called_once()
            images = sorted(output.glob("*.png"))
            self.assertEqual(len(images), 3)
            for number, image in enumerate(images, 1):
                metadata = json.loads(image.with_suffix(".json").read_text())
                self.assertEqual(metadata["camera"]["number"], number)
                self.assertIn(metadata["render"]["device"], ["CPU", "METAL"])
                self.assertEqual(struct.unpack_from(">II", image.read_bytes(), 16),
                                 (1280, 1280 if number == 2 else 720))
            first, last = pixels(images[0]), pixels(images[2])
            difference = sum(abs(a-b) for a,b in zip(first, last)) / len(first)
            print("Repeated shot mean channel difference:", difference)
            self.assertLess(difference, 0.5, "Lighting changed between identical shots")
            self.assertFalse(work.exists())
