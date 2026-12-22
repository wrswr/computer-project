# Compact rear I/O component study

Independent, editable Blender teaching candidate. Version 2 improves the connector structure with true through-openings, hollow shells, recessed inserts and contact details. It does not modify the original B650M board model, any default asset or game code.

## Deliverables

- `compact-rear-io.blend` — editable standalone scene.
- `compact-rear-io.glb` — standalone runtime-format candidate, not placed in `public/`.
- `build.py` — reproducible model, render and export script.
- `compact-io-front.png` and `compact-io-angle.png` — front and three-quarter studio renders.

## Scale and design intent

The carrier follows the common rear-I/O shield envelope of approximately 158.75 × 44.45 mm. Connector groupings are a teaching arrangement showing video, USB-A, LAN, audio and antenna barrel types. The dimensions and positions are not an OEM MSI drawing. The model uses 1 Blender unit = 1 metre and exports with the usual glTF Y-up conversion. USB/video/LAN connectors now have open shell frames, recessed insulators and selected contact details. Openings are Boolean-cut through the thin carrier. Audio and antenna barrels have through-bores and recessed inner contacts. Internal connector geometry is still schematic.

The previous oversized shield candidate remains in `../msi-pro-b650m-a-wifi-io-shield-study/` for comparison. Its 205 mm wide plate was based on approximate port coordinates in the existing board proxy and was visibly unsuitable as a compact physical shield. This new candidate uses a conventional envelope but is independent and has not been fitted to the existing board. Treat it as a standalone scale reference until exact board-port coordinates are validated.

## Manufacturer references

- [MSI PRO B650M-A WIFI product page](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI)
- [MSI PRO B650M-A WIFI specifications](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification)
- [MSI PRO B650M-A WIFI official manual](https://download.msi.com/archive/mnu_exe/mb/PROB650M-AWIFI.pdf)
- [MSI official product specification sheet](https://storage-asset.msi.com/specSheet/us/mb/PRO%20B650M-A%20WIFI.pdf)

These sources support the model family and connector categories. Exact locations, cutout dimensions, sheet gauge, spring contacts and fit are approximations. This is not MSI CAD, does not establish compatibility with a specific chassis, and should not be represented as the actual supplied shield.

## Asset QA

Created with Blender 5.2.6 LTS in background CPU mode, two threads, Cycles 12 samples. Exported GLB size is 1,116,092 bytes with 16,322 triangles across 119 mesh objects. Static mesh audit reports 0 non-manifold edges and 0 degenerate faces. No game, browser, physical fit, connector clearance or GPU performance validation was performed.

SHA-256 `compact-rear-io.glb` — `5103ce9a54242773b58464cc84258f47592bbe2cce88e2c0e4030d0e046fa8fa`.

## Integration recommendation

Keep this as an optional isolated study asset. The current board proxy has approximate rear-port coordinates that do not match the shield's conventional envelope. Do not overlay it on the existing B650M board until port positions and board-local transform are revised or measured. Preserve the current board-only model as fallback. No UI or game integration has been made.
