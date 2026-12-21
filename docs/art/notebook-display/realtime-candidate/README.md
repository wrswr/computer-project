# 笔记本屏幕铰链与 eDP 显示排线

[可编辑 Blender 工程](../notebook-display.blend) · [铰链近景](../display-hinge.png) · [eDP 接头近景](../edp-connector.png) · [实时资源清单](manifest.json)

原创无品牌的笔记本显示组件。铰链采用独立底座、旋转臂、同轴转轴、衬套和固定螺丝；eDP 使用低矮横插式微同轴接头、金属屏蔽、两侧定位及锁条。拆装结构参考 [Dell 屏幕总成维修说明](https://www.dell.com/support/manuals/en-us/inspiron-15-5501-laptop/inspiron-15-5501-service-manual/display-assembly?guid=guid-e1820eaf-ba81-4c60-a37b-572ce55a0ae4&lang=en-us) 与 [Dell eDP 接线和铰链走线说明](https://www.dell.com/support/manuals/en-ca/dell-ds16260-laptop/dell_16s_ds16260_sm/removing-the-display-assembly?guid=guid-4dcb7931-1ba6-444e-8977-95a9425bad35&lang=en-us)。接头基于 [I-PEX CABLINE-VS 系列公开规格](https://www.i-pex.com/product/cabline-vs) 的 0.5 mm 间距、横插方向、30 触点和机械锁条概念，尺寸及保持结构为游戏原创。

## 屏幕铰链

[display-hinge.glb](display-hinge.glb)

- 米制，Y 向上，+X 为铰链转轴方向。两枚基座螺丝位于安装耳，向 +Y 松开取出。转轴直径约 4.7 mm、长度约 25.6 mm，仅为教学样板比例。
- `display-hinge_base_leaf` 挂在机身底座，`display-hinge_display_leaf` 挂在屏幕总成，`display-hinge_shaft` 位于共同转轴中心。可将显示叶片绕本地 X 轴旋转；默认张开约 97°，近景约 113°。
- `display-hinge_base_screw_left`、`display-hinge_base_screw_right` 可独立取出；`display-hinge_display_screw_1`、`display-hinge_display_screw_2` 为屏幕端叶片子节点，随叶片转动。
- 模型可用于观察铰链与固定点的关系，实际维修中铰链常以成套部件更换，转轴内部衬套并非通用可拆维修步骤。

## eDP 连接器

[edp-connector.glb](edp-connector.glb)

- 30 触点、0.5 mm 间距，约 17.8 mm 宽、1 mm 配合高度。X 沿触点排，+Y 垂直主板，+Z 为拔出线端的方向。
- `edp-connector_header` 与 `edp-connector_contacts` 固定在主板；`edp-connector_plug` 平行主板移动。其子节点 `edp-connector_locking_bar` 可围绕本地 X 轴旋转，`edp-connector_microcoax_cable` 随插头移动。
- 近景保留独立微同轴导线和拉带，实时版简化线束。实际 eDP 针脚定义、线束兼容性及锁条位置由设备型号决定。

## 接入与回退

两类 GLB 均为标准 PBR，表现钢质铰链、金属镀层触点、成型塑料与屏蔽线束；源工程保留高细节与表面。后续可接入屏幕总成拆装、接触异常和排线故障查看。铰链开合时需更新真实走线并保留弯折余量。低配复用现有笔记本示意场景和原状态规则。候选未接入正式工坊，屏幕托盘固定位置、转动间隙、锁条行程与拾取待集成后核对。
