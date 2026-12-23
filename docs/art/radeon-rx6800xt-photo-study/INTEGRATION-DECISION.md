# RX 6800 XT 外观参考接入判定

## 决定

该样件只通过整机挑战的独立观察入口提供，不替换 V4.2 主装配中的 GPU。玩家选择目录 SKU `gpu-rx-6800-xt-reference` 后，可展开“查看独立 GPU 外观参考”，按需打开图鉴样件 `reference-radeon-rx6800xt-photo`。观察器关闭后，挑战选件和配置状态保持原样。该入口不参与兼容、装配判定或评分。

这条独立观察路径已存在于当前源码，不需要再添加第二个观察器或复制模型资源。

## 静态核对

- SKU 定义：`src/content/hardware.ts` 中 `gpu-rx-6800-xt-reference`，对应 AMD 公版参考规格，目录列出长度 267 mm、2.5 槽和双 8-pin 说明。目录本身注明照片模型不用于尺寸兼容。
- 挑战入口：`src/components/BuilderChallenge.tsx` 中 `BuilderGpuReference` 将 RX 6800 XT SKU 指向 `reference-radeon-rx6800xt-photo`，只在桌面整机 GPU 项下出现；图鉴由折叠区展开后懒加载。
- 图鉴映射：`src/components/atlas-model-catalog.ts` 将该参考 ID 映射到 `models/radeon-rx6800xt-photo-study/gpu.glb`。`src/components/AtlasModelViewer.tsx` 提供旋转观察和作者、原图、许可及修改说明链接。
- 资源副本：`public/models/radeon-rx6800xt-photo-study/gpu.glb` 与 `docs/art/radeon-rx6800xt-photo-study/rx6800xt-photo-reference.glb` 的 SHA-256 均为 `E9FF04EF197C29E577FCFFC66B38E033429C5B28F103204BADFDBAC45A6FAACF`。
- GLB JSON 静态元数据含 75 个节点/网格。模型包围范围约为 X 267 mm、Y 120 mm、Z 50 mm，GLB 以米表达。这与 Blender 源工程记录的教学代理尺寸一致，不证明实际装配公差。
- Blender 源把卡长放在 X、卡高放在 Z、卡厚放在 Y，照片映射到卡体两大面。GLB Y-up 导出会改变轴向基底。即使按包围盒旋转和缩放，也只能对齐外形尺寸，不能证明 PCIe 金手指、挡板、插槽、供电端和拾取区域对齐。

## 不采用主装配替换的原因

样件主要依靠正反面照片映射，叶片与背板细节也主要来自纹理。侧边鳍片、挡板开口和接触条为近似几何，源说明没有厂商机械 CAD 校验。现有证据不足以确认其在 `RealPcModelV42` GPU 安装锚点上的连接器朝向、PCIe 接触位置、挡板贴合或拾取命中区域。直接装入会让照片投影看起来像精确装配模型，风险高于保留独立可旋转观察。

## 来源和限制

摄影者 Vitaly Zdanevich。正反面来源及 CC BY-SA 4.0 授权、裁切/映射说明见 [资源归属文件](../../../public/models/radeon-rx6800xt-photo-study/ATTRIBUTION.md) 和本目录的 `README.md`。任何再分发或改编都要保留署名、原始链接、许可和改动说明，并遵循相同方式共享条款。

此记录只做源码、GLB 容器元数据、文件哈希和现有文档的静态核对。按当前任务约束，没有运行 Blender 资产 QA、GLB 重导入、游戏、构建或浏览器检查。实际显示效果、观察器交互、GPU 性能和装配匹配仍未验收。
