# PreViz Studio Lite 2.0

[Download Lite · v2.0.0](https://github.com/rupertknowles-max/previz-studio/releases/download/v2.0.0/PreViz-Studio-Lite-2.0.0.zip) · [Install on macOS](#install-on-macos) · [Windows and Linux](#windows-and-linux) · [Capture your first shot](#capture-your-first-shot)

Plan a shot in a 3D set, compare lenses and capture a clean reference image for a storyboard or an AI video prompt. Lite opens Blender scenes directly using your local Blender installation. Three.js draws the live view and captures PNGs up to 4K.

![Desert House in PreViz Studio Lite with a 35 mm lens, widescreen framing and the camera position strip open](docs/screenshots/framing.jpg)

## Install on macOS

1. Install [Blender](https://www.blender.org/download/) in **Applications**. Use a browser with WebGL 2. Lite uses the Python runtime and glTF exporter included with Blender.
2. Download **PreViz-Studio-Lite-2.0.0.zip** from the link above. The GitHub **Source code** archives are for developers.
3. Unzip the package and move the entire folder somewhere permanent. Keep the launcher, scripts and app files together.
4. Double-click **Start PreViz Studio Lite.command**. Leave Terminal open while you work. Lite opens [the local app](http://127.0.0.1:8011/) in your browser. Press **Control-C** in Terminal to stop it.

For a Desktop shortcut, select the launcher in Finder, choose **File → Make Alias** and drag the alias to the Desktop.

For GLB files and the built-in Desert House, you can also open `dist-lite/index.html` directly without Blender. Use the launcher for `.blend` files. The app runs locally and needs no account or internet connection after installation.

## Windows and Linux

The double-click launcher is specific to macOS. On Windows or Linux, extract the same **PreViz-Studio-Lite-2.0.0.zip**. Open `dist-lite/index.html` in a WebGL 2 browser to use Desert House, import GLB files and capture images without installing anything else.

For direct **.blend** import, install Blender and Python 3.10 or later. Open a terminal in the extracted folder containing `lite_server.py`. The helper uses the Python standard library.

**Windows PowerShell** · This setup has not been tested on Windows. Replace the example path with your installed Blender executable.

```powershell
$env:BLENDER = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
py -3 -I lite_server.py
```

**Linux** · With `blender` on your PATH, run

```sh
python3 -I lite_server.py
```

If Blender is elsewhere, set `BLENDER` to the full path of its executable first. On either platform, open [127.0.0.1:8011](http://127.0.0.1:8011/) in your browser while the helper is running. Press **Ctrl+C** in the terminal to stop it.

## Capture your first shot

1. Try **Desert House** or click the scene name and choose **Open .blend…** or **Open GLB…**. Select your model. Blender prepares a temporary preview automatically and leaves the original unchanged.
2. Drag to look around. Use **W A S D** to move, **Q / E** to move down or up and **Shift** for faster travel. Right-drag to pan. Press **R** to reset.
3. Choose a lens and aspect ratio. Adjust the time of day, then press **V** to save the camera with a name and notes. Press **C** to compare saved views.
4. Open **Project → Capture settings** to select a style and resolution. Click **Capture** or press **P**. Your browser downloads the PNG without the viewfinder or guides.

![Saved cameras for the same house at 35, 50 and 85 mm, with the entrance detail selected](docs/screenshots/saved-cameras.jpg)

| Capture style | What you get |
| --- | --- |
| Viewport | The lit scene with your colour and contrast adjustments |
| Clay | Neutral surfaces for judging shape and lighting |
| Flat colour | Unlit colours and textures |
| Depth | Near surfaces in white, fading to black at the depth limit |

The resolution sets the long edge. At 4K, a 16:9 shot is 3840 × 2160 and a 2.39:1 shot is 3840 × 1607. Turn on **Save metadata** for a separate JSON file with the lens, camera pose, lighting, framing and shot notes. Allow multiple downloads if the browser asks.

## Keep your work

Lite remembers recent files, cameras and preferences in the current browser. **Project → Project files → Save project** downloads a portable `.previz.json` backup. Keep the model and captured images alongside it. To restore, open the model first, then choose **Open project…**. Lite starts a backup download before replacing the current cameras and settings.

**Upgrading from 1.x** · Keep your previous projects and images. The old launcher, standalone HTML and Lite launcher use separate browser storage. Transfer shots with a saved project file. Clearing browser data can remove local copies and unsaved camera libraries.

## If a scene looks different

Use trusted, static Blender files up to 512 MiB or self-contained GLB files. The preview uses visible geometry and the active perspective camera's starting pose when available. **Project → Lighting** lets you switch to an approximation of Blender's lights. Procedural materials, animation and effects may differ. Relative texture paths and linked libraries may be unavailable in the temporary copy. Packed assets are the most reliable.

If **Open .blend…** is missing, check that Blender is in Applications and reopen the launcher. If the browser does not open, check Terminal and visit [127.0.0.1:8011](http://127.0.0.1:8011/).

## Build from source

Use Node.js 22.12 or later in the 22.x series, npm and Python 3.10+ for packaging. From the repository root run

```sh
npm ci
npm run build
npm start
```

The build writes `dist-lite/index.html`. Run `npm run package` to create the Mac ZIP in `releases/`. To run the browser, Blender import, projection and packaging checks on macOS, use

```sh
npx playwright install chromium
export BLENDER="/Applications/Blender.app/Contents/MacOS/Blender"
npm run check
```

## Licence

PreViz Studio Lite is licensed under the [MIT License](LICENSE).

[Three.js](licenses/three.txt), [Lucide](licenses/lucide.txt) and [Inter](licenses/inter.txt) retain their own licences. The standalone HTML includes all four licence notices.
