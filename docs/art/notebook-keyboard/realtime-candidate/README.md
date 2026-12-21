# 笔记本键盘总成、剪刀脚与 ZIF 排线接头

[可编辑 Blender 工程](../notebook-keyboard.blend) · [键盘整体](../notebook-keyboard.png) · [单键结构](../scissor-switch.png) · [ZIF 排线近景](../keyboard-ffc.png) · [实时资源清单](manifest.json)

原创无品牌的约 284 × 108.5 mm 笔记本紧凑键盘。样板 G 键展示键帽、两片交叉剪刀脚、硅胶触发圆顶、接触薄膜和底部支撑板；完整键盘采用通用紧凑布局。配套 30 触点 ZIF 连接器供展示排线固定与释放。

结构依据 [iFixit 剪刀脚与触发圆顶示例](https://www.ifixit.com/News/33820/16-inch-macbook-pro-magic-keyboard-throwback)、[Dell 键盘排线锁扣拆装说明](https://www.dell.com/support/manuals/en-us/latitude-13-5330-laptop/latitude_5330_sm/removing-the-keyboard-assembly?guid=guid-6a18d66d-d7c0-40ad-9570-71e6471350dd) 以及 [TE 0.5 mm ZIF 翻盖式连接器](https://www.te.com/en/products/connectors/pcb-connectors/wire-to-board-connectors/ffc-fpc-ribbon-connectors/intersection/flexible-printed-circuit-connector.html)。尺寸、键位和触点数量采用教学样板。

## 键盘总成

[notebook-keyboard.glb](notebook-keyboard.glb)

- 米制，+Y 为按键抬起方向，X 沿键列，−Z 为键盘后方。原点为键盘底座中心，实时默认合拢。整体高精度与单键近景使用展开姿势。
- `notebook-keyboard_backplate`、`notebook-keyboard_membrane` 和 `notebook-keyboard_keys` 对应底板、薄膜及普通键帽。样板键的结构组件为 `notebook-keyboard_sample_switch`、`notebook-keyboard_sample_keycap`、`notebook-keyboard_sample_scissor_outer`、`notebook-keyboard_sample_scissor_inner` 和 `notebook-keyboard_sample_dome`。可在教学视图独立展开，用于观察不同输入故障原因。
- 键帽和剪刀脚的真实拆卸方法随键盘机构变化。游戏可将样板键用作维修示意，避免在其它模拟键上套用相同机械卡扣。

## 键盘排线接口

[keyboard-ffc.glb](keyboard-ffc.glb)

- 样板 30 个触点，排内间距 0.5 mm。米制，+Y 垂直主板，X 沿排线宽度，+Z 为软排线拔出方向。翻盖执行器绕自身 X 轴打开，插入排线后再关闭锁扣。
- `keyboard-ffc_socket` 和 `keyboard-ffc_contacts` 为固定主板接口，`keyboard-ffc_latch` 是独立锁扣子节点，`keyboard-ffc_ribbon` 可沿 Z 轴移动。排线通路和实际触点定义由具体设备决定。

实时资源使用标准 GLB 金属度与粗糙度，区分键帽塑料、钢质底板、硅胶、薄膜与排线材质。源工程保留高精度表面和展开姿势。

## 工坊接入与回退

键盘资产可作为笔记本总成或局部单键查看部件。排线连接器用独立 GLB 挂到主板相应位置，键盘线端朝插槽对齐，保持现有游戏输入和故障规则。低配可用当前笔记本示意场景与键盘/排线状态交互。此候选未接入正式游戏，单键压程、剪刀脚闭合、排线锁扣、机身安装间隙和拾取待集成后核对。
