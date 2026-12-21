"""Start the packaged service on a private port, with all writes in a temporary folder."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
from zipfile import ZipFile

import uvicorn

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "package.json").read_text())["version"]
name = f"PreViz-Studio-{version}"
with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
    with ZipFile(root / "releases" / f"{name}.zip") as archive:
        archive.extractall(tmp)
    app_dir = Path(tmp) / name
    sys.path.insert(0, str(app_dir))
    import server

    if server.ROOT != app_dir.resolve():
        raise RuntimeError("Expected packaged server")
    sock.bind(("127.0.0.1", 0))
    url = f"http://127.0.0.1:{sock.getsockname()[1]}"
    service = uvicorn.Server(uvicorn.Config(server.app, log_level="warning"))
    thread = threading.Thread(target=service.run, kwargs={"sockets": [sock]})
    thread.start()
    try:
        for _ in range(200):
            if service.started:
                break
            time.sleep(.05)
        if not service.started:
            raise RuntimeError("Packaged app failed to start")
        subprocess.run(["node", "--test", "tests/recent.js"], cwd=root, check=True, timeout=300,
                       env=dict(os.environ, PREVIZ_URL=url, PREVIZ_ROOT=str(app_dir)))
    finally:
        service.should_exit = True
        thread.join()
