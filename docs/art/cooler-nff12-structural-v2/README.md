# CPU cooler structural study v2

[Same-camera before/after](comparison.jpg) · [Editable Blender scene](cooler-nff12-structural-v2.blend) · [Source build script](build.py) · [GLB export script](export.py) · [Runtime GLB](../../../public/models/real-pc-cooler-nff12-structural-v2/cooler.glb)

## What changed

This pass addresses two structural omissions in the existing tower-cooler candidate. It rebuilds the fin stack to 50 sheets and adds 11 downstream guide vanes behind the existing seven-blade rotor. The vane angles vary slightly and include small edge notches as a visual study. Existing five heatpipes, fan, clips, cold plate, scene placement, outline and fin-stack height remain. The project export basis is unchanged (90° X rotation and scale 6.35), so mounting and part transforms are retained.

The reference is the Noctua NH-U12S chromax.black and its NF-F12 PWM fan. This is an original teaching approximation, not a model of the branded product. The guide-vane outline, exact angular spacing, fan frame, material details and cooler hardware are not measured CAD. The comparison makes the stators and denser fin stack visible, but the overall model remains stylized and should not be described as photoreal.

## Reference

- [NH-U12S chromax.black specifications](https://www.noctua.at/en/products/nh-u12s-chromax-black/specifications) list a 120 mm NF-F12 fan, five 6 mm heatpipes, and 50 aluminium fins.
- [NF-F12 PWM specifications](https://www.noctua.at/en/products/nf-f12-pwm) identify the seven-blade impeller and eleven stator guide vanes.
- [NF-F12 PWM features](https://www.noctua.at/en/products/nf-f12-pwm/features) describe the focused-flow frame, eleven stators and vortex-control notches. Dimensions and exact shapes in this teaching mesh are approximate.

## Asset record

| Item | Result |
| --- | ---: |
| Blender | 5.2.6, background/CPU render, two threads |
| GLB size | 1,007,332 bytes |
| GLB meshes / nodes | 12 / 12 |
| GLB triangles | 15,276 |
| Export bounds | 0.50133 × 0.79756 × 1.01064 project units, unchanged from the prior PBR candidate |
| SHA-256 | `771df558858f53e5011bdc9e2f3204f00c9f5cbfff796174f94295c5a45b6707` |
| Runtime copy | `public/models/real-pc-cooler-nff12-structural-v2/cooler.glb` (same SHA-256) |

The existing cooler candidate toggle remains default-off. Its URL now points to this independent GLB. If loading the variant fails, the model loader retains the standard cooler and the scene reports that fallback with a retry action. The previous PBR GLB is not overwritten.

## QA and boundaries

An earlier targeted Blender game-profile QA on `Eleven focused-flow stator vanes` and the existing `Tower fan inner shroud.001` passed with no reported errors, floating geometry, inverted faces, non-manifold edges or z-fighting for that pair. It reported UV overlap on the untextured stators and 49 hidden back-to-back faces at the nearby shroud interface. Existing frame-corner z-fighting elsewhere in the cooler assembly was observed in an earlier broader targeted check and is not claimed fixed by this change. The lowest component point is below ground because this is a cooler part asset, not a scene-grounded prop.

The GLB was inspected for file integrity and its mesh/node/triangle counts. No game build, browser run, full-assembly validation, hardware GPU measurement or in-game fit/picking test was run. The selection toggle, mounting fit, lighting and fallback behavior still require the project's paused runtime QA before release.

The workshop also offers PBR V1 as an independent comparison option. Structural V2 remains opt-in; either variant falls back to the standard cooler if loading fails.
