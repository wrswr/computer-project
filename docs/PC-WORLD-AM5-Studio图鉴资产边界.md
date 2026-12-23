# PC WORLD AM5 Studio 图鉴资产边界

硬件图鉴主板列表新增 `reference-pc-world-am5-studio`，玩家主动选择后按需加载 [公共模型](../public/models/pc-world-am5-studio/motherboard.glb)。默认型号选择不变，原有 MSI/ASUS 厂商参考和静态摄影视图均保留。

## 来源与限制

- 源工程：`docs/art/hardware-studio/PC-WORLD-AM5-Studio.blend`。
- 源 GLB：`docs/art/hardware-studio/PC-WORLD-AM5-Studio.glb`。
- 该模型由项目原创程序化建模生成，未使用第三方照片纹理。模型约 305 × 244 mm，插槽高度、板厚与元件布局为教学近似。
- 导出单位为米制，源工程 Z 向上，glTF 转为 Y 向上。材质依赖的 Noise/Bump 程序节点未烘焙贴图，GLB 主要保留基础色、金属度和粗糙度，实时显示可能不呈现源工程全部微表面效果。
- 走线、丝印、插槽和元件只表达结构概念，不是准确电路图或真实厂商 SKU。不得用于规格、维修、兼容判断、装配净空或评分。
- 资产 SHA-256 为 `9504B7512DFA202DF1CE02C7820F504C250A6D884FF3465554E0C9ED03C50875`，公共副本与源 GLB 一致。

本次只做源码与资源静态接入。未运行 GLB 资产 QA、游戏测试、构建、浏览器或 Docker 验证。
