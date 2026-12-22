# B650M-A semantic rear-I/O alignment candidate

This is an isolated candidate built from `docs/art/msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend`. It repacks the intact connector groups by translation. Their internal spacing and dimensions remain unchanged. Target Y ranges are BIOS [-76,-72] mm, DP [-70,-54] mm, HDMI [-52,-37] mm, USB stacks [-35,-22.5] and [-20,-7.5] mm, LAN [-7.5,8.5] mm, Wi-Fi [11.5,28.5] mm and audio [37,77] mm. The computed outer span is 153 mm, inside the 158.75 mm teaching envelope. Cutout centers and sizes are generated from the transformed shell bounds. The board origin and other component geometry are left unchanged. The reference board and public standard resources were not overwritten.

## Evidence and files

- `b650m-io-aligned.blend` — editable candidate scene.
- `motherboard-semantic-io-aligned.glb` — candidate with the existing Atlas semantic group names preserved, plus `msi-b650m-rear-io-shield`.
- `build_candidate.py` — reproducible transform, grouping, render and export script.
- `io-before.png` — existing source I/O view.
- `io-after.png` — candidate render using the source scene camera.
- `io-after-angle.png` — oblique candidate view.
- `render_angle.py` — reproduces the oblique render.

## Static record

Blender 5.2.6 LTS, background CPU, two threads, Cycles 12 samples. Candidate GLB size is 5,834,452 bytes with 116,753 triangles across 20 semantic meshes/groups. Existing group names include `msi-b650m-pcb`, `msi-b650m-cpu-socket-am5`, `msi-b650m-dimm-*`, `msi-b650m-pcie-*`, `msi-b650m-m2-*`, `msi-b650m-rear-io` and other original board groups. The shield is separately named `msi-b650m-rear-io-shield`.

SHA-256: `3fc5e5a520e5a8006dd0f1b86d52e46b1722e1bf95fde21bfd9937bfb7f6785e`.

## Integration decision and blocker

Do not connect this candidate in `AtlasModelViewer` yet. The port-group span fits numerically, and the candidate cutouts are generated from shell bounds. However, the retained oblique render still shows a dark shield surface obscuring part of the port field and apparent interference around lower audio/Wi-Fi details. Static span checks do not prove front-face clearance, connector aperture visibility, or collision-free seating. This is a concrete unresolved visual/geometry issue. It is unsafe to claim a fitted result or replace the existing semantic model. The standard `motherboard-semantic.glb` and PBR model remain untouched and are the fallback.

The current shield dimensions are a study target based on a common 158.75 × 44.45 mm envelope, not an MSI drawing. Further integration requires correcting the per-connector cutout mapping and inspecting the aperture/port interface before creating or wiring a public candidate. No game build, browser, application QA, or Docker work was run.
