# ATX front intake mesh study v2

[Same-camera before/after](comparison.jpg) · [Editable Blender scene](case-intake-mesh-v2.blend) · [Build script](build.py) · [GLB export script](export.py) · [Runtime GLB](../../../public/models/real-pc-case-intake-mesh-v2/case.glb)

## Change

The current case PBR candidate has a square punched front sheet. This candidate replaces only that sheet with a welded, staggered hex-perforated sheet and retains the existing sheet thickness, X/Y/Z bounds, fasteners, rails, intake supports, tray, cable holes, material and scene transforms. The existing three cameras and scene lighting were used for the comparison. The change is intended to make the airflow face read as a perforated intake panel at game distance.

The reference is the Fractal Design Meshify 2 Compact product family. Its official page describes a hinged mesh panel with a removable nylon front filter. This study uses that as a structural reference. The hex pattern is an original generic teaching approximation. It does not reproduce the branded product's exact pattern, hinge, filter, dimensions or manufacturing details. No real model or product photo was included in the game asset.

## Reference

- [Fractal Design Meshify 2 Compact](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black/) describes the hinged mesh panel, detachable front filter, front-fan support and product dimensions.
- The game mesh keeps the project's teaching-case envelope. It is not scaled to the reference product's 424 × 210 × 475 mm chassis dimensions.

## Integration and budget

| Item | Result |
| --- | ---: |
| Blender | 5.2.6, CPU, two threads |
| GLB size | 3,075,656 bytes |
| GLB meshes / nodes | 8 / 8 |
| GLB triangles | 57,160 |
| Previous PBR case triangles | 29,656 |
| SHA-256 | `424fa537809d9ec2affebbcd24cf27f66badd9c82598af67aabd92d070aba62e` |
| Runtime copy | `public/models/real-pc-case-intake-mesh-v2/case.glb` (same SHA-256) |

The case candidate's existing default-off selection and single-part fallback are preserved. The selected case path now targets this independent GLB. Loading failure keeps the standard case and displays a retryable fallback notice. The prior case PBR resource remains intact.

## Asset QA and limitations

Blender game-profile QA on the replacement sheet passed with `--eps 0.0002`, which is below its 0.0007 project-unit sheet thickness. No z-fighting, floating parts, non-manifold edges, inconsistent normals, duplicate vertices or degenerate faces were reported. QA reported 572 boundary edges at the outer perimeter where the thin intake sheet meets the surrounding case frame. UV coordinates for front/back faces intentionally stack for the existing roughness/finish maps, so this mesh is unsuitable for unique texture baking. It is not resting on the world ground plane because the candidate is a case component.

No game build, browser, gameplay or assembled-case collision/picking test was run. Door hinge motion, removable filter operation, fan clearance, dust behavior, airflow and real hardware fit remain unverified. The added perforation geometry raises the case GLB from 29,656 to 57,160 triangles and from 2,615,032 to 3,075,656 bytes.

The workshop offers PBR V1 and intake V2 as separate choices alongside the standard case. Both variants fall back to the standard on load failure.
