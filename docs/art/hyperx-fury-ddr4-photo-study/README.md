# HyperX Fury DDR4 photo-texture study

An isolated Blender/GLB visual prototype based on the exact photographed sample `HyperX Fury HX432C16FB4AK2/32`. This is not mapped to another DDR4 model, and it has not been connected to the game catalog.

## Deliverables

- `hyperx-fury-ddr4-photo-study.blend` — editable scene with a thin DIMM PCB body, key notch, two photo-textured heat-spreader faces, exposed edge thickness and separate gold contacts.
- `hyperx-fury-ddr4-photo-study.glb` — low-poly runtime candidate with both photos embedded.
- `prepare_textures.py` — deterministic crop, alpha trim, and downsample step.
- `build_asset.py` — Blender scene, render, GLB export and mesh statistics.
- `hyperx-front.png`, `hyperx-back.png`, and `hyperx-angle.png` — review renders.
- `source/` — 1280px Wikimedia Commons source previews.
- `textures/` — the processed PNGs used by the model.

## Attribution and license

Both photographs were created and uploaded by **PantheraLeo1359531**, and the Commons file pages state **Creative Commons Attribution 4.0 International (CC BY 4.0)**. The license permits sharing and adaptation with appropriate credit, a license link, and a clear note that changes were made.

1. [HyperX Fury DDR4-RAM front photograph](https://commons.wikimedia.org/wiki/File:HyperX_Fury_DDR4-RAM_20210611_Vorderseite.png) — author PantheraLeo1359531, CC BY 4.0.
2. [HyperX Fury DDR4-RAM back photograph](https://commons.wikimedia.org/wiki/File:HyperX_Fury_DDR4-RAM_20210611_R%C3%BCckseite.png) — author PantheraLeo1359531, CC BY 4.0.
3. [CC BY 4.0 license text](https://creativecommons.org/licenses/by/4.0/).

Suggested attribution for the asset: “Front and back RAM photographs by PantheraLeo1359531, via Wikimedia Commons, licensed CC BY 4.0. Cropped, background-trimmed, contact-band alpha-clipped and downsampled for this study. The GLB maps the modified photographs to separate low-poly face cards.” No endorsement by the photographer is implied.

## Texture processing

Commons 1280px previews were used instead of the 8,000px/9,000px original uploads. Their original backgrounds were already transparent. The scripts crop transparent margins, clip the lower gold-contact band to transparent, normalize each face to 1024 × 292 px, and save optimized RGBA PNGs. The source images and both processed textures are retained here. The text, HyperX/Fury marks and certification label remain visible because they are part of the attributed photograph.

## Model and limitations

The sample is represented by a nominal 133.35 × 42 × 1.2 mm body. The photograph provides the visible heat-spreader silhouette and artwork. The PCB edge, center key notch and gold-contact surfaces remain separate geometry. This demonstration is a photographic surface overlay, not a fully modeled replica of the spreader construction or PCB electronics. Contact geometry is approximate and is not a numbered electrical pinout. The precise dimensions of this photographed sample were not established by the Commons image metadata. Do not treat the scene dimensions as a vendor manufacturing drawing.

This is a single-model appearance prototype. It does not claim to depict Kingston DIMMs, other HyperX generations, or the whole `HX432C16FB4AK2/32` two-module retail kit. The Commons source shows a single module.

## Static QA record

Generated with Blender 5.2.6 LTS, CPU, two threads and Cycles 8 samples. Final model totals 6 mesh objects and 3,664 triangles. The scene reports 0 non-manifold edges and 0 degenerate faces. Overall geometry bounds are nominally 0.13335 × 0.0012 × 0.042 m. The GLB contains two embedded source-derived images. The thin image cards are enclosed with a minimal solidify thickness. Photo textures and contact surfaces are deliberately separate.

The visual check covered front, back and oblique renders. The actual photo texture remains somewhat soft at this downsampled resolution, and oblique views show it is a surface card. That is acceptable for this low-poly comparison prototype, not a claim of full physical realism.

No game build, test, browser check, Docker operation, catalog mapping or runtime integration was performed.
