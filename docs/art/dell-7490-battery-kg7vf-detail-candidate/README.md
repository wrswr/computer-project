# KG7VF candidate comparison

## Outputs
- `comparison-same-view.png` presents original and candidate angle renders side by side at identical 900×650 render scale and lighting. A same-coordinate crop pair below highlights the shell seam and connector-side area.
- `battery-kg7vf-detail.blend` editable candidate project.
- `battery-kg7vf-detail.glb` independent candidate export.
- `build.py` reproducible Blender build/render/export script.
- `angle-candidate.png`, `top-candidate.png`, `cutaway-candidate.png` candidate renders.

## Visible changes
The candidate adds a stepped two-shell perimeter seam, shallow folded returns, layered mounting-ear shoulders/lips, and a cable strain-relief/collar. These are illustrative geometry only. The comparison uses the existing source render and one unchanged camera/light setup. The improvement is deliberately restrained because the references do not support more precise detail.

## Dimensions and source boundary
Teaching envelope follows the original candidate at approximately 238 × 95.9 mm in plan. Exact thickness, ear geometry, connector dimensions and harness routing are unverified. Dell KG7VF product listing supports 60 Wh/four-cell classification and listed compatible models: https://www.dell.com/en-gb/shop/-/apd/-/kg7vf/KG7VF . Dell Latitude 7490 owner manual, p.15, documents disconnecting the battery cable and removing two M2.0 × 5.0 screws before lifting the four-cell battery: https://dl.dell.com/topicspdf/latitude-14-7490-laptop_Owners-Manual2_en-us.pdf . The scene does not infer cell wiring, connector pinout, exact label, or internal pack construction. Do not use for replacement purchasing, electrical connection, diagnosis, or compatibility claims.

The original asset at `docs/art/dell-7490-battery` remains unchanged. This is a visual candidate only and has not been integrated. No game tests, asset QA, builds, browser checks, or Docker actions were run.

## Comparison crop map
The lower-left close-up shows the original connector and enclosure edge. The lower-right close-up shows the same area in the candidate. Both crops use the same pixel rectangle and 2× enlargement from the matching angle renders. Run `make_comparison.py` with Pillow and the Windows Microsoft YaHei font installed to regenerate the comparison.
