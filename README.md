# CAD Studio — Browser CAD Viewer Starter

A beginner-friendly browser application built with HTML, CSS, JavaScript, Three.js, Vite and dxf-parser.

## 1. Requirements

- Node.js 20.19+ or 22.12+
- A modern browser with WebGL support
- VS Code (recommended)

## 2. Run the project

Open this folder in VS Code, then open the integrated terminal:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

To create a production build:

```bash
npm run build
npm run preview
```

## 3. Formats in this starter

| Format | Status | Notes |
|---|---|---|
| STL | Implemented | Mesh geometry |
| OBJ | Implemented | OBJ geometry/groups |
| GLB | Implemented | Binary glTF |
| GLTF | Implemented | Self-contained glTF JSON; external referenced assets are not resolved in this starter |
| PLY | Implemented | Mesh geometry |
| FBX | Implemented | Three.js FBX loader |
| 3MF | Implemented | Three.js 3MF loader |
| 3DS | Implemented | Three.js TDS loader |
| DXF | Basic 2D support | LINE, CIRCLE, ARC and polyline entities |
| STEP / STP | Not yet implemented | Integrate OpenCascade.js or another browser CAD kernel |
| IGES / IGS | Not yet implemented | Integrate a CAD kernel/converter; verify supported import API |
| DWG | Not yet implemented | Usually needs a licensed SDK or conversion to DXF |

"All common CAD formats" is not one universal browser API. Mesh formats and parametric CAD exchange formats use different data structures. STEP/IGES need a CAD kernel, and DWG is a proprietary format. Do not label these as supported until the relevant parser/conversion module has been added and tested.

## 4. What is included

- Dark CAD-style workspace
- Drag-and-drop and file picker
- Format detection
- Three.js 3D viewport with orbit / pan / zoom
- Front, top and right camera presets
- Solid / wireframe toggle
- Fit-to-model and reset camera
- Bounding-box dimensions for 3D meshes
- Basic DXF 2D canvas renderer
- Local browser processing (files are not sent to a server)
- Screenshot export

## 5. Known limitations / next improvements

1. Add OpenCascade.js for STEP and IGES import. Run it in a Web Worker for large models; configure its WASM asset paths according to the exact package version.
2. Add a DWG conversion workflow using a licensed SDK or a trusted conversion service. A browser-only, unrestricted DWG parser is not assumed.
3. Improve DXF support for SPLINE, ELLIPSE, HATCH, DIMENSION, INSERT/block transforms, text and layers.
4. Add multi-file GLTF asset resolution (or accept GLB as the preferred self-contained format).
5. Add orthographic 2D projections of 3D models (front/top/side) and a dedicated drawing sheet view. The current 2D tab is for DXF drawings.
6. Add measurement tools, section planes, material display, component visibility and selection.
7. Validate files, limit memory use and consider worker-based parsing for large uploads.

## 6. Suggested development sequence

**Milestone 1:** Test STL, OBJ and GLB import; confirm camera and fit-to-model.

**Milestone 2:** Test DXF drawings and improve entity coverage.

**Milestone 3:** Integrate OpenCascade.js for STEP/IGES.

**Milestone 4:** Add 2D orthographic projections, measurement and model inspection.

**Milestone 5:** Add automated tests, error handling and deployment.

## 7. Important notes

- The dimensions displayed for mesh formats are model-space bounding-box values. They do not imply a known unit. STL files often do not contain unit metadata.
- GLTF files that reference external textures or binary buffers may need an asset-aware upload workflow. GLB is usually easiest for a single-file upload.
- Large CAD files can consume substantial browser memory. Start testing with small sample files.
- This is a client-side viewer starter, not a certified engineering validation or CAD editing system.

## 8. Changelog (v1.1)

- Fixed: DXF `LINE` entities were never drawn (dxf-parser returns them as `vertices`).
- Fixed: the 2D canvas was sized while hidden, so DXF output was blank or blurry; it now sizes from the parent viewport.
- Fixed: the drawing disappeared on window resize.
- Fixed: Top/Bottom presets no longer change `camera.up` (OrbitControls does not track it).
- Added: Back, Left, Bottom and Iso views; bounding-box overlay (3D and DXF); triangle/vertex counts; Z-up toggle.
- Added: magic-byte format detection (GLB, FBX, PLY, STEP, DWG) before the extension fallback.
- Added: DXF pan (drag) and zoom (wheel); Fit and Reset work in 2D.
- Changed: load errors appear in the inspector message box instead of `alert()`.
