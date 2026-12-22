# Gigabyte RTX 3090 Eagle OC 24G photo-textured study

Blender teaching sample. The hardware atlas exposes it as an independent GPU observation reference. It does not enter the playable hardware catalog or assembly scoring. In-game loading and visual review remain pending.

## Deliverables

- `gigabyte-rtx3090-eagle-photo-study.blend` — editable Blender 5.2.6 scene.
- `gigabyte-rtx3090-eagle-photo-study.glb` — GLB 2.0 with both processed photos embedded.
- `rtx3090-eagle-front.png`, `rtx3090-eagle-back.png`, `rtx3090-eagle-angle.png` — same scene rendered from front, rear and oblique views.
- `prepare_textures.py` — reproducible crop, mask and tone adjustment.
- `build_asset.py` — geometry, materials, renders, Blender project and GLB export.
- `verify_glb.py` — offline GLB header, embedded image and SHA-256 check.
- `source/` — downloaded Wikimedia Commons 1280px reference copies.
- `textures/` — reduced derivatives used by the Blender project.

The separate atlas copy is `E:\computerstudy\public\models\gigabyte-rtx3090-eagle-photo-study\gpu.glb` and has the same SHA-256 as the standalone GLB above. Its only UI entry is the explicitly named reference sample in `src/components/atlas-model-catalog.ts` and `src/components/AtlasModelViewer.tsx`. It does not map to any other GPU SKU or change assembly behavior.

## Photo attribution and changes

Both photographs are by **PantheraLeo1359531** and the Commons pages describe the same Gigabyte GeForce RTX 3090 Eagle OC 24G, 24,576 MiB GDDR6X card.

1. [Front/shroud photograph on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gigabyte_GeForce_RTX_3090_Eagle_OC_24G,_24576_MiB_GDDR6X_liegend_Front_20201114_TRANSPARENT.png)
2. [Backplate photograph on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gigabyte_GeForce_RTX_3090_Eagle_OC_24G,_24576_MiB_GDDR6X_Backplate_20201114_HDR.jpg)
3. [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/)

Edits made to the photographs: downloaded 1280px Commons derivatives; the front image was resized to 1280×537, alpha-masked around three fan disks, and brightness adjusted to 0.82 so independently modeled fans can sit over the photo. The back image was polygon-cropped to isolate the photographed card, resized to 1280×522, rotated 180 degrees to register the card end, and brightness adjusted to 0.65. Both processed images are packed into the GLB. Attribution is stored in Blender material/object custom properties and in this file. This does not imply endorsement by the photographer or Gigabyte.

## Scale and structure

The model uses metres, centered at the card body origin. X is card length, Y is card width across the shroud face, and Z is thickness. The front face is +Z, the rear/backplate is −Z, the bracket end is −X, the PCIe edge is −Y, and the two power-connector housings are on +Y. Overall envelope is 0.320 × 0.128 × 0.056 m, matching Gigabyte's published L×W×H dimensions for the [GV-N3090EAGLE-OC-24GD](https://www.gigabyte.com/Graphics-Card/GV-N3090EAGLE-OC-24GD/sp).

The card volume, thickness edges, three fan rings, 33 swept blade solids, hubs, two auxiliary 8-pin housings, 30 PCIe edge contacts, bracket silhouette and five dark display-output cavities are separate geometry. The front shroud and rear backplate appearance use photo surfaces. The render/export reports 109 mesh objects and 10,852 triangles. The GLB is 2,302,088 bytes and has SHA-256 `b59da4cd97ce8881c388eb4af4e91761cd90ed38fdcd6a47a91dab8753e57e1f`. The GLB 2.0 header check passed and it contains two embedded PNG images.

## Limits and QA notes

- This is a photo-textured teaching sample with simplified geometry, not a CAD reconstruction or photogrammetry scan. Fan blade profile, shroud depth, PCB layout, connector interiors, bracket slots and fastener locations are approximations. No internal GPU, VRAM or electrical pinout is modeled.
- The rear source is a perspective tabletop photograph, so its polygon crop and UV projection cannot reproduce exact orthographic shape. The photo layout and source-specific marks should not be used as a manufacturing reference.
- A BMesh threshold report from the build script counted 8 non-manifold edges and 302 faces below the 1e-12 m² area threshold. The open image planes and deliberately tiny port/contact details contribute to those findings. No watertight-mesh claim is made and no automatic repair was applied.
- Blender 5.2.6 background Cycles used two threads, 16 samples, denoising, and 800×448 output. This was an offline asset build only. No game/browser/build/Docker validation or GPU performance measurement was run.

## Rebuild

From `E:\computerstudy` on this workstation:

```cmd
python docs\art\gigabyte-rtx3090-eagle-photo-study\prepare_textures.py
set SSLKEYLOGFILE=&&set OMP_NUM_THREADS=2&&E:\Apps\Blender-PCWORLD\blender-5.2.6-windows-x64\blender.exe --background --threads 2 --python docs\art\gigabyte-rtx3090-eagle-photo-study\build_asset.py
python docs\art\gigabyte-rtx3090-eagle-photo-study\verify_glb.py
```
