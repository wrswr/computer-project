# 笔记本 DC-in 电源插孔、线束和外部圆口插头

[可编辑 Blender 工程](../notebook-dc-in.blend) · [插孔与线束近景](../notebook-dc-in.png) · [实时 GLB](notebook-dc-in.glb) · [资源清单](manifest.json)

原创无品牌的圆口供电组件，含 DC-in 插孔、同轴内外触点、中心识别触点、金属安装压片、固定螺丝、内部六线样板接头及外部圆口适配器端头。参考 [Dell 180 W 7.4 mm 圆口适配器外形规格](https://www.dell.com/en-us/shop/dell-180w-74mm-ac-adapter/apd/492-bfdj/pc-accessories) 与 [Dell DC-in 插孔及线束拆装说明](https://dl.dell.com/topicspdf/precision-15-5530-laptop_service-manual2_en-us.pdf#page=32)。引用的设备标称输出 19.5 V，游戏中的 Barrel-20V 为虚构训练家族；不能从形状推断设备互换性。内部插头及线色采用示意布局。

## 比例和方向

- 外部圆口插头样板外径 7.4 mm，插孔外缘约 9.28 mm，主板线端为独立接插结构。GLB 采用米制，+Y 垂直主板，X 沿组件宽度；+Z 是外部插头与内部接头各自的拔出方向。
- `dcin_jack` 为可拆插孔，`dcin_mounting_bracket` 为独立固定压片，`dcin_bracket_screw` 保留本地 Y 旋转轴，均可在解除约束后沿 +Y 抬出。
- `dcin_board_socket` 固定在主板，`dcin_internal_plug` 为可移动线端，`dcin_internal_plug_lock` 随插头，`dcin_dc_harness` 为内部线束。插孔或线端移动时须同步更新导线末端。
- `dcin_adapter_plug` 为独立外部供电圆口，`dcin_adapter_cable` 为其线尾。模型中保留真实环形开口和中心触点，近景用分离姿势显示。默认实时为对齐、插入位置。
- 实时 GLB 用标准金属度、粗糙度表现镀层、塑料、金属压片和三种线材绝缘颜色。源工程保留较高精度的曲面与标记。

## 游戏接入

可接入现有笔记本 `adapter` 及圆口供电诊断；装配时先按笔记本型号对齐机身开口和主板插座。低配沿用当前笔记本示意、供电状态与适配器规则。接头外观用于结构辨认，实际电压、电流、中心触点定义与可用功率继续由既有游戏数据或真实设备资料确定。此候选未接入正式游戏，机身安装间隙、端头接触与线束对位待后续集成核对。
