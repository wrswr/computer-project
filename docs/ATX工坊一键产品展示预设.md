# ATX 工坊一键产品展示预设

## 行为

工坊“写实模型预览”区域新增“一键产品展示”。点击后，预览 context 用一次 selection 更新为当前可用的候选外观，不逐项触发更新。该预设只改变 GLB/PBR 展示选项和资源加载 key，不改 `workshop.progress`、正在执行的拆装动作、挑战记录、评分、存档或服务端数据。

标准练习架会为有 loader 的部件选择候选资源；cinematic 档额外为主板选择现有 PBR 方案。balanced/performance 维持原画质档，并让主板使用常规候选资源。它不主动切换全局 RenderProfile、DPR、阴影或抗锯齿。V4.1 回退模式继续隐藏整个写实预览区。

非标准品牌练习架保留 CPU、GPU、内存和存储的实际选择，预设只应用到其它部件。现有 per-part 状态读取 `RealPcPreviewDisplay`，显示候选/PBR 已载入、标准回退、旧版基础模型或不可用。预设摘要补充可载入数量和回退数量。`恢复默认预览` 调用原 context reset，恢复该档位此前的默认显示资源。

## 实现位置

- `src/components/real-pc-preview-context.tsx` 增加一次性原子应用 action 和活动状态。
- `src/components/RealAssemblyWorkshop.tsx` 提供按钮、品牌型号保护、cinematic 主板 PBR 选择及各模型状态汇总。
- `src/components/RealAssemblyWorkshop.css` 为按钮和状态摘要提供独立样式。

## 约束

此预设只加载已有候选/PBR 资源，不保证离线 Blender 柔光已存在于游戏中。资源失败按原边界回退；每个部件具体状态仍显示在其选项卡旁。候选 GLB 可能在加载期间重建场景，但拆装进度由现有 state 传入，不主动复位或修改。

本次未运行测试、构建、浏览器、资产 QA 或 Docker。资源切换是否会影响进行中的逐件/自动动画、在所有命名练习架下的品牌模型保留、加载失败逐件显示及 performance 档性能都需要测试恢复后验收。
