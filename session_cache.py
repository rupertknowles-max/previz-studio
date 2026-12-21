"""Private, per-server scratch space. Only reap directories marked by this app."""
from contextlib import contextmanager
import logging
import os
from pathlib import Path
import re
import shutil
import tempfile

if os.name == "nt":
    import msvcrt
else:
    import fcntl

PREFIX = "previz-studio-"
MARKER = ".previz-session"
SIGNATURE = b"PreViz Studio temporary scene cache v1\n"


def lock(file):
    if os.name == "nt":
        msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)


def discard(folder):
    try:
        shutil.rmtree(folder)
    except FileNotFoundError:
        pass
    except OSError as exc:
        logging.warning("Could not clear temporary folder %s: %s", folder, exc)


def reap_abandoned(root):
    for folder in root.glob(PREFIX + "*"):
        if not re.fullmatch(PREFIX + r"[a-z0-9_]{8}", folder.name):
            continue
        marker = folder / MARKER
        try:
            if folder.is_symlink() or marker.is_symlink() or not marker.is_file():
                continue
            if hasattr(os, "getuid") and folder.stat().st_uid != os.getuid():
                continue
            with marker.open("r+b") as file:
                lock(file)
                if file.read(len(SIGNATURE) + 1) != SIGNATURE:
                    continue
        except OSError:
            # Another server or Blender process may still hold the lock.
            continue
        discard(folder)


@contextmanager
def session_cache(root=None):
    root = Path(root or tempfile.gettempdir())
    reap_abandoned(root)
    folder = Path(tempfile.mkdtemp(prefix=PREFIX, dir=root))
    try:
        with (folder / MARKER).open("x+b") as file:
            lock(file)
            file.write(SIGNATURE)
            file.flush()
            yield folder, file
    finally:
        discard(folder)
