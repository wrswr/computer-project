# Noctua NH-D14 photo-texture study

## Deliverables
- `nh-d14-photo-study.blend` — editable Blender scene, product meshes and render rig.
- `noctua-nh-d14-photo-sample.glb` — standalone, rotatable teaching sample. Not connected to game code.
- `build_nhd14.py` and `make_photo_crop.py` — local reproducible scene/export and photo-crop scripts.
- `nhd14-front.png`, `nhd14-three-quarter.png`, `nhd14-rear.png` — offline Blender renders.
- `nhd14-02.jpg` — the original photo used for the photo crop. `nhd14-02-fan-photo-crop.png` is the embedded derivative.

## Reference and geometry
The sample represents the Noctua NH-D14. The manufacturer lists 160 mm height, 140 mm width and 130 mm depth without fans, with 120 mm and 140 mm fans in the dual-fan configuration. The model targets 140 × 130 × 160 mm for the bare dual-tower body and approximately 140 × 158 × 160 mm with the front fan body. It includes two fin stacks, 34 modeled plate levels per stack, six stylized heatpipe loops, one 120 mm front fan and one 140 mm middle fan, fan clips, a contact-base approximation and cable/connector approximations. These are scene design targets, not a completed metrology check.

Manufacturer specification: [Noctua NH-D14 specifications](https://www.noctua.at/en/products/nh-d14/specifications). Manufacturer overview: [Noctua NH-D14](https://www.noctua.at/en/products/nh-d14).

## Photo attribution and license
The fan-face photo pixels come from `NoctuaNH-D14_02_(5974681839).jpg`, photographed by Trisha (`tc_manasan`) and hosted by Wikimedia Commons. The file page reports the source as Flickr and a reviewed Creative Commons Attribution 2.0 Generic license.

- [Photo file page and license](https://commons.wikimedia.org/wiki/File:NoctuaNH-D14_02_(5974681839).jpg)
- [Additional NH-D14 angle, 03](https://commons.wikimedia.org/wiki/File:NoctuaNH-D14_03_(5975235578).jpg)
- [Additional NH-D14 angle, 04](https://commons.wikimedia.org/wiki/File:NoctuaNH-D14_04_(5975229202).jpg)
- [CC BY 2.0 license text](https://creativecommons.org/licenses/by/2.0/)

Attribution: “Noctua NH-D14 photo by Trisha (`tc_manasan`), via Wikimedia Commons, CC BY 2.0.” The embedded derivative is cropped around the front fan, resized to 512×512 and given a circular alpha mask. The photo remains a planar projection on the front fan face. It is not claimed as a full 360-degree photographic texture or as original CAD.

Photo 03 (original page lists 2848 × 4288 pixels) was inspected from a 960-pixel Commons thumbnail for the oblique/top structure. A local full-resolution transfer was stopped after stalling at roughly 30%, so that incomplete file was discarded. Photo 04 was checked as an additional source-page reference but was not embedded.

## Known approximation and visual limits
This is a teaching sample rather than a dimensionally complete manufacturer CAD model. Fin count and pitch, mounting hardware, heatpipe centerlines, base internals and exact fan blade curvature are approximate. The photo-backed fan face is visibly planar from oblique angles. Rear and side views rely on modeled geometry. The NH-D14 is an older sample and is not presented as a currently sold product or as compatible with a specific motherboard without a separate fit check.

## QA status
The user later paused all testing and asset QA. Therefore full-mesh blender-asset-qa, GLB reimport validation and any game/browser/build checks remain pending. `qa-incomplete-selection.log` is preserved with an explicit invalid-result header. That run selected only the render plinth and did not validate the cooler meshes. It is not evidence of an asset QA pass.

The three Blender render views were visually reviewed for gross presentation. This visual look is not a substitute for the pending mesh QA. The GLB was exported from Blender 5.2.6 before QA was paused.


## File integrity
- GLB `noctua-nh-d14-photo-sample.glb` — 1,416,416 bytes; SHA-256 `A7C6EFD1B70278ED6D3A21D26547A6B92AEB782CBBED383E306E8F56864F6E2F`.
- Blender source `nh-d14-photo-study.blend` — 463,588 bytes; SHA-256 `453A6E6D8304D1284948D39775537DBDBB94C71FF3F55D0B4BACF76525DDBAE0`.
- Full-resolution photo 02 `nhd14-02.jpg` — 6,788,026 bytes; SHA-256 `5197CB190D349E50BD3B6EAB92147C73997D6E2E59D257CA38C5A2B86BE70B4B`.
