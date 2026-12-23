# Ryzen 5 5600G AM4 PGA teaching asset

This is an original procedural teaching approximation created for PC WORLD. It is not an AMD CAD model, a scan, or an exact package/pinout representation. No third-party photographs or photo textures are embedded.

- Model: AMD Ryzen 5 5600G, AM4/PGA visual sample.
- Source and reproducible build: `docs/art/ryzen-5600g-am4-pga-study/build_scene.py`.
- Coordinate frame: source scene and model dimensions are in metres. In GLB the package lies in local XZ, the top/IHS faces local +Y, and the illustrative pin side faces local -Y. The visual model uses an approximate 40 mm square package envelope.
- Runtime placement: the V4.2 CPU part group rotates this asset +90 degrees around local X to map local +Y onto the motherboard +Z face, then applies the established 6.35 scene scale. The origin is at package centre. This placement is a visual coordinate fit, not physical AM4/AM5 compatibility.
- Approximation: 825 regular illustrative pins, not the AM4 1331-contact layout or its true keyed gaps. Thickness, pitch, lengths, substrate, lid size and marking are approximate. The model must not be used for real installation, repair, or electrical diagnosis.
- Fallback: the V4.2 resilient CPU loader returns to the standard CPU model if this GLB fails, and offers its existing manual retry. No compatibility or score behavior is changed.
- QA status: no Blender asset QA, GLB round-trip acceptance, game test, build, or browser validation has been run.
- GLB SHA-256: `6AC5DF2CC882DE1BFCB36D4A993C15943C2973C7864F06FA301F83DEE470F632`.

References: [AMD Ryzen 5 5600G](https://www.amd.com/en/products/apu/amd-ryzen-5-5600g), [AMD AM4 platform](https://www.amd.com/en/products/processors/chipsets/am4.html), [AM4 PGA pin-count background](https://www.techpowerup.com/221270/more-amd-socket-am4-technical-details-emerge). The 40 mm package-envelope reference is from a secondary reseller specification sheet, not AMD mechanical CAD. See the art-study README for full scope and limitations.
