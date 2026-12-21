# 14 英寸笔记本底壳与卡扣

[可编辑 Blender 工程](../notebook-base-cover.blend) · [底壳外侧](../notebook-base-cover.png) · [底壳内侧及卡扣](../notebook-base-cover-inside.png) · [实时 GLB](notebook-base-cover.glb) · [资源清单](manifest.json)

原创无品牌 14 英寸教学机型的约 320 × 220 mm 塑料底壳。包含真实开孔的散热格栅、底部防滑脚、内侧加强筋、八个开孔螺丝座、可单独操作的八枚螺丝和二十个周边弹性卡扣。参考 [Dell 14 英寸塑料底壳拆装说明](https://www.dell.com/support/manuals/en-mp/dell-pro-pv14255-laptop/dell-pro-pv14255-laptop-sm/removing-the-base-cover-for-computers-shipped-with-a-plastic-chassis?guid=guid-d6ae9642-1e2c-4538-8308-3c10745b0de5&lang=en-us) 的两枚防脱螺丝、六枚可拆螺丝和周边卡扣。外形、卡扣及散热孔布局为原创样板。

## 节点与安装

- GLB 米制，Y 向上，+Y 指向底壳外表面，X 为机身宽度，−Z 为靠近转轴的后缘。+Y 即底壳离开机身的方向。原点在底壳中心。
- `base_cover` 是底壳，`base_feet` 是四个防滑脚。防滑脚随底壳移动。
- `base_captive_screw_1` 和 `base_captive_screw_2` 是防脱螺丝，随底壳移动。其余 `base_screw_3` 至 `base_screw_8` 是可单独取出的螺丝，转轴为各自局部 Y。
- 周边卡扣节点为 `base_clip_rear_1..6`、`base_clip_front_1..6`、`base_clip_left_1..4`、`base_clip_right_1..4`，均为底壳子节点。根部枢轴用于模拟轻微挠曲退扣，随后整体抬离底壳。
- 实时低面集合保留贯通格栅和螺丝孔，并减少格栅细分。PBR 材质表现外壳成型塑料、内侧加强材料、金属螺丝与防滑胶脚。近景源工程含细微表面、机械螺纹和标识。

## 工坊接入、回退

可接入现有笔记本开盖与维修入口，按机身底面方向对齐。教学先根据设备要求处理电源，松开防脱螺丝并移除普通螺丝，再从指定撬点逐个松开周边卡扣。实际设备的内置电池断线步骤依型号手册执行。此候选只表示底盖，不包含上半机身、显示屏或主板。原有笔记本场景和操作状态可作为低配回退，当前候选未改游戏共享代码。机身与底壳尺寸匹配、卡扣挠曲间隙和拾取待集成后核对。
