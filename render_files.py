"""Numbered render folders and matching PNG/JSON exports."""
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


def save_frame(folder, png, style, number, metadata, camera_name=""):
    image = folder / frame_name(folder, style, number, camera_name)
    sidecar = image.with_suffix(".json")
    if metadata is not None:
        payload = (json.dumps(dict(metadata, image=image.name), ensure_ascii=False,
                              indent=2, allow_nan=False) + "\n").encode()
        png = embed(png, payload)
    created = []
    try:
        with image.open("xb") as file:
            created.append(image)
            file.write(png)
        if metadata is not None:
            with sidecar.open("xb") as file:
                created.append(sidecar)
                file.write(payload)
    except OSError:
        for path in created:
            path.unlink(missing_ok=True)
        raise
    return image
