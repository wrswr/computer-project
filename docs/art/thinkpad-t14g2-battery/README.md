# ThinkPad T14 Gen 2 internal battery observation candidate

Independent Lenovo battery reference for the hardware atlas. The existing Dell Latitude 7490 KG7VF reference remains available. This asset is separate from repair/game rules, score, save data and compatibility.

## Deliverables

- `t14g2-battery.blend` — editable Blender scene with named enclosure, shell seam, mounting ears/fastener seats, harness, plug and illustrative label.
- `t14g2-battery.glb` — runtime observation model.
- `build.py` — reproducible modeling, export and asset-QA script.
- `t14g2-battery-angle-before.png`, `t14g2-battery-angle.png` — same camera before and after the one-pass visibility correction.
- `t14g2-battery-top.png` — top view showing the label and mounting tabs.
- Runtime copy: `public/models/thinkpad-t14g2-battery-preview/battery.glb`.

## Manufacturer evidence and boundaries

- [Lenovo PSREF ThinkPad T14 Gen 2 (Intel)](https://psref.lenovo.com/syspool/Sys/PDF/ThinkPad/ThinkPad_T14_Gen_2_Intel/ThinkPad_T14_Gen_2_Intel_Spec.pdf) identifies an integrated 50 Wh Li-Polymer battery.
- [Lenovo T14 Gen 2 / P14s Gen 2 Hardware Maintenance Manual](https://download.lenovo.com/pccbbs/mobiles_pdf/t14_gen2_p14s_gen2_hmm_en.pdf) shows the built-in battery assembly, connector and removal procedure. It identifies the built-in battery connection as internal and shows separation of the battery cable connector.
- [Lenovo Support battery information for T14 Gen 2](https://pcsupport.lenovo.com/ca/en/products/laptops-and-netbooks/thinkpad-t-series-laptops/thinkpad-t14-gen-2-type-20w0-20w1/solutions/ht512607) lists several service battery part numbers/configurations, including 50 Wh variants. This variation is why the observation item is named by laptop generation and capacity rather than claiming a single FRU.

The shell envelope is an illustrative approximately 224 × 86 × 10 mm. Lenovo's public material reviewed here confirms capacity, battery type, connector/removal context and example service part variants, but does not provide an OEM battery mechanical drawing with the exact outer dimensions used by this mesh. Mount points, plug dimensions, cable route and label content are teaching approximations. The four mounting ears were moved beyond the shell perimeter for legibility, as the maintenance manual illustrates battery fasteners, but their exact coordinates remain unverified. The three raised underside zones do not claim a verified pouch-cell layout. Connector contacts are visual only and do not specify pinout or voltage. Do not use this model to select a replacement pack or perform electrical repair.

## Static QA record

Built with Blender 5.2.6 LTS, background CPU, two threads, Cycles 12 samples. After the material/light and mounting-ear legibility pass, GLB size is 615,024 bytes, 58 mesh objects, 10,392 triangles. Static mesh audit: 0 non-manifold edges and 0 degenerate faces. Source and public GLB SHA-256: `b09252a09f753561ee9f5addeeb91fdde715b23a82554da8ae4fa545dc59a97f`.

No game build, browser, physical-fit, runtime performance or hardware validation was run. The atlas UI has a distinct selectable reference entry. Existing Dell remains the initial/default battery reference. If the Lenovo model request fails, the current atlas error state states that the viewer has fallen back to generic illustration and offers retry; Dell can also be selected from the same reference menu.
