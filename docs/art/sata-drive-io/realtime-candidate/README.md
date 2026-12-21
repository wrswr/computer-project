# SATA 2.5 英寸硬盘、数据与供电接口

[可编辑 Blender 工程](../sata-drive-io.blend) · [接口近景](../sata-drive-io.png) · [实时 GLB](sata-drive-io.glb) · [资源清单](manifest.json)

原创无品牌的 2.5 英寸 SSD 教学样板。接头近景同时展示盘端的七针数据端、十五针供电端、L 形防呆舌、金属触点、数据线弹性卡扣、供电线束和不同线缆宽度。依据 [SATA-IO 标准接口说明](https://sata-io.org/system/files/specifications/SerialATA_Revision_3_3_Gold.pdf#page=102) 及 [SATA-IO 连接器针距参考](https://sata-io.org/sites/default/files/TP_037_SATA_TechProp_C110v1_1.pdf#page=5) 建模。

## 比例和方向

- 样板 SSD 外壳约 70 × 100 × 7 mm；两个接口触点排内间距为 1.27 mm。完整实时资产采用米制 Y 向上，原点在盘端接口平面上。盘身朝 −Y，线端插头从 +Y 接近，X 沿触点排，防呆舌朝 −Z 一侧。实际装机时按盘架方向整体旋转资产。
- 数据与供电插头可分别移动，默认位于对齐的插合位置。数据线可向主板 SATA 接口延伸，供电线向电源线束延伸。数据线使用带弹性锁片的示例，其他型号可无此锁片。
- 独立线尾用于连接到工坊已有走线，线尾可替换为对应长度的完整线束。当前候选未定义电源端的模组线接口。

## 分件映射

| 节点 | 用途 |
| --- | --- |
| `sata_drive` | SSD 壳体与外壳螺丝 |
| `sata_connector_blades` | 盘端两段 L 形防呆舌 |
| `sata_contacts` | 盘端全部 22 个触点 |
| `sata_data_plug` | 可独立装拆的数据线插头 |
| `sata_data_latch` | 数据插头的弹性锁片 |
| `sata_data_cable` | 数据插头子节点，红色扁线 |
| `sata_power_plug` | 可独立装拆的 SATA 电源插头 |
| `sata_power_cable` | 电源插头子节点，示意五根供电导线 |

实时材质使用标准金属度和粗糙度，区分阳极氧化铝、塑料、镀层触点、钢质固定件和绝缘线缆。高精度源工程保留额外表面细节及外壳标记。

## 工坊接入

可用于已有 SATA 盘接线、双盘扩容和存储故障诊断，固定 SSD 后由玩家插入两个端头。若使用既有独立 SATA SSD 机身，可隐藏 `sata_drive` 网格并保留防呆舌和触点子节点。插头接到已有 SATA 数据及供电状态，保持原模拟规则。原有主板、机箱和存储资源不变，并可继续作为低配回退。接插件尺寸、连接间隙、拾取和完整线束走向待游戏集成验收。
