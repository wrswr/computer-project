# PCIe x16 卡扣与挡板固定件候选

两组原创无品牌教学组件，源工程保留高精度近景、分件和低面数集合。参考 [TE x16 连接器](https://www.te.com/en/product-1871058-4.html) 的双排触点及间距，并参考 [ASUS 显卡安装说明](https://www.asus.com/global/support/faq/1047391/) 中的插槽锁扣和机箱后部固定步骤。

[Blender 工程](../pcie-retention.blend) · [插槽近景](../pcie-latch.png) · [挡板近景](../gpu-bracket.png) · [资源清单](manifest.json)

## PCIe x16 插槽

[pcie-latch.glb](pcie-latch.glb) 包含插槽固定壳体、弹片触点和独立卡扣。场景还含用于表现缺口和卡舌的显卡边缘示意，高精度场景才显示。

- 米制 Y 向上。插槽中心为原点，长轴 +X，显卡装入轴 −Y，卡扣在 +X 端。槽体宽约 8.7 mm、长约 92 mm，接点以 1 mm 间距作示意。
- 卡扣独立节点 `pcie-latch_latch` 的原点位于转轴。绕节点局部 Z 轴负向旋转约 36° 对应近景的打开姿势。游戏接入时须按现有显卡尺寸和卡舌位置确定范围。
- 固定壳体与触点挂在现有 `motherboard` 内，卡扣作为该插槽的可动子节点。游戏的外层 `gpu` ID 和装拆进度可继续使用。

## 显卡挡板与螺丝

[gpu-bracket.glb](gpu-bracket.glb) 包含固定横梁、带折边及通风开口的双槽挡板局部、左右独立螺丝。它表现机箱后部固定结构，真实外壳的总挡板高度和实际接口开口由现有显卡资产承担。

- 双螺丝位置间距约 20.6 mm，挡板宽约 41 mm。原点在后部固定横梁中间，+Y 为螺丝拔出方向。螺丝各有独立原点，可绕本地 +Y 轴旋转同时沿 +Y 提起。挡板延伸方向为 −Y，板面主要位于 XY 平面，固定耳朝 +Z 一侧。该坐标只用于候选资产的局部视图，安装时对齐现有机箱后框。
- `gpu-bracket_case_rail` 挂在 case，`gpu-bracket_gpu_bracket` 随 gpu，`gpu-bracket_screw_left` 与 `gpu-bracket_screw_right` 各自可动。参考金属结构采用镀锌钢、黑色氧化层和成型塑料。实时材质使用 GLB 标准金属度与粗糙度；高精度才保留螺纹和防滑纹。

## 接入与回退

先在工坊的局部硬件检查视图复用，再对齐原位的机箱横梁、卡槽和显卡挡板。当前候选不含新的判定或进度契约。低配和回退沿用 [旧主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb)、[旧显卡](../../../../public/models/real-pc-v42-staging/gpu.glb) 和 [旧机箱](../../../../public/models/real-pc-v42-staging/case.glb)。

实际装拆间隙、螺丝的螺纹啮合及点击位置仍待游戏集成验收。卡扣和固定耳为原创教学结构，具体设备操作以相应手册为准。
