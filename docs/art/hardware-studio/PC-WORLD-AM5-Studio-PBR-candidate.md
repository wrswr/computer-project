# AM5 Studio PBR export candidate

Independent candidate generated from PC-WORLD-AM5-Studio.blend. The original project and GLB remain unchanged. The candidate is not integrated into the game.

- GLB: PC-WORLD-AM5-Studio-PBR-candidate.glb, 14,930,764 bytes
- Editable scene: PC-WORLD-AM5-Studio-PBR-candidate.blend
- Builder: build_am5_pbr_candidate.py
- Matched close-ups: AM5-PBR-before-closeup.png and AM5-PBR-after-closeup.png
- Comparison renderer: render_am5_pbr_comparison.py
- GLB SHA-256: 2D0706D3058D567003B0CA7CADADD797371CD8B8C711ED21FFFA7D885A407405

The builder creates deterministic 512 × 512 periodic normal and roughness images for the solder mask, gunmetal oxide and molded graphite polymer materials. It assigns UVs to target meshes that lack them and connects the images to glTF-compatible PBR nodes. Geometry and labels are retained.

The maps describe generic micro-surface variation. They add no circuitry or product-specific detail. Tiling and UV seams may be visible. Other procedural material nodes remain outside this pass. The approximately 305 × 244 mm board is an original teaching concept and does not establish real product dimensions, wiring or compatibility.

The close-ups are Blender previews. Asset QA, GLB re-import, game tests, builds, browser checks and Docker were not run. Engine appearance and resource cost remain unverified.
