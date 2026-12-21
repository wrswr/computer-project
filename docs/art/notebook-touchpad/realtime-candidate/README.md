# 笔记本机械按压式触控板

[可编辑 Blender 工程](../notebook-touchpad.blend) · [触控板分层近景](../notebook-touchpad.png) · [实时 GLB](notebook-touchpad.glb) · [资源清单](manifest.json)

原创无品牌笔记本玻璃触控板教学样件，含玻璃表面、电容感应板、示意电极、控制器、弹性按压支撑与触发开关、金属支架、固定螺丝和 ZIF 软排线。外形尺寸参考 [Dell 14 英寸机型 115 × 70 mm 触控板规格](https://downloads.dell.com/topicspdf/inspiron-14-5402-laptop_Users-Guide_en-us.pdf#page=16)，拆装结构参考 [Dell 触控板和支架维修说明](https://www.dell.com/support/manuals/en-uk/inspiron-14-5402-laptop/inspiron-5402-service-manual/removing-the-touchpad?guid=guid-503ba4be-7ee6-4064-8432-f193016319c9&lang=en-us)，排线锁扣参考 [TE 0.5 mm 翻盖式 FPC 连接器](https://www.te.com/en/products/connectors/pcb-connectors/wire-to-board-connectors/ffc-fpc-ribbon-connectors/intersection/flexible-printed-circuit-connector.html)。

## 规格与方向

- 玻璃触控面宽 115 mm、长 70 mm。实时资产为米制，Y 向上，X 为触控面宽度，−Z 指向靠近笔记本屏幕的位置，也是排线拔出方向。
- 样板采用机械触发形式，包含教学性的电容电极几何与按压支撑。实际触控板可能采用不同传感器、电极、悬挂及触觉反馈设计。
- 软排线样板有 14 触点、0.5 mm 间距。实时默认合拢姿势，高精度近景将玻璃面、支撑和传感器板分层展示。

## 可操作节点

| 节点 | 用途 |
| --- | --- |
| `touchpad_support_bracket` | 金属支架、减振条与安装耳 |
| `touchpad_glass_surface` | 玻璃表层 |
| `touchpad_sensor_board`、`touchpad_electrodes` | 感应板和示意触控电极 |
| `touchpad_click_spring`、`touchpad_click_switch` | 弹性按压支撑与机械触发开关 |
| `touchpad_ffc_header`、`touchpad_ffc_lock` | 板载排线座及可翻转锁扣 |
| `touchpad_ffc_ribbon` | 可沿 −Z 方向移动的排线 |
| `touchpad_bracket_screw_1..3`、`touchpad_module_screw_1..2` | 五枚带独立枢轴的固定螺丝 |

支架、排线与整块触控板可用于设备级拆装。玻璃、电极、按压件的分层属于内部结构教学，实际设备通常更换整块触控板。GLB 材质采用标准金属度、粗糙度表达玻璃表面、PCB、镀层、成型塑料及软排线。

## 游戏接入与回退

建议接入笔记本触控失灵、按压异常、排线松动等局部查看。按设备位置对齐支架和主板线端，锁扣开合、排线移除与取出整件使用现有拆装规则。待正式集成时核对外壳开口、按压行程、触控板实际安装间隙与拾取。低配仍可使用现有笔记本示意和输入故障状态。
