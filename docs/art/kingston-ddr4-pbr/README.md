# Kingston DDR4 PBR 独立候选

基于 `kingston-kf432c16bb1k2/dimm.blend`，保持单条外形与坐标。已作为图鉴可选精细材质接入，保留标准材质回退。

- `kingston-ddr4-pbr.blend` 为可编辑工程，`build.py` 生成贴图、工程和 GLB。
- `memory-pbr.glb` 为精细材质资源，运行时副本位于 `public/models/kingston-kf432c16bb1k2-preview/`。
- `before.png` 来自原模型同机位实渲，`after.png` 使用相同相机和灯光。
- GLB 为 2,568,456 字节、4,069 三角面、41 网格、6 材质、8 内嵌图像。
- SHA-256 `d60a676544e8a953051f80703ab5f04cb74e3887574f73a321cf337cb01f572e`

## 材质与限制

铝片、石墨装饰、PCB、金手指分别使用粗糙度和切线法线贴图。GLB 材质中已导出相应纹理引用。贴图由程序生成，细微拉丝和粗糙度属于艺术近似。PCB 内部走线及真实金层表面未测量。比原版约 185 KB 明显增大，主要来自内嵌贴图；多实例使用时应复用资源。未测游戏内效果或性能。

规格依据 [Kingston 官方尺寸图](https://www.kingston.com/dataSheets/KF432C16BB1K2_32.pdf)。单条 133.35 × 34 × 7.2 mm，套装为两条 16 GB。Blender 5.2.6 后台两线程生成。
