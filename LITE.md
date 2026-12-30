# PreViz Studio Lite for Mac

1. Install Blender in Applications. Lite uses Blender's included Python and glTF exporter. No separate Python installation or internet connection is needed.
2. Unzip the whole package and double-click **Start PreViz Studio Lite.command**. Keep the Terminal window open while using Lite. The launcher opens your browser at http://127.0.0.1:8011/.
3. Click **Desert House → Open .blend…** and choose a trusted scene. Blender opens a temporary copy in the background. You do not need to export anything. For GLB files, choose **Open GLB…**.
4. Frame the shot, then click **Capture** or press **P** to download a PNG. Choose the size and style under **Project → Capture settings**. **Save metadata** adds a separate JSON download.

Press **V** to save a camera and **C** to recall one. **Project → Project files → Save project** downloads a backup of the shots and settings. Keep the model separately. Recent files and cameras use browser storage. If you used the standalone HTML version, save a project there and open it in the launched version to transfer your shots.

To stop Lite, press Control-C in Terminal. Double-click the launcher to reopen it. If Blender is missing, the standalone edition still supports GLB and Desert House.

## Scene support

Lite accepts a single trusted .blend up to 512 MiB. The original stays unchanged. A local helper makes a temporary scene preview, then removes the temporary files. The browser can retain a local copy to reopen recent scenes. Files stay on your Mac.

The preview uses visible static geometry and the active perspective camera's starting pose where available. **Project → Lighting** lets you switch between studio lighting and an approximation of the Blender lights. External textures or linked libraries may be missing if they depend on relative paths. Packed resources travel with the scene. Procedural materials, animation and effects can look different. Capture uses Three.js. Cycles and batch rendering require the full edition.
