# 笔记本 M.2 2230 无线网卡与微型天线

[可编辑 Blender 工程](../notebook-wlan.blend) · [斜插和天线近景](../notebook-wlan.png) · [实时 GLB](notebook-wlan.glb) · [资源清单](manifest.json)

原创无品牌 Wi-Fi/蓝牙教学卡，包含 M.2 2230 PCB、E-key 防呆缺口、金属 RF 屏蔽壳、双天线微型同轴插头、固定螺柱、压片及固定螺丝。参考 [Intel AX210 E-key 2230 要求](https://www.intel.com/content/www/us/en/support/articles/000087845/wireless.html)、[TE E-key 0.5 mm 插槽](https://www.te.com/en/product-2199119-6.html)、[I-PEX MHF 4 微型同轴资料](https://www.i-pex.com/product/mhf-4) 和 [Dell WLAN 卡支架与双天线拆装步骤](https://www.dell.com/support/manuals/en-us/latitude-14-5430-laptop/lat5430rugged_sm/removing-the-wlan-card?guid=guid-f733de6f-921c-4f40-b8eb-cdc344a9643a)。局部接点与屏蔽布局为原创教学几何。

## 比例与方向

- PCB 宽 22 mm、长 30 mm；M.2 触点间距按 0.5 mm 样板设置。微同轴头参考 MHF 4 小尺寸结构，线缆直径约 0.81 mm。实时样板的两个天线颜色采用白色 MAIN、黑色 AUX，与参考维修说明一致；其它型号按实际标签和手册处理。
- GLB 为米制，Y 向上，X 沿 M.2 插槽长边。网卡从插槽向 −Z 延伸，沿 +Z 斜插后围绕局部 X 轴放平，天线插头沿 −Y 方向对准各圆形微同轴座扣合。缺口形状由本样板的 E-key 槽与卡保持一致。实际兼容以接口规格和设备手册判定。

## 分件

| 节点 | 用途 |
| --- | --- |
| `wlan_m2_socket`、`wlan_mounting_post` | 主板固定插槽和螺柱 |
| `wlan_card` | 网卡，沿插入方向移动与放平 |
| `wlan_main_socket`、`wlan_aux_socket` | 两个圆形天线座，随网卡 |
| `wlan_main_plug`、`wlan_aux_plug` | 天线头，可分别扣接、竖向移除 |
| `wlan_main_cable`、`wlan_aux_cable` | 各天线端线尾，随插头 |
| `wlan_retaining_bracket`、`wlan_retaining_screw` | 压片和固定螺丝 |

源工程保留更细的触点、标签与表面。实时使用标准 GLB PBR 材质区分 PCB、镀金触点、屏蔽壳及绝缘线缆。

## 工坊接入

可接到笔记本网络诊断或拆装视图。先按现有训练板对齐 E-key 插槽与螺柱，接通网卡之后分别把 MAIN/AUX 插头垂直对准圆形座，按设备步骤装回压片。两条天线线尾可接原有屏幕铰链走线，保留实际弯折空间。双天线状态继续映射既有 `networkAntenna` 规则，资源的外观不决定真实速率。低配沿用现有网络适配器与天线状态交互。候选未接入正式游戏，卡槽间隙、微同轴扣接、支架实际压合及拾取待后续集成核对。
