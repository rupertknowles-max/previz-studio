# PreViz Studio camera motion

**Status** — Proposal for future development. No motion features have been implemented as part of this specification.

## Purpose

Plan camera movement in a 3D set and export reference video for AI image and video generation. The priority is consistent framing, geometry, movement and timing across beats and takes. Photorealism is optional.

The first useful release should let a filmmaker select two or more saved cameras, turn them into a timed move, preview and adjust the move, then export a reference clip and matching stills.

## Example shot

A five-second move through the living room. The camera starts wide, passes the Christmas tree and settles on a present. The middle keyframe controls which side of the tree the camera passes.

| Time | Framing | Purpose |
| --- | --- | --- |
| 0 s | Wide view of the living room | Establish the sofa, tree and window |
| 2 s | Medium view beside the tree | Control clearance and reveal the present |
| 5 s | Close view of the present | Hold attention on the final beat |

At 24 fps the export contains 120 frames. The operator can duplicate the shot later to compare a slower push-in or a lower camera without rebuilding the set.

## Concepts

| Term | Meaning |
| --- | --- |
| Scene | A set and its coordinate system, lighting and saved cameras |
| Camera | An existing saved static viewpoint |
| Keyframe | A camera state at a specific time within a shot |
| Shot | A timed sequence with its own framing, motion and export settings |
| Take | An independently editable variation of a shot |
| Target | A point or object used to control where the camera looks |

Proposed default behaviour is to copy a saved camera into a keyframe. Editing or deleting the saved camera later should leave existing shots intact. Keep the aspect ratio fixed within a shot. When mixing cameras with different ratios, show the crop before accepting the change.

## 1. Camera animation

### Workflow

1. Open a scene and select **Motion** beside **Cameras** and **Project**.
2. Create a shot. Start with five seconds, 24 fps and the current aspect ratio.
3. Add a keyframe from the live camera or a saved view at the playhead.
4. Move the playhead, reframe the camera and add another keyframe. Repeat as needed.
5. Play, loop, scrub or step one frame at a time. Adjust timing and easing until the path feels right.
6. Save the shot and export the selected reference outputs.

### Interface

Keep the current stills workspace uncluttered. Opening Motion reveals a timeline below the viewport and a sidebar with independent collapsible sections. Closing Motion hides both without discarding edits.

```text
PreViz Studio   Living Room ▾      Controls   Cameras   Motion   Project   Capture

┌──────────────────────────────────────────────────────────────────────┐
│                          Camera view                                 │
├──────────────────────────────────────────────────────────────────────┤
│ Start   ◀   Play   ▶   End          00:02:12 / 00:05:00       Loop   │
│ 0s          1s          2s          3s          4s          5s       │
│ ◆───────────────────────◆───────────────────────────────────◆        │
│ + Keyframe             Duration  5s      FPS  24       Smooth ▾      │
└──────────────────────────────────────────────────────────────────────┘
```

| Sidebar section | Controls |
| --- | --- |
| Shot settings | Name, duration, frame rate and aspect ratio |
| Camera movement | Custom path initially, movement presets later |
| Keyframes | Add, select, update, retime, duplicate and remove |
| Target | Free rotation initially, target controls later |
| Interpolation | Path shape, easing and holds |
| Camera behaviour | Stabilised by default, optional operator motion later |
| Export | Style, resolution, file formats and destination |

Show the playhead time in minutes, seconds and frames. Snap edits to frames. Keep preview navigation separate from editing a keyframe so inspecting a view cannot silently change a shot. Show when a selected keyframe has unsaved changes.

### Camera state and interpolation

- Store position in original scene units, orientation including yaw, pitch and roll, focal length in millimetres and keyframe time. Reserve focus distance for a future depth-of-field control.
- Keep the existing 36 mm horizontal sensor convention. Record the coordinate system and rotation order explicitly. Use quaternions internally to avoid unwanted flips across the ±180° boundary.
- Separate **path shape** from **timing**. Start with straight segments and smooth curves. Support constant speed, ease in, ease out, ease in/out and hold. Add editable speed curves later.
- Smooth paths should pass through the intended positions without an unintended stop at every keyframe. Use distance along the curve for constant travel speed. Check for overshoot near walls and furniture.
- Interpolate focal length independently of position. Distinguish a physical dolly from a lens zoom.
- Evaluate camera state from the requested time. Scrubbing backwards, jumping to a frame and exporting that frame should give the same result.
- Keep lighting, time of day, colour settings and depth range fixed across the shot unless explicitly animated in a later release.

### First playback milestone

A two-camera move plays and scrubs correctly. Adding a middle keyframe changes the route. Retiming a keyframe changes the timing without modifying the saved source cameras. A single camera can produce a locked-off shot. Reopening the scene restores the shot and keyframes.

## 2. Reference video export

Use the existing Three.js preview renderer. Render frames at precise timeline positions and encode them with FFmpeg through the local service. Export speed can vary with hardware without changing the duration or pacing of the clip.

### Output choices

| Setting | Proposed choices |
| --- | --- |
| Resolution | 720p, 1080p by default, 2K or 4K using PreViz Studio's long-edge convention |
| Frame rate | 24 by default, 25 or 30 fps |
| Duration | Five seconds by default, editable |
| Video | MP4 for review and compatible generation tools |
| Frames | Numbered PNG sequence, first frame and last frame |
| Camera data | Versioned JSON with keyframes, interpolation and optional per-frame matrices |
| Description | Optional text description of camera movement and framing |

| Style | Reference purpose |
| --- | --- |
| Viewport | Lit colour, framing and spatial continuity |
| Clay | Shapes, blocking and lighting direction |
| Flat colour | Unlit surface colours and separation |
| Depth | Camera distance with a fixed near-to-far mapping across the clip |
| Wireframe, future | Inspect geometry and camera movement |
| Object ID, future | Stable labels for individual objects across frames |
| Motion vectors, future | Per-pixel movement direction and magnitude |

Start with Viewport and Depth. Reuse Clay and Flat colour once the export path is working. Allow separate passes from the same camera trajectory. Keep icons, guides, camera readouts and editor overlays out of every exported frame.

### Timing and reliability

- Define frame count, rounding and endpoint behaviour once for playback and export. Proposed convention for a move spanning the entire clip is to sample both endpoint poses across frames 0 through N−1. At 24 fps a five-second clip ends on frame 119. Do not append a 121st frame.
- Extract first and last PNGs from the actual exported frame sequence. They should match the clip framing exactly, including any encoder padding.
- Use identical frame indices, projection and camera transforms for all reference passes. Record depth units, clipping range and polarity. Retain lossless PNGs when exact depth values matter.
- Stream frames or use a bounded queue to avoid holding an entire 4K sequence in memory. Show progress, allow cancellation and report failed frames or encoder errors.
- Check FFmpeg availability before MP4 export. Keep PNG export available independently. Avoid overwriting earlier takes.
- Account for odd image dimensions at wide aspect ratios. Agree on padding or cropping before encoding and document the resulting dimensions.

### Example export folder

```text
Living-Room-Shot-01/
  Take-01/
    viewport.mp4
    depth.mp4
    clay.mp4
    first-frame.png
    last-frame.png
    camera-motion.json
    shot-description.txt
    frames/
      viewport-000000.png
      viewport-000001.png
      ...
```

Only generate the outputs selected by the user.

### Camera data example

Illustrative format for a separate two-keyframe move. Finalise the schema and coordinate conversion before implementation.

```json
{
  "version": 1,
  "scene": "Living Room",
  "shot": "Shot 01",
  "take": "Take 01",
  "durationSeconds": 5,
  "fps": 24,
  "frameCount": 120,
  "resolution": [1920, 1080],
  "aspectRatio": "16:9",
  "coordinates": "Blender Z-up, scene units",
  "sensorWidthMm": 36,
  "path": "linear",
  "easing": "ease-in-out",
  "keyframes": [
    {
      "frame": 0,
      "position": [2.5, -4.2, 1.4],
      "rotationQuaternionXYZW": [0.70710678, 0, 0, 0.70710678],
      "lensMm": 35
    },
    {
      "frame": 119,
      "position": [2.5, -2.2, 1.4],
      "rotationQuaternionXYZW": [0.70710678, 0, 0, 0.70710678],
      "lensMm": 35
    }
  ]
}
```

For interoperability, specify camera-local axes, quaternion ordering, matrix layout, transform direction and the conversion from the normalised browser preview. Include projection parameters and scene identity. Validate by reproducing selected frames in Blender.

### First export milestone

A five-second 24 fps shot produces a playable 120-frame MP4. Viewport and depth passes align on the first, middle and final frames. Exporting again produces the same camera trajectory. A slow preview machine produces the same clip timing.

## 3. Cinematography and takes

### Movement presets

Offer presets as editable starting points. A typical interaction is to select **Dolly in**, enter two scene units over five seconds and preview the move.

| Preset | Behaviour |
| --- | --- |
| Dolly in or out | Translate along the viewing direction |
| Truck | Move sideways |
| Pedestal | Raise or lower the camera |
| Pan or tilt | Rotate horizontally or vertically |
| Orbit | Travel around a target |
| Crane | Combine elevation and travel |
| Push-in | Approach a chosen point of interest |
| Dolly zoom | Coordinate travel and focal length to preserve subject size |
| Handheld | Add controlled, repeatable operator movement |
| Locked off | Hold a fixed pose |
| Custom path | Connect manually placed keyframes |

Keep optional handheld intensity, inertia, banking, breathing, drift and stabilisation separate from the underlying path. Store a random seed for repeatable variations.

### Targets and director's view

Allow the user to pick a 3D location or an object in the viewport. Support free rotation, target lock, transitions between targets and framing offsets such as a subject held on a third. Add tracking when animated objects are available.

An optional external view should show camera positions, viewing direction, field of view, path, target and potential collisions. Offer top-down, side, free 3D and split views. Moving the inspection camera must leave the shot camera unchanged. Flag collisions and obstructions before considering automatic path corrections.

### Project structure

Organise takes under shots within a scene. Duplicating a take should preserve the original. Example variations for an establishing shot include slow dolly, static wide and crane down.

Consider a versioned JSON-based `.previz` project file for archiving and transfer. Store scene references, camera definitions, shots, takes, timing, lighting, targets and export settings. Decide whether to bundle assets or provide a relink workflow. Preserve the existing saved cameras and browser autosave behaviour.

## 4. Subject blocking

Introduce simple stand-ins such as mannequins, animals, cubes, spheres and imported GLB objects. Animate position, orientation and scale independently. Let the camera track a proxy or a specific point on it. Give each proxy a stable identifier across frames and takes.

| Time | Camera | Cat proxy |
| --- | --- | --- |
| 0 s | Stationary wide | Sits beside sofa |
| 1 s | Begins a slow push-in | Turns towards tree |
| 2 s | Tracks left | Walks towards tree |
| 3 s | Lowers towards floor | Crouches |
| 4 s | Holds position | Jumps |
| 5 s | Tilts up | Lands in tree |

The purpose is to communicate position, scale, timing and occlusion. Detailed character performance can be developed separately.

## AI generation evaluation

Pair the exported guidance with approved location images, character references, lighting references and performance prompts. Test each target generation model with the same short shot. Record which inputs it accepts and whether it preserves the intended camera path, timing, subject placement, parallax and scene geometry.

A reference video alone does not guarantee faithful camera motion. Compare viewport-only guidance with depth, endpoint images and explicit trajectory data where supported. Check for unwanted transfer of proxy shapes or clay shading. Use the results to decide which export formats deserve priority.

## Decisions to revisit

1. Which generation workflow should the first test target, and which inputs, aspect ratios and durations does it accept?
2. Should the first release support smooth curves or start with straight segments and easing?
3. Should changing duration scale all keyframe times or preserve their frame numbers?
4. How should the editor handle mismatched camera crops, deliberate full rotations, holds and looping endpoints?
5. Should FFmpeg ship with the local app or be detected separately? What should happen if the browser tab closes during export?
6. When a Blender set changes, how should the user relink a shot and confirm that its scene scale and origin still match?
7. Should project files store references only or include portable scene assets?

**Suggested starting point when work resumes** — Build the timeline and a two-camera move first. Validate it with a five-second living-room shot. Add deterministic viewport and depth export before investing in advanced movement presets or animated subjects.
