# Radeon RX 6800 XT geometry candidate

Experimental Blender geometry candidate based on the existing photo-reference sample. Original files remain unchanged. This candidate is not integrated into the game and has not been approved for visual use.

## Files
- `rx6800xt-geometry-candidate.blend` editable Blender scene
- `rx6800xt-geometry-candidate.glb` exported standalone candidate
- `build_scene.py` reproducible scene-generation script
- `render-front.png`, `render-back.png`, `render-three_quarter.png` candidate views
- `texture-front.jpg`, `texture-back.jpg` cropped licensed photo textures

## Changes
The candidate adds bracket folds and fastener proxies. The front hub bars and unaligned rear rails were removed after visual review. The remaining fan perimeter relief can still appear misaligned with the photograph, and background remains near the texture edges. The rectangular crops do not isolate the card silhouette. The visual improvement over the original is unconfirmed. Geometry remains approximate and does not establish exact construction.

The original `docs/art/radeon-rx6800xt-photo-study` remains the fallback and source baseline. The geometry placement is approximate. It does not claim precise fan blade profiles, screw locations, bracket port standards, fin stack, PCB, or internal electrical layout. Approximate teaching envelope remains 267 × 120 × 50 mm. Not for fitment, compatibility, diagnosis, scoring, or repair instructions.

## Attribution and license
Photographs by Vitaly Zdanevich, Wikimedia Commons. Front photo: https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-front.jpg . Back photo: https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-back.jpg . Both are CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/ . The crops and geometry candidate are adaptations distributed under CC BY-SA 4.0. Preserve attribution, source links, license link, change notice, and share-alike terms on redistribution.

## Generation and verification boundary
Generated with local Blender 5.2.6 LTS using `build_scene.py`. Candidate file hashes are listed below. In accordance with the paused QA instruction, no asset QA, GLB re-import, game test, build, browser check, or Docker action was run. Visual renders are previews, not a pass result.

| File | SHA-256 |
|---|---|
| build_scene.py | 70B051223583F4C1D6EF217E67CAA70F6E200ECFF6E9A1A7FAF7DDA262522702 |
| crop_photos.py | 9CEB13CD33AB4A6EE7B91CA2FB8EA8239A0F0A160591DCBB8AE752C80B6F2EEC |
| render-back.png | C5B05F8BD09C069AF0DBA129AC62D9AC67E468C7417D427CB50EDA35661887A9 |
| render-front.png | 77187EDD851080B716EBEEB94A433988BFA20D1D69F86DF8EA8FBD00C0EA94D2 |
| render-three_quarter.png | 74A6192605266401E68A61D54F47AFECD9AF3C71143B5ECE0572671B6E741A31 |
| rx6800xt-geometry-candidate.blend | 3B23C4D33047CC3B9E48EDD1B999ED8213E801A4FFCCC609238BA8C1A96BEE3E |
| rx6800xt-geometry-candidate.glb | B4EACFF63D0E0D8A7E38F65B4E324E4131B116CB1AC2929511599548EF841784 |
| texture-front.jpg | 91DCF9D6C5A707DBBE4FBE5963E006343635DF5D804F13BC6DD0FA3FEB6C250B |
| texture-back.jpg | 42162CD6D131824C59BBEF6D6F751E7B1518AC3B4660F609E941272ED658A9C6 |
