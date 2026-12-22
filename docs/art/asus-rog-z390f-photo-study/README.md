# ASUS ROG Strix Z390-F Gaming photo-based teaching sample

Blender / GLB study available as a reference in the hardware atlas. It is excluded from playable build compatibility and scoring.

## Source and license

- Photograph by **PantheraLeo1359531**: [Wikimedia Commons file page](https://commons.wikimedia.org/wiki/File:Asus-ROG-Strix-Z390-F-Gaming-Motherboard_20201120_DSC6025.jpg)
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
- A 1280px Commons derivative is stored in `source/z390f.jpg`. `textures/z390f-board-photo.png` is a polygon-masked, cropped and resized derivative used on the board face. No claims of manufacturer endorsement.
- The Commons file page includes a connector-annotated description keyed to the ASUS manual. That description and manual support the visible platform and approximate component locations.

## Deliverables

- `asus-rog-z390f-photo-study.blend` editable Blender 5.2.6 project.
- `asus-rog-z390f-photo-study.glb` exported photo-based model.
- `z390f-top.png`, `z390f-angle.png`, `z390f-reverse.png` renders.
- `prepare_textures.py` and `build_asset.py` reproducible local scripts.

## Scale and platform

ASUS specifies ATX dimensions of **305 × 244 mm** in its [ROG STRIX Z390-F manual](https://dlcdnets.asus.com/pub/ASUS/mb/LGA1151/ROG_STRIX_Z390-F_GAMING/E14842_ROG_STRIX_Z390-F_GAMING_UM_V2_WEB.pdf). The board coordinate frame is X=305 mm, Y=244 mm, Z=3 mm illustrative substrate thickness, with the photo on +Z. The board is Intel Z390 for 8th/9th-generation Intel desktop processors, with an **LGA1151** socket and **DDR4** DIMM sockets. It is not an AM5 board and DDR5 is not supported by this sample.

Separate approximate geometry includes the LGA1151 retention frame, four DDR4 DIMM socket bodies and latches, two PCIe connectors, M.2 connector/standoff indicators, and a generic rear-I/O shield block. Heatsinks remain photographic details. Placement is traced from the photograph and checked against the board/manual diagram. Positions and dimensions besides the ATX envelope remain approximate. Connector interiors and exact pin detail are not modeled.

## Static asset notes

The model intentionally uses the photograph as the dominant board-face surface. It is a photographic teaching prop with separately modeled selected structures, not a CAD board or a complete connector-level reconstruction. The reverse is only a plain PCB back surface because no reverse photograph was requested or used. Do not use for manufacturing, physical fit, electrical pinout, or compatibility certification.

Blender 5.2.6 offline render/export used two threads, 16 Cycles samples with denoising, and 960×768 stills. No game/browser/build/Docker validation or runtime integration was performed.

## Blender asset QA follow-up

After the initial static review, the board image was moved from a separate coplanar sheet onto the PCB's upper face material/UVs. M.2 standoffs received the silver fastener material and were moved into substrate contact. M.2 connector bodies were lowered to meet the PCB. LGA1151 retention bars were moved into the socket frame, DIMM latches shortened to avoid touching neighboring latch bodies, and heatsink dimensions were reduced to avoid the prior I/O-shroud/VRM overlap. Raised mounting-hole rings were removed because the reference photograph already shows the holes and the raised rings intersected the substrate.

The shared `blender-asset-qa` script was run against all scene meshes with profile `render`, `eps=0.0002`, and `tol=0.001`. Result: `pass=true`, 0 errors, 0 z-fights and 0 floating/detached parts. The final 11 warnings comprise 9 intentional contact pairs, a PCB UV overlap warning, and a ground-plane warning for the centered display prop. The photo UV is used for surface display; overlapping UVs would require adjustment for baking. Full log is `qa-all.log`.

The shared QA visual review tool was run in material mode for top, three-quarter and bottom views, and wire mode for top and three-quarter views. The material sheet is `qa-final-material.png`; the wire sheet is `qa-final-wire.png`. The underside is intentionally a plain substrate with no reverse photograph. The game-facing-style render set (`z390f-top.png`, `z390f-angle.png`, `z390f-reverse.png`) was also opened and inspected. No further topology or overlap repair was made because the review confirms the photo/geometry role separation and the remaining contacts listed above are intentional.

Follow-up: the board's default cube UV layer was removed and `Board photo UV` is now the active render UV layer before export. The top render was regenerated and visually checked to show the full photographed board crop and align the modeled socket, DIMM, M.2 and PCIe pieces against the same crop. The obsolete `qa-check.json` from an earlier single-object selection was deleted; `qa-all.log` is the authoritative all-mesh report.

Final geometry alignment: the PCIe slot bars were rotated into the photograph's vertical direction and repositioned against the visible slot tracks. The speculative third PCIe bar was removed because it extended below the photographed board and was unsupported. Heatsink/I/O shroud blocks were removed from the overlay because the source image already clearly shows those parts and duplicate blocks obscured the photo. Those structures remain visible as photographic detail. The regenerated top view was inspected; all modeled overlays remain within the board silhouette. The complete-scene `qa-all.log` was rerun after export and reports `pass=true`, with the previously documented intentional contact/UV/ground warnings and no errors.
