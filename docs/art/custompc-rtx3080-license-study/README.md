# CustomPc RTX 3080 third-party model study

## Provenance and license evidence
The candidate file is downloaded from the public repository path Jacob-Baker-Git/CustomPc/public/models/gpu.glb on the main branch. Its adjacent public/models/README.md identifies the asset as “GeForce RTX 3080 Graphics Card” by _surovic_, links the original Sketchfab listing, and says the repository's listed models are used under CC Attribution 4.0. That repository also states that model credits are tested for author, title and Sketchfab source. The source listing is https://sketchfab.com/3d-models/geforce-rtx-3080-graphics-card-8b947ee1bf7a4e3d8ffa1c24893ac160 . The exact author/model identity is corroborated by the original Sketchfab search result. The creator-level license statement was not independently opened in the Sketchfab UI during this task, so treat repository provenance as documented evidence rather than a new direct license-page audit.

## Files and preview
- source-gpu.glb exact downloaded repository asset, 1,412,620 bytes, SHA-256 `027B9135933E71839572007C5CD5208A137DA598AB8D122F64BACAAF3682522B`
- preview.blend local Blender scene used for the offline preview
- preview.png Blender product preview
- `render_preview.py` is a preview-only script; no third-party scripts were run
- preview-adjusted.blend, preview-adjusted.png, and render_preview_adjusted.py record the later offline camera/framing adjustment. The adjusted camera is placed at imported-scene +X and rolled for a landscape product view. This does not modify the source GLB.

The original preview is a first-look only. The adjusted preview changes the camera and frame without changing model orientation. The imported geometry still has an upright presentation and the study notes uneven lighting/crop; this is insufficient for approving fit or final appearance. The GLB does show detailed RTX 3080 shroud geometry and a fan/heatsink treatment. Do not label this as ASUS RX 6600 XT or another SKU.

## Decision
The GLB is copied unchanged into `public/models/geforce-rtx3080-photo-study/gpu.glb` and appears only as an explicitly selected, unaccepted atlas reference. The full initial pose is derived as `qAtlas * inverse(qPreviewGLTF)`: the adjusted preview camera is at imported-scene +X and has a local Z roll of -90°; its orientation is converted from Blender's Z-up basis to glTF/Three's Y-up basis before comparison with the atlas camera. The stored Three quaternion avoids Euler-order ambiguity and turns the +X-facing surface toward the atlas default view while transferring the preview roll. This changes only the reference model's outer pose, not the GLB. The asset remains excluded from playable hardware, assembly, compatibility and scoring. The repository's README mapping is the basis for linking this exact repository binary to the named Sketchfab work; no direct binary comparison to a creator-hosted download was made. The preview and in-engine orientation/appearance remain unverified.

No game tests, asset QA, builds, browser checks, or Docker actions were run.
