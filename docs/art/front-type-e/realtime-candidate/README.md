# 前置 USB-C Type-E / Key-A 连接器

[可编辑 Blender 工程](../type-e.blend) · [接合面近景](../type-e.png) · [实时 GLB](type-e.glb) · [资源清单](manifest.json)

原创无品牌的主板端屏蔽接口与机箱线端插头。密集双排触点、非对称倒角、金属壳、弹性固定片和线端应力缓解结构均有独立几何。参考 [USB-IF 前置接口实施参考文档图 2-1 与图 2-5](https://www.usb.org/sites/default/files/USB3p1_Front_Panel_CabCon_Implment_Doc_Rev1p1.pdf)。

## 比例和操作方向

- 样板主板端屏蔽壳宽约 13 mm，线端金属配合面宽约 11 mm。两排各十个触点，排内间距 0.8 mm。金属屏蔽和注塑件依据结构参考建模，局部细节与间隙为教学尺寸。
- 实时资产为米制，+Y 是拔出方向，X 沿触点排列。倒角一侧朝 +Z，原点位于主板安装面的中心。扣合状态是实时资源的默认位置。近景为了看见触点使用分离姿势。
- 主板端通过屏蔽壳弹性片与插头固定凸部示意保持结构。这类连接器的安装方式以具体型号说明为准。游戏操作可展示对齐倒角，沿轴插入，拆卸时捏住插头外壳沿轴移开。

## 分件节点

| 节点 | 用途 |
| --- | --- |
| `type_e_header` | 主板端金属屏蔽壳、定位壳和固定脚 |
| `type_e_header_contacts` | 主板端双排触点 |
| `type_e_retention_springs` | 局部弹性保持片，用于接合反馈表现 |
| `type_e_plug` | 机箱线端插头，可沿轴装拆 |
| `type_e_cable` | 插头子节点，随插头移动的线尾 |

标准 GLB PBR 材质区分钢、镀层触点、绝缘成型件和线束；微表面、展示主板及丝印保留在 Blender 源工程。

## 接入

可先与 [机箱前置 I/O](../../front-io/realtime-candidate/README.md) 配套使用，再按实际主板位置挂载固定件，线端连接前置 USB-C 模块。前置 USB-C 的传输速率和充电能力由实际主板、线材与接口规格决定。现有 [19 针前置 USB 候选](../../front-usb-header/realtime-candidate/README.md) 作为另一类接口资源独立保留。低配继续复用 [原主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb) 和 [原机箱](../../../../public/models/real-pc-v42-staging/case.glb)。工坊内接合间隙、线尾对位和保持片反馈待后续集成验收。
