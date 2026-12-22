# Kingston NV3 SNV3S/1000G M.2 2280 observation model

Independent visual teaching asset for the existing `storage-kingston-nv3-1tb` catalog item. The atlas model mapping points to `public/models/kingston-nv3-1tb-preview/storage.glb`. No storage compatibility, capacity, scoring, save or simulation data is changed.

## Deliverables

- `nv3-1tb.blend` — editable scene with named PCB, contacts, controller, NAND-package and generic surface components.
- `nv3-1tb.glb` — runtime model copied byte-for-byte to the public atlas path.
- `build.py` — reproducible modeling/export and basic static mesh QA.
- `nv3-angle-before.png` and `nv3-angle.png` — same-camera render before/after the latest finite geometry/material correction. The former retains the prior flat blue top plate, raised contact blocks and light PCB; the latter shows a compact ID label, separated package layers, matte dark PCB and thin contact pads.
- `nv3-top.png` — top view.

## Supported facts and modeled approximations

Kingston identifies `SNV3S/1000G` as a 1TB M.2 2280 PCIe 4.0 NVMe product. The manufacturer's datasheet gives 22 × 80 × 2.3 mm dimensions and lists the 1TB variant's sequential read/write figures as up to 6,000/4,000 MB/s. It describes the series as single-sided. The model uses those overall size and form-factor facts. Its M-key edge, contact islands and 2280 retention clearance are illustrative standards-based geometry.

The product images and datasheet do not guarantee a fixed controller/NAND package count, exact PCB routing, component placement, NAND technology, label artwork or board revision. Accordingly, the controller, two NAND package forms, small SMDs, compact generic ID label and muted copper-like traces are representative teaching geometry only. The label is a thin, small surface layer on open board area and does not cover the package forms. It is not a reproduction of Kingston label artwork. Traces are deliberately illustrative, not a PCB netlist.

The card-edge region now has an actual through-board M-key slot, with material and contact pads absent on both faces. Its current teaching geometry uses a 3.5 mm span, approximately 1.2 mm entry depth, and an axis 6.125 mm off the 22 mm card centerline. This is an interpretation of the dimensional detail in the cited card-edge drawing. A secondary M.2 reference describes the 1.20 mm dimension as notch width and leaves depth unspecified, so the exact width/depth convention and rounded corners must be treated as approximate pending a primary PCI-SIG drawing review. The Kingston documents don't specify a Kingston-revision-specific notch drawing. Front/back contact islands are divided around the slot, with 34 and 33 illustrative pads respectively; they are not a numbered pinout.

Sources:

- [Kingston NV3 product page (1TB selection)](https://www.kingston.com/en/ssd/nv3-nvme-pcie-ssd?capacity=1tb) — model number, product images, M.2 2280 form factor and series description.
- [Kingston NV3 datasheet](https://www.kingston.com/datasheets/SNV3S_en.pdf) — SKU family, M.2 2280 dimensions, single-sided description and capacity-specific speed specifications.
- [Kingston SNV3S/1000G part page](https://www.kingston.com/en/memory/search?partid=SNV3S%2F1000G) — exact 1TB product identifier.
- [Viking Technology M.2 2280 card-edge mechanical drawing](https://www.vikingtechnology.com/wp-content/uploads/2021/03/M2_80mm_PhisonS11_Industrial.pdf#page=25) — M-key and edge-contact layout drawing, including a 3.5 mm key feature and contact geometry. Used as a form-factor reference only, not as a claimed Kingston-specific drawing.
- [M.2 key layout reference](https://www.aestechno.com/en/resources/pinouts/m2-keys-b-m-e/) — secondary summary of notch offset and width. Its dimension wording differs from the implementation interpretation above, so the model does not claim manufacturing accuracy.

## Static QA record

Created with Blender 5.2.6 LTS in background CPU mode, two threads, Cycles 16 samples. The corrected GLB is 610,972 bytes, 105 mesh objects and 11,408 triangles. The script's static mesh audit reports 0 non-manifold edges and 0 degenerate faces. It retains 1 m = 1 Blender unit, nominal 80 × 22 mm board, long axis along local X, front component face +Z, and glTF Y-up export. The named package/contact geometry remains an educational approximation, not a manufacturing drawing.

SHA-256 for the source GLB and public copy is `1019ad4743c7ae3de34d1dca698ed17f485d1d3b599fab32132d2f78becaf0d4`.

No game build, browser run or in-app interaction test was run. The catalog mapping is static only. When model loading fails, the existing atlas displays its generic storage illustration fallback and retry control.
