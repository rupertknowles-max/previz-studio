# PreViz Studio release notes

## 1.1.0

First tagged Mac package. Download the attached PreViz Studio ZIP for the built app. The automatically generated source archives require a frontend build.

- Save and restore project snapshots, including camera notes, thumbnails, settings and framing. The server keeps ten recovery copies per model.
- Reopen recent Blender and GLB imports. Camera edits synchronise across tabs and preserve saved shot identity when angles wrap.
- Render named PNGs with optional JSON and embedded metadata. Cycles loads the scene once per batch and supports Metal with CPU fallback.
- Exercise navigation, session recovery, scene imports and the packaged application in automated tests.

Keep the model alongside the project when moving between machines. Keep existing Projects and Renders folders when upgrading. Refresh open tabs before editing cameras.

## 1.0.0

Earlier development builds reported 1.0.0 in render metadata. These builds had no Git release tag.
