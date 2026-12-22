# B650M 独立 PBR 候选

基于 `msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend`，保留原几何、坐标和语义节点名称。图鉴的结构分组在精细画质下优先使用此版。ATX 工坊仅在精细画质下默认使用 PBR，均衡与性能画质默认标准模型，玩家仍可手动切换。候选加载失败后回退标准模型并提供重试，保留拆装状态。

- `b650m-pbr.blend` 可编辑工程
- 脚本导出 `b650m-pbr-semantic.glb`，游戏副本位于 `public/models/msi-pro-b650m-a-wifi-preview/motherboard-semantic-pbr.glb`。原始贴图已打包进 Blender 工程和 GLB。
- `build.py` 生成脚本，复用原语义导出脚本
- `before.png`、`after.png` 为同机位同灯光 Blender 对比

## 预算

6,409,092 字节，90,408 三角面，25 网格、16 材质、74 primitive、10 张内嵌图像。原语义版约 4.71 MB。SHA-256 为 `f45a4d270b0cfe65f501d6b398bcac9d8861be03ace7bfb475e2124460e049f9`。

## 材质与边界

阻焊、覆膜铜线、钢件、阳极氧化铝及散热片边缘采用低幅度粗糙度和切线法线贴图。图像由程序生成，未使用厂商照片。表面变化主要在近景与掠射光下可见，远景改善有限。真实阻焊厚度、铜面纹理与金属加工参数未经测量。

规格与布局来源见 [原模型说明](../msi-pro-b650m-a-wifi/README.md)。Blender 5.2.6 后台两线程生成。ATX 工坊游戏内绘制、拾取与性能尚未验收，按精细画质默认展示需后续实机复核。
