# PC WORLD AM5 Studio 图鉴资产边界

硬件图鉴主板列表新增 `reference-pc-world-am5-studio`，玩家主动选择后按需加载 [基础模型](../public/models/pc-world-am5-studio/motherboard.glb)。默认型号选择不变，原有 MSI/ASUS 厂商参考和静态摄影视图均保留。该原创概念板可手动切换到 PBR 候选 [motherboard-pbr.glb](../public/models/pc-world-am5-studio/motherboard-pbr.glb)。基础 GLB 是默认展示，PBR 文件只在玩家选择候选后加载，加载失败会自动回退基础 GLB。

## 来源与限制

- 源工程：`docs/art/hardware-studio/PC-WORLD-AM5-Studio.blend`。
- 源 GLB：`docs/art/hardware-studio/PC-WORLD-AM5-Studio.glb`。
- 该模型由项目原创程序化建模生成，未使用第三方照片纹理。模型约 305 × 244 mm，插槽高度、板厚与元件布局为教学近似。
- 导出单位为米制，源工程 Z 向上，glTF 转为 Y 向上。材质依赖的 Noise/Bump 程序节点未烘焙贴图，GLB 主要保留基础色、金属度和粗糙度，实时显示可能不呈现源工程全部微表面效果。
- 走线、丝印、插槽和元件只表达结构概念，不是准确电路图或真实厂商 SKU。不得用于规格、维修、兼容判断、装配净空或评分。
- 资产 SHA-256 为 `9504B7512DFA202DF1CE02C7820F504C250A6D884FF3465554E0C9ED03C50875`，公共副本与源 GLB 一致。
- PBR 候选源文件：`docs/art/hardware-studio/PC-WORLD-AM5-Studio-PBR-candidate.glb`，制作说明见 `docs/art/hardware-studio/PC-WORLD-AM5-Studio-PBR-candidate.md`。公共副本 SHA-256 为 `2D0706D3058D567003B0CA7CADADD797371CD8B8C711ED21FFFA7D885A407405`，与候选源文件一致。
- PBR 候选为程序生成的微表面法线/粗糙度贴图与 UV 版本，仍是原创概念板，不对应实际 SKU。UV 接缝、微表面效果与贴图显存/实时性能尚未在游戏引擎中验证。基础模型继续作为默认，并可从图鉴控制切回。

本次只做源码与资源静态接入。未运行 GLB 资产 QA、游戏测试、构建、浏览器或 Docker 验证。
