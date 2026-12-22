# MSI Trident X 9th motherboard photo study

## Decision

The referenced image is a top-down interior photograph of an opened MSI Trident X 9th system, not a clean standalone motherboard photograph. The motherboard occupies the right/lower part of the chassis, several cables cross its surface, and a large fan/bracket assembly obscures the area to its left. The outer PCB contour and complete slot/port edges are not visible. No board dimensions or scale reference are provided. The image supports studying the visible board finish and an open LGA socket area, but cannot support a reliable complete motherboard outline, connector layout, thickness, or full 3D reconstruction.

To avoid inventing those details, this candidate is a **photo-observation scene**, not a motherboard model. The Blender scene and GLB contain two shallow display panels, one with the full source photograph and one with a crop that deliberately retains nearby cable/chassis context. No standard ATX, micro-ATX, AM5, DIMM, PCIe, rear-I/O, or socket geometry has been inferred or fabricated.

## Source and license

- Photograph: [Motherboard MSI Trident X 9th 20201120 DSC6186.jpg](https://commons.wikimedia.org/wiki/File:Motherboard_MSI_Trident_X_9th_20201120_DSC6186.jpg)
- Author: **PantheraLeo1359531**
- Commons identifies it as the MSI Trident X 9th motherboard with its CPU socket open, captured from above within the chassis.
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
- The local source is the 1280×853 Commons thumbnail. `textures/trident-x9-system-overview.jpg` preserves the full photo. `textures/trident-x9-board-context.jpg` is a crop of the motherboard region with a small contrast adjustment. No elements have been reconstructed or removed from the crop.

## Files

- `source/motherboard-1280.jpg` — locally retained Commons thumbnail.
- `textures/` — overview photo and contextual board crop used in the scene.
- `msi-trident-x9-board-photo-study.blend` — editable Blender 5.2.6 photo-display scene.
- `msi-trident-x9-board-photo-study.glb` — the two display panels with embedded images. This is **not** an interactive motherboard mesh.
- `msi-trident-x9-photo-overview.png` — overview render.
- `msi-trident-x9-board-context.png` — larger view of the obstructed motherboard area.
- `prepare_textures.py` and `build_asset.py` — reproducible preparation/export scripts.

The GLB is 652,640 bytes (SHA-256 `aabd6dd2d79c46129dc34e532412fcf47de3908360049760595db4dfbf040da1`). The editable Blender project is 740,311 bytes.

## Boundaries

The source is perspective photography with a 28 mm lens. Cables, fan, cooler and chassis obscure the board, and the photograph has no scale cue. Any attempt to infer a complete board shape, ports, slot positions or physical thickness from this one view would add unsupported geometry. The sample must not be presented as a general-purpose motherboard, ATX/AM5 layout, or parts-compatibility reference.

Built offline with Blender 5.2.6, two threads, 12 Cycles samples and denoising. No game, browser, build pipeline, Docker service, or runtime validation was used. Nothing has been added to the public game asset directory.
