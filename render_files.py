"""Numbered render folders and matching PNG/JSON exports."""
from contextlib import contextmanager, ExitStack
import os
from pathlib import Path
import tempfile
import json
import re
import struct
import zlib
import unicodedata


def output_folder(root, model):
    stem = re.sub(r"\.(blend|glb)$", "", model, flags=re.I)
    name = re.sub(r"[^\w.-]+", "-", stem)[:48].strip(".-") or "Scene"
    parent = root / "Renders" / name
    parent.mkdir(parents=True, exist_ok=True)
    if parent.is_symlink():
        raise OSError("Unexpected model folder link")
    number = 1 + max((int(p.name) for p in parent.iterdir()
                      if p.name.isdecimal()), default=0)
    while True:
        folder = parent / f"{number:03d}"
        try:
            folder.mkdir()
            return folder
        except FileExistsError:
            number += 1


def embed(png, payload):
    # Uncompressed UTF-8 iTXt immediately after the fixed-size IHDR chunk.
    data = b"PreViz Studio\0\0\0\0\0" + payload
    chunk = b"iTXt" + data
    return b"".join((png[:33], struct.pack(">I", len(data)), chunk,
                     struct.pack(">I", zlib.crc32(chunk)), png[33:]))


def frame_name(folder, style, number, camera_name):
    suffix = f"-{folder.name}"
    if number:
        suffix += f"-Camera-{number:02d}"
        # Existing cameras may predate the editor's validation. Never use raw names as paths.
        name = unicodedata.normalize("NFC", camera_name).strip()
        if name != f"Camera {number:02d}":
            slug = re.sub(r"[^\w-]+", "-", name)[:40].strip("-")
            if slug:
                suffix += "-" + slug
    suffix += f"-{style}"
    # Reserve room for the longer .json extension even for multibyte names.
    budget = 255 - len((suffix + ".json").encode())
    model = folder.parent.name.encode()[:budget].decode(errors="ignore")
    return model + suffix + ".png"


@contextmanager
def staged_file(folder, data):
    # Same filesystem as the destination so publication is atomic.
    with tempfile.NamedTemporaryFile(dir=folder, prefix=".previz-", suffix=".tmp", delete=False) as file:
        path = Path(file.name)
        try:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
            file.close()
            yield path
        finally:
            file.close()
            path.unlink(missing_ok=True)


def save_frame(folder, png, style, number, metadata, camera_name=""):
    image = folder / frame_name(folder, style, number, camera_name)
    sidecar = image.with_suffix(".json")
    if metadata is not None:
        payload = (json.dumps(dict(metadata, image=image.name), ensure_ascii=False,
                              indent=2, allow_nan=False) + "\n").encode()
        png = embed(png, payload)
    # Publish the complete PNG last. Hard links refuse to replace existing files.
    with ExitStack() as stack:
        staged = stack.enter_context(staged_file(folder, png))
        if metadata is not None:
            info = stack.enter_context(staged_file(folder, payload))
            os.link(info, sidecar)
        try:
            os.link(staged, image)
        except OSError:
            if metadata is not None:
                sidecar.unlink(missing_ok=True)
            raise
    return image
