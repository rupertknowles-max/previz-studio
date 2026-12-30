# PreViz Studio

PreViz Studio helps directors and creative teams plan shots in a 3D set before spending time and generation credits on AI images or video.

[Mac releases](https://github.com/rupertknowles-max/previz-studio/releases) · [Release notes](CHANGELOG.md) · [Project recovery](#project-files-and-recovery) · [Testing and maintenance](#testing-and-maintenance)

## Introduction

Imagine a sequence that opens on a house at sunset, then cuts closer to the living room. In PreViz Studio, you can frame both shots in the same set, keep the sun in the same position and export a reference image for each beat. The artist generating the video gets a visual guide to where the pool, windows and furniture belong across takes.

![Desert House at sunset in a 35 mm widescreen view, with camera position and time of day controls](docs/screenshots/framing.jpg)

**Reduce the cost of revisions.** Try different lenses, camera positions and aspect ratios in the live viewport. A director or client can review the framing while a change is still as simple as moving the camera. Once the team agrees, export colour or depth guides for generation.

**Keep shots consistent across takes.** Save each view with a name and direction for the next take. If the team wants a new performance with the same framing, recall the saved camera and reuse its reference. This gives the generation tool a consistent starting point, though the final output can still vary.

![Saved cameras for Desert House with 35 mm, 50 mm and 85 mm views and the 85 mm detail selected](docs/screenshots/saved-cameras.jpg)

**Simplify handoffs.** For Blender scenes, render the saved cameras in one batch. Each PNG comes with a JSON file containing the shot name, notes, camera position and lens. Another artist can see how the shot was framed and what the director wanted to change.

## PreViz Studio Lite

Install Blender in Applications, unzip the Lite package and double-click **Start PreViz Studio Lite.command**. Choose **Desert House → Open .blend…** to open a trusted Blender scene directly. Lite uses Blender's bundled Python and glTF exporter locally. No manual conversion, package installation or internet connection is needed. Click **Capture** or press **P** for a Three.js PNG. See the [Lite quick start](LITE.md) for scene limitations, backups and controls.

From source, run `npm ci` then `npm run package:lite` to build the Mac ZIP. The launcher also works directly from this repository after `npm run build:lite`. On macOS, create a Desktop shortcut from the repository root with the following command.

```sh
ln -sh "$PWD/Start PreViz Studio Lite.command" "$HOME/Desktop/PreViz Studio Lite.command"
```

Opening `dist-lite/index.html` directly still works offline for Desert House and GLB. The browser treats that file and the local launcher as separate storage locations. Use project export and restore to move shots between them. Run `npm run test:lite` for the standalone browser test and `node --test tests/lite_blender.js` with Blender available for the import test. The sections below describe the full edition.

## Mac quick start

PreViz Studio runs locally for one user and works with trusted, static scenes. Use a WebGL 2 browser. The full local app requires Python 3.10+ and Blender with Cycles and the glTF exporter. Local tests use Blender 5.3.1 on macOS. The Linux workflow targets Blender 4.3.2 and Python 3.12.

1. Install Blender in Applications and Python 3.10 or later. Download the attached `PreViz-Studio-<version>.zip` from the release. GitHub's source archives require the build steps below.
2. Unzip into a writable local folder and double-click **Start PreViz Studio.command**. The first launch downloads Python packages into a private `.venv` folder. Node.js is only needed for development.
3. Keep Terminal open and use [the local app](http://127.0.0.1:8000). If the launcher finds a running instance, press Return to reopen it or R then Return to restart it after renders finish. Refresh open tabs after restarting.
4. Press Control-C in Terminal to stop. Before upgrading, save a project snapshot and keep the old folder. Copy `Projects/` and `Renders/` into the new installation to keep your projects, backups, renders and sequence numbers together.

If the launcher is unavailable, follow the manual procedure below using `python3` to create the virtual environment. The standalone HTML and chat preview cannot run Blender. If you see a connection error, check that the launcher is running, then reopen the local app and test **Courtyard · Blender**.

## Build from source

The release ZIP includes the built web app. From a source checkout, use Node.js 22.12+ and run the following in the project folder.

```sh
npm ci
npm run build
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# On macOS, if Blender is outside PATH
export BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
python server.py
```

On Linux, omit the macOS export line and put Blender on PATH or set `BLENDER` to its executable. On Windows activate with `.venv\Scripts\activate` and set `BLENDER` in your shell. With the environment active, `npm start` rebuilds the frontend and starts the server.

## Try the Blender workflow

1. Open [PreViz Studio](http://127.0.0.1:8000) on the machine running the server.
2. Click **Desert House → Courtyard · Blender**. The sample opens at 14:00 with a 35 mm lens.
3. Adjust the camera, save with V and recall a thumbnail. Click **Render 1080p** to save a viewport PNG. For a Blender render, open **Project**, choose **Cycles** and click **Render 1080p**.
4. Find the saved files in the project’s **Renders** folder. The Cycles viewer also offers **Download PNG** for an extra copy.

To use your own scene, choose **File → External Data → Pack Resources** in Blender, save a copy, then choose **Open .blend…** in the scene menu. The server accepts a single file up to 512 MiB. Assets referenced by relative paths and linked libraries may be missing. Use matching viewport and render visibility and apply or realize instances as needed. An active perspective camera provides a starting pose. Lens and framing come from the app.

Only load files you trust. The server binds to loopback and disables Blender script auto-execution. Blender still runs with your local permissions. Do not expose this service to the internet. The server uses a private `previz-studio-*` directory in the system temporary folder. It removes generated previews after the browser receives them and releases the source copy when you switch scenes, after queued renders finish. Closing or refreshing a tab also requests release when possible. A browser crash or interrupted connection can leave a copy until server shutdown.

Cycles work files are removed after each shot. The viewer and download link use the saved PNG in `Renders/`, so keep it there while using the viewer. Server shutdown waits for Blender work and clears the session folder. Startup removes abandoned cache folders identified by the app’s marker and skips locked sessions. Camera lists stay in browser storage, keyed by the Blender file contents. Reopen an unchanged file to recover its cameras.

## Resume your last session

Start PreViz Studio in the same browser profile at the same address. It automatically reopens the last scene, including Desert House and Courtyard. The active camera, lens, aspect ratio, lighting, render controls, guides and open sidebar return without saving a named camera. Blender scenes still need the local service. On the first start after upgrading, PreViz Studio uses the most recent imported file if there is no saved active scene yet.

Automatic reopening uses the last imported version. When using file handles, PreViz Studio keeps a local snapshot of each recent import if browser storage allows. Pick the original from Recent files to load changes from disk. If the browser needs permission and no snapshot is available, select the file again. Removing the active file from Recent files switches the next startup to Desert House.

## Recent files and storage

The model menu remembers the ten most recently opened .blend and .glb files, including cached copies when available. Select a name to reopen it. The × removes that entry and its cached copy, if any. The original file and saved cameras are untouched.

When the browser provides a file handle, PreViz Studio requests read access to the original when you reopen it. If access fails, PreViz Studio opens the saved copy and tells you. When there is no usable copy, choose the original in **Reconnect recent file** to repair the entry. Entries labelled **Copy** use a local snapshot from the last import. Choose the source file again to pick up edits. Copies can use as much browser storage as the original files. If storage fills up, a scene can still open without joining the recent list.

The browser stores recent entries in IndexedDB and preferences as JSON in localStorage. Use the same browser profile and address each time. Clearing site data removes preferences, recent files and saved cameras. Save a project snapshot before clearing site data. Disk files in Projects and Renders are unaffected.

## Try a shot

1. Drag to look, right-drag to pan, and scroll to dolly. WASD moves the camera, Q and E change height, and Shift increases movement speed. On touchscreens, use two fingers to pan and pinch to dolly.
2. Drag **Lens** in the bottom bar right or up to increase focal length, or left or down to decrease it (14–135 mm). Click for presets. Drag **Aspect ratio** right or up for a wider frame, left or down for a narrower one. Click to choose a preset. The lens model uses a fixed 36 mm horizontal sensor width. Aspect changes crop or extend the vertical field of view.
3. Drag the time control or click a sun or moon marker. Sunrise is at 06:00 and sunset at 18:00. Lighting is artistic and does not simulate a geographic location.
4. Press G to toggle viewer overlays, R to restore the camera position, or F for browser fullscreen.
5. Press **P** or click **Render** to render the current view using the settings selected in **Project**.
6. For a Blender set, choose 4K in **Project**. Click **Render 4K**. The PNG excludes the viewfinder and uses 3840 pixels on the long edge. At 16:9 this gives 3840 × 2160, at 2.39:1 it gives 3840 × 1607, and at 9:16 it gives 2160 × 3840.

## Camera, Project and viewer settings

Open **Project** (sliders icon) or press **I**. Select a heading to expand or collapse it. Multiple sections can stay open. The reset icon restores just that section. PreViz Studio remembers the layout across scenes and saves the current camera, framing, time, render settings, and colour separately for each scene. A changed Blender file has a new scene identity.

- **Camera strip** opens and closes with the pin button under **View**. Drag a number horizontally to adjust it or click and type an exact value. Use the reset button to restore the starting camera position. The app remembers whether the strip is open. Camera position uses Blender axes and original scene units. X and Y move across the set. Z is camera height relative to the scene origin, independent of the floor under the camera. Enter yaw and pitch in degrees. Values follow camera movement and are included in saved views.
- **Lighting** rotates the sun up to 180° either way from its time-of-day direction. Cloud cover changes sky appearance, direct sunlight and ambient fill. Light intensity scales the sun and sky together from 0% to 200%. Set lights and emissive materials stay independent. Reset restores the default lighting mode and sliders while preserving the time of day. Lighting remains independent of saved cameras.
- **Viewer settings** opens from the arrow next to the grid. These preferences apply across scenes. The guide menu offers thirds, golden ratio, center lines or diagonals. Click the grid button or press G to hide or show all configured overlays together. Your selections and visibility are remembered between sessions. Safe areas mark 5% and 10% insets. The viewfinder switch controls the center mark and corners. A frame mask previews another crop without changing the export. Use **Aspect ratio** to change the saved image dimensions. Thumbnails and renders omit overlays.

Cycles uses a procedural cloud texture and softens sunlight with increasing cloud cover. Its cloud pattern and shadows differ from the real-time preview. GLB imports retain a neutral backdrop and receive the lighting adjustments.

## Save and revisit camera positions

Use ← and → to turn in place and ↑ and ↓ to tilt. Tap for half a degree or hold for continuous rotation. Either Shift key triples all camera movement, including arrow taps (1.5°), held turns, drag-to-look, right-drag panning and scrolling. With the time slider focused, the arrows adjust time instead. Click the viewport to resume camera control.

Press **V** or click **Save current view**. Keep the suggested name (such as Camera 01) or enter your own, add optional notes, and click **Save view**. The note icon edits the name and notes without changing the framing. It turns mint green when a camera has notes. Names allow up to 40 characters using letters, numbers, spaces, hyphens and underscores. Blank names revert to the numbered default. Batch order always uses the original camera number. Press C or select **Cameras** to open or close the sidebar. Select a thumbnail to restore the camera position, orientation, focal length and aspect ratio. The current time of day stays in place. The trash button asks for confirmation before removing a camera and its notes. Saved renders are kept.

Cameras, notes and thumbnails are stored in IndexedDB per scene in this browser. Refresh all open tabs after updating. When you first open each scene, PreViz Studio copies its older camera library into IndexedDB and removes the old browser entry only after a successful commit. Camera numbering continues from the previous library. If migration fails, check available browser storage and use **Cameras → Retry**.

Each camera has a stable ID, included in render metadata as `camera.id`. Tabs in the same browser profile at the same address share updates. The number in the save dialog is provisional until you save. If another tab edited or deleted a view, a stale edit or deletion is blocked. Copy any draft notes before closing a conflict warning. If a save fails due to storage, the dialog stays open so you can retry.

To retrieve cameras for an imported GLB, reopen the same file with its original filename, size and modification date. Clearing site data removes saved views.

## Project files and recovery

Open **Project → Project files → Save project** to write a portable `.previz.json` snapshot to `Projects/<model>-<fingerprint>/`. It includes the model name and fingerprint, camera sequence, thumbnails, notes, current pose, framing, lighting, render settings and viewer guides. Keep the original model alongside the file when moving computers. Renders stay in `Renders/`. Browser session saving continues independently. Save the project again to update its disk copy.

The status line below the buttons displays the saved path relative to the folder containing `server.py`. For example, the built-in house uses `Projects/Desert-House-demo/Desert-House.previz.json`. Imported models use the first 16 characters of the content fingerprint in the folder name. The most recent save replaces the current file for that name and fingerprint.

Load the model first, then choose **Open project…** and select the JSON file. The browser chooses the initial folder, so you may need to navigate to `Projects/`. Opening a snapshot does not load a model automatically. Confirm to replace the current cameras and settings. For a revised model, check the warning and review framing and thumbnails because changes to scene bounds can shift the shots. Saving over a project preserves the previous version. Restoring also backs up the current session before applying changes. Open a file from the adjacent `Backups/` folder to recover it. The server keeps the last ten backups for each project. Standalone HTML uses browser downloads instead.

The local server expires unclaimed Blender imports after 30 minutes and inactive preview batches after an hour. It keeps up to 100 completed job records for up to a day, checked each minute. This limits the lifetime of old result links. Saved renders stay on disk. PNGs and sidecars are fully staged before publication with the PNG published last. Use a local filesystem with hard-link support.

## Composition guides and batch renders

Open **Project → Render settings** in any scene. Desert House and GLB files default to 4K. Blender files default to 1080p and enable Cycles, scene lighting and batch output. Choose 720p, 1080p, 2K or 4K for 1280, 1920, 2048 or 3840 pixels on the long edge. The camera's aspect ratio determines the other dimension.

| Style | What the PNG shows |
| --- | --- |
| Viewport | The lit browser preview, including representative colours for procedural materials |
| Clay | Neutral surfaces for checking shapes, framing and lighting |
| Flat colour | Unlit base colours and image maps |
| Depth | Linear camera depth, white near the camera and black at the selected distance in Blender units. Keep the limit consistent across takes. |
| Cycles | Blender rendering of the source scene. Draft uses 2 samples, Standard 16 and High 64. |

With **Cycles** selected, enable **Denoise** below Quality to reduce grain using Blender’s built-in Open Image Denoise. It defaults to off and is remembered per scene for both individual and batch renders. No extra Python packages are needed.

The local app saves every render in a numbered subfolder for the model. For example, rendering `Courtyard.blend` creates `Renders/Courtyard/001/Courtyard-001-viewport.png`. A subsequent batch might produce `Renders/Courtyard/002/Courtyard-002-Camera-01-clay.png` and `Courtyard-002-Camera-02-clay.png`. Models with the same cleaned filename share a sequence. Existing folders are left in place.

When you render a custom-named camera individually or in a batch, its name follows the camera number, for example `Courtyard-003-Camera-01-Entrance-Wide-Shot-cycles.png`. Spaces become hyphens in the filename. The app also cleans older names for export without renaming the saved camera. Notes never appear in filenames.

**Project → Render settings → Save metadata** is on by default and remembered per scene. Each PNG gets a matching JSON file and an identical embedded copy under the PNG text key `PreViz Studio`. These include the saved camera’s name and full notes, source filename, camera pose, lens, field of view, framing, lighting and applicable colour and render settings. Turn this off to omit the sidecar and embedded details. The custom name remains in the filename. The standalone browser version uses downloads for the PNG and optional JSON. Folder creation and embedding require the local service.

Save each angle with **V**, then choose **Cameras → Render all**. Keep the tab open for preview batches and keep the server running for all batches. The cameras render in number order using their saved framing and the settings at submission. The Cameras panel shows the output path and any failures.

### Preview lighting and colour

New scenes and Lighting Reset use **PreViz Studio** lighting. In this mode the viewport hides the imported Blender lamps, while Cycles keeps those lights. Interiors can look different between the two. Reopening a scene restores its saved lighting choice. Blender files with visible lamps still default to −1 EV preview exposure. In **Blender scene** mode, area lights use rectangles and a small ambient fill approximates bounced light. Scene light shadows, reflections, the world and procedural surface detail can differ from Blender. **PreViz Studio** lighting enables the time slider and sun controls. AgX, exposure, contrast and screen-space ambient occlusion affect lit previews only.

Cycles keeps the source lights and colour management. **Blender scene** also keeps the original world. **PreViz Studio** replaces the world and adds a sun. The exporter only changes its temporary copy.

## Standalone browser mode

Open the bundled `dist/index.html`, or run `npm run dev` for frontend development. Desert House and GLB files use browser PNG capture. Start the Python service above for Blender features.

Export a self-contained, uncompressed glTF Binary (.glb) from Blender, or run the included script from the project root with a trusted file. Choose a fresh output path.

```sh
blender --background --disable-autoexec set.blend --python-exit-code 1 --python scripts/export_glb.py -- set.glb
```

In PreViz Studio, click **Desert House → Open GLB…** and select the export. Files stay in the browser. The script exports visible geometry and compatible materials without animation, lights or cameras. Bake procedural materials to textures first. The viewer centers the imported set, scales its largest dimension to 12 units and uses a neutral background with adjustable lighting. If you export lights separately into your GLB, those lights can also affect the result.

## Frontend organisation

`main.js` creates the viewport, connects the panels and starts the redraw loop. Each viewport gets one state object from `src/state.js`. The UI synchronises project and viewer controls into this object. Rendering, metadata and project snapshots use the same camera and settings.

| Module | Responsibility |
| --- | --- |
| `src/camera/` | Navigation, numeric inputs, projection, saved views and transactional storage |
| `src/scene/` | Model loading and release, demo geometry and sky |
| `src/rendering/` | Live previews, exports, batch submission and metadata |
| `src/projects/` | Project file validation, recovery and recent models |
| `src/ui/` | Toolbar, viewer guides, panel preferences and feedback |
| `src/bridge.js` | Local service requests and job polling |

## Testing and maintenance

Use a source checkout with Node.js, the Python environment and Blender configured as above. From the project root on macOS or Linux, activate the environment and install the test browser once.

```sh
source .venv/bin/activate
npx playwright install chromium --only-shell
npm run check
```

The full check builds the frontend, checks the Mac launcher, exercises Chromium, compares four camera projections in Blender, runs the Python suite with real Cycles, creates a ZIP and opens the packaged app on a temporary local port. The packaged test uses a fresh browser profile, imports the bundled Blender sample and a generated GLB, reopens both via Recent files, restores a project and checks the rendered metadata version. The test files and server use temporary directories. The release ZIP remains in `releases/`.

| Command | Scope |
| --- | --- |
| `npm run test:cameras` | Build and test isolated browser profiles with render requests intercepted. Covers camera storage, migration, conflicts, failed saves, shot identity, shortcuts, movement, scrubbing, layout and project restore. |
| `npm test` | Compare the production camera projection and shot conversion with Blender. |
| `python -m unittest discover -s tests` | Storage, cleanup, exports, errors and batch behaviour. Add `PREVIZ_TEST_CYCLES=1` to run a real three-shot Cycles batch. |
| `npm run package` | Rebuild and package runtime files. Excludes user projects, renders, credentials and the Python environment. |
| `python tests/package_smoke.py` | Check the packaged app using the ZIP for the current version. |

### GitHub Actions and releases

The **Test and package** workflow runs on branch pushes, pull requests and version tags. Checks run on Ubuntu with headless Chromium and CPU Cycles. Verify Metal and the Mac launcher locally when changing those paths. Successful runs retain a tested package as a workflow artifact for 14 days. The release job runs only on a matching version tag after the checks pass.

1. Use semantic versions. Increment the patch for fixes, minor for compatible features, or major for breaking changes. Use `npm version patch --no-git-tag-version` or substitute `minor` or `major`. This updates both package files and the app version in render metadata. The project and metadata schema versions are separate.
2. Add the new version at the top of `CHANGELOG.md`, update the affected instructions and run `npm run check`. Commit and push the intended release commit and check its [workflow run](https://github.com/rupertknowles-max/previz-studio/actions).
3. From that commit, create and push an annotated tag. The packager checks the tag against both package files and the changelog. The workflow publishes the tested ZIP and release notes in this private repository. Verify the release asset before distributing it.

```sh
version=$(node -p "require('./package.json').version")
git tag -a "v$version" -m "PreViz Studio $version"
git push origin "v$version"
```

Keep published tags fixed. Use a new version for corrections. A source checkout also includes `CAMERA-MOTION.md`, a proposal for future video features.

## How rendering works

The service queues one Blender process at a time. The generated GLB preview omits animations, lights and cameras. Starting pose and lights are transferred separately. The browser centers and uniformly scales the GLB for navigation. At render time it reverses that transform, then Blender converts the Y-up pose to Z-up. Run `npm test` after installing Node dependencies to compare Three.js and Blender projections for four aspect ratios.

Cycles opens the source once for an entire batch. Blender reuses the scene, camera and persistent Cycles data, updates the framing for each shot, and removes temporary lights and sky between shots. The server publishes each finished PNG and optional metadata while the remaining cameras render. All changes are in memory. It uses a perspective camera with a 36 mm horizontal sensor and the selected lighting. Original scene lights, geometry, materials and color management remain in the render. Camera effects, compositor and sequencer are bypassed. Reflections, shading, procedural textures and scene lights can look different from the GLB preview.

On macOS, Cycles automatically selects a Metal GPU when available. Otherwise it uses the CPU. If a Metal render fails, the app retries the shot once in a fresh Blender process on the CPU and uses the CPU for the remaining cameras in that batch. A new render or batch tries Metal again. The progress display identifies the device, and metadata records it in `render.device` as `METAL` or `CPU`.

The server allows one hour per shot, resetting the timer when a camera completes. A fatal Blender crash can require a fresh process for the unfinished cameras. Completed images are kept. API clients that omit quality use the SAMPLES environment variable, defaulting to 16. The service processes trusted local jobs only and has no shared accounts, permanent render history or remote GPU queue.

To rebuild the example scene, run `blender -b --python-exit-code 1 -P scripts/courtyard.py -- samples/Courtyard.blend`.
