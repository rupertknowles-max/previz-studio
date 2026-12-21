"""Portable project snapshots and bounded, per-model recovery copies."""
from datetime import datetime, timezone
import json
import re
from threading import Lock
import uuid

from render_files import staged_file

lock = Lock()
BACKUPS = 10


def directory(root, name):
    path = root / name
    if path.is_symlink():
        raise OSError("Unexpected project folder link")
    path.mkdir(exist_ok=True)
    return path


def save_project(root, document, backup=False):
    model = document["model"]
    stem = re.sub(r"\.(blend|glb)$", "", model["name"], flags=re.I)
    name = re.sub(r"[^\w.-]+", "-", stem)[:40].strip(".-") or "Scene"
    key = model["sha256"] or "demo"
    data = (json.dumps(document, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()
    with lock:
        folder = directory(directory(root, "Projects"), f"{name}-{key[:16]}")
        current = folder / f"{name}.previz.json"
        backups = directory(folder, "Backups")
        if current.is_symlink():
            raise OSError("Unexpected project link")
        if backup or current.exists():
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            path = backups / f"{stamp}-{uuid.uuid4().hex}.previz.json"
            with staged_file(backups, data if backup else current.read_bytes()) as tmp:
                tmp.replace(path)
        if not backup:
            path = current
            with staged_file(folder, data) as tmp:
                tmp.replace(current)
        copies = sorted(p for p in backups.iterdir() if re.fullmatch(
            r"\d{8}T\d{12}Z-[0-9a-f]{32}\.previz\.json", p.name))
        for old in copies[:-BACKUPS]:
            old.unlink(missing_ok=True)
        return str(path.relative_to(root))
