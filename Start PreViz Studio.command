#!/bin/bash
# Local startup for the prebuilt release. Keep this window open during use.
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v python3 >/dev/null || ! python3 -c 'import sys; sys.exit(sys.version_info < (3,10))'; then
  echo "Install Python 3.10 or later from https://www.python.org/downloads/macos/ and try again."
  exit 1
fi
if [ -z "${BLENDER:-}" ]; then
  for app in /Applications/Blender.app "$HOME/Applications/Blender.app" /Applications/Blender*.app; do
    if [ -x "$app/Contents/MacOS/Blender" ]; then
      export BLENDER="$app/Contents/MacOS/Blender"
      break
    fi
  done
fi
if ! command -v "${BLENDER:-blender}" >/dev/null; then
  echo "Install Blender in Applications, or set BLENDER to its executable path."
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
fi
if ! cmp -s requirements.txt .venv/stillframe-requirements.txt; then
  echo "Installing PreViz Studio's Python dependencies into the project folder…"
  .venv/bin/python -m pip install -r requirements.txt
  cp requirements.txt .venv/stillframe-requirements.txt
fi
url=http://127.0.0.1:8000
previz_studio_listener() {
  local pid
  pid=$(lsof -nP -t -iTCP@127.0.0.1:8000 -sTCP:LISTEN) || return 1
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  lsof -a -p "$pid" -d cwd -Fn | grep -Fxq "n$(pwd -P)" || return 1
  curl --noproxy '*' -fsS --max-time 3 "$url/api/health" |
    .venv/bin/python -c 'import json, sys; sys.exit(json.load(sys.stdin).get("service") not in ("PreViz Studio", "Stillframe"))' 2>/dev/null || return 1
  echo "$pid"
}

if pid=$(previz_studio_listener); then
  echo "PreViz Studio is already running. Restarting clears the temporary cache. Refresh the browser to reopen your scene."
  echo "Saved cameras, renders and metadata are kept. Let any active renders finish first."
  read -r -p "Press R then Return to restart, or Return to reopen the running app: " choice
  if [[ "$choice" != r && "$choice" != R ]]; then
    open "$url"
    exit 0
  fi
  if [[ "$(previz_studio_listener)" != "$pid" ]]; then
    echo "The server changed. Please launch PreViz Studio again."
    exit 1
  fi
  kill -TERM "$pid"
  for ((attempt=0; attempt<100; attempt++)); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  if kill -0 "$pid" 2>/dev/null; then
    echo "PreViz Studio is still shutting down. Wait for any renders to finish, then launch again."
    exit 1
  fi
fi
echo "Keep this window open. Press Control-C to stop PreViz Studio."
echo "Open http://127.0.0.1:8000 if the browser does not open automatically."
exec .venv/bin/python server.py --open
