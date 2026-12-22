# B650M-A rear I/O shield structure study

Independent Blender candidate based on the existing MSI PRO B650M-A WIFI teaching-board scene. It adds one missing, visually important PC assembly part: a separate stamped-steel rear I/O shield between the motherboard ports and a case opening.

## Files

- `b650m-io-shield-study.blend` — editable full-scene copy containing the existing board and the new shield assembly.
- `b650m-io-shield-study.glb` — shield-only selectable assembly. It is intentionally kept outside `public/` and is not a default game asset.
- `build_candidate.py` — reproducible Blender scene creation, port cutouts, render and GLB export.
- `qa_candidate.py` — offline mesh boundary and degenerate-face audit.
- `io-before.png` — original board-only rear-I/O view from the existing Blender project.
- `io-after.png` — same scene camera, board and lighting with the shield added.

## What changed

The candidate adds a thin zinc-plated sheet, individually pierced port windows, shallow folded edge returns and six simplified lanced spring contacts. The openings line up with the existing model's DisplayPort, HDMI, USB-A, LAN, antenna and audio connector proxies. It adds a tangible assembly step and makes the port wall read as a case-mounted metal component.

## Reference and accuracy boundary

- [MSI PRO B650M-A WIFI product page](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI) is the model-specific product reference.
- [MSI PRO B650M-A WIFI specifications](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification) and the [official manual](https://download.msi.com/archive/mnu_exe/mb/PROB650M-AWIFI.pdf) confirm the rear-I/O connector set and show the I/O shield as a separate case-installation part.
- [MSI official rear-I/O layout sheet](https://storage-asset.msi.com/specSheet/us/mb/PRO%20B650M-A%20WIFI.pdf) is used to cross-check port grouping and order.

This is an original teaching proxy, not MSI CAD and not a copy of OEM artwork. The existing board script is authored from approximate coordinates. Its rear-port centers span about 190 mm along the edge, so this shield was fitted to those existing proxy coordinates. The study panel is about 205 × 35 mm and is visibly longer than a real compact motherboard I/O shield should be. The manufacturer references do not provide a mechanical shield drawing. Do not claim exact OEM dimensions, grounding continuity, chassis aperture fit or compatibility with any real case. The spring fingers and sheet gauges are illustrative. No pinout, electrical shielding effectiveness or physical assembly was tested.

## Budget and validation

Blender 5.2.6 LTS, background CPU rendering with 2 threads, Cycles 12 samples. The source board asset and default game resources were left unchanged. The generated shield-only GLB is 142,732 bytes and contains 2,280 triangles across 11 mesh objects, grouped under one assembly root. The offline mesh audit found 0 boundary/non-manifold edges and 0 degenerate faces in those 11 meshes. Object-to-object clearance and physical collision were not measured.

SHA-256 for `b650m-io-shield-study.glb` is `4668c1db38c85339b1fe4fff9c99c42b65203f6f39b81726ff2a463669999989`.

Validation was limited to successful Blender GLB export and visual inspection of the same-camera render. No game build, runtime integration, browser, hardware/GPU performance, collision, physical-fit or electrical testing was run. The candidate should remain opt-in and fall back to the existing board-only model if an integration cannot load it.

## Optional integration suggestion

Keep the shield as a separate selectable accessory rather than merge it into the board's semantic GLB. If a future Atlas or workshop preview uses it, load it only for this B650M study, expose it as a separate `io-shield` piece, and place it from the board's existing local origin. Leave the current board GLB as the standard fallback. Do not present the candidate as a verified MSI part or physical case-fit component.
