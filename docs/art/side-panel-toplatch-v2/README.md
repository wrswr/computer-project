# Tempered-glass side panel top-latch study v2

[Same-camera comparison](comparison.jpg) · [Editable Blender scene](side-panel-toplatch-v2.blend) · [Build script](build.py) · [GLB export script](export.py) · [Runtime GLB](../../../public/models/real-pc-side-panel-toplatch-v2/sidePanel.glb)

## Change

The existing glass-side PBR candidate uses four exposed corner thumbscrews. This independent candidate removes that screw arrangement and adds a generic top release catch, two upper retention fingers and two lower locating tabs. It retains the existing smoked glass, polished cut edges and frit border. The press-on details use the same teaching panel coordinates and local transform. The exported dimensions match the previous candidate.

The reference is the Fractal Design Meshify 2 Compact Dark TG product page. Fractal describes its tempered-glass side panel as flush and top-latching. The candidate illustrates that documented principle with original generic geometry. The manufacturer does not publish the exact latch CAD in the cited page, so the catch and locating details are approximations. This is not a dimensionally exact Meshify 2 Compact reproduction, and it does not simulate glass strength, fastener tolerances or latch actuation.

## Official reference

- [Meshify 2 Compact Dark TG](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black-dark-tg/) describes a seamlessly integrated flush tempered-glass panel with top latching. The project model keeps its existing teaching-case envelope rather than adopting the manufacturer's chassis dimensions.

## Asset and integration record

| Item | Result |
| --- | ---: |
| Blender | 5.2.6, CPU, two threads |
| GLB size | 316,168 bytes |
| GLB meshes / nodes | 4 / 4 |
| GLB triangles | 1,332 |
| Previous PBR GLB | 471,644 bytes, 3,916 triangles |
| Export bounds | 2.6416 × 2.9591 × 0.040005 project units, unchanged |
| SHA-256 | `d73664126f5d1c5acf86052398da226474eb8b2b68754231365f308c8147f4af` |
| Runtime copy | `public/models/real-pc-side-panel-toplatch-v2/sidePanel.glb` (same SHA-256) |

The current side-panel candidate toggle remains default-off. Its URL now points to this independent GLB. On load failure, the existing variant resource path retains the standard side panel and shows a retryable fallback notice. The old PBR asset is untouched.

## QA and boundaries

Targeted Blender game-profile QA passed for the pane, edge treatment and new retaining parts with `--eps 0.0002`. It reported no z-fighting, floating parts, inverted islands, non-manifold edges, degenerate faces or inconsistent normals in the selected parts. Existing UV stacks on glass, metal details and the polished edge are intentional for the shared finish maps and are unsuitable for unique texture baking. Back-to-back faces along the pane/edge cap are intentional contact geometry. This is an asset-level check, not in-game validation.

No game build, browser run or full chassis assembly check was performed. Latch fit against the chassis, single-part pick bounds, transparency ordering and assembly/release behavior still require runtime QA while testing is paused.

The workshop also offers PBR V1 as a separate comparison alongside the standard panel and latch V2.
