#!/bin/bash
# macOS includes bash, and Blender includes the Python runtime for Lite.
set -eu
launcher="$0"
if [ -L "$launcher" ]; then launcher="$(readlink "$launcher")"; fi
cd "$(dirname "$launcher")"
if [ ! -f dist-lite/index.html ]; then
  echo "Missing Lite files. Extract the entire ZIP, or run npm run build:lite from source."
  exit 1
fi
for app in /Applications/Blender.app "$HOME/Applications/Blender.app" /Applications/Blender*.app "$HOME"/Applications/Blender*.app; do
  blender="${BLENDER:-$app/Contents/MacOS/Blender}"
  [ -x "$blender" ] || continue
  for python in "$(dirname "$blender")"/../Resources/*/python/bin/python3.*; do
    if [ -x "$python" ]; then
      export BLENDER="$blender"
      exec "$python" -I lite_server.py --open
    fi
  done
done
echo "Install Blender in Applications, then double-click Start PreViz Studio Lite.command again."
echo "Opening the GLB-only edition for now."
open dist-lite/index.html
