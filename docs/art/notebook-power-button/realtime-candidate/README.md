# 笔记本电源键与指纹感应组件

[可编辑 Blender 工程](../notebook-power-button.blend) · [分件近景](../notebook-power-button.png) · [实时 GLB](notebook-power-button.glb) · [资源清单](manifest.json)

原创无品牌的可按压式指纹电源键教学样板，包含黑色按键帽、12 mm 方形电容指纹感应面、机械触发开关、弹性回位支撑、PCB、固定压片、两枚螺丝和翻盖式软排线连接器。参考 [Dell 电源键与选配指纹模块拆卸说明](https://www.dell.com/support/manuals/en-ae/inspiron-15-5502-laptop/inspiron-5502-service-manual/removing-the-power-button-with-optional-fingerprint-reader?guid=guid-4169f41c-c3cb-4f01-bcad-a2794e0badf0&lang=en-us) 和 [Goodix 电容指纹传感器类型及尺寸](https://www.goodix.com/en/product/sensors/fingerprint_sensors/capacitive_fingerprint_sensors)，具体板形、电气接口和按压件为原创示意。

## 比例与方向

- 按键帽约 14.8 × 14.8 mm，感应面约 12 × 12 mm，软排线样板 12 触点、0.5 mm 间距。GLB 米制，+Y 朝外部按键面。实时版本默认按键就位，近景采用分离结构显示机械触发件和指纹面。
- `powerkey_retaining_bracket` 为金属支架，`powerkey_power_board` 为板体；`powerkey_tactile_switch` 是独立机械开关。按键模拟可沿 −Y 轻压后回位。
- `powerkey_return_spring` 为弹性回位件，`powerkey_keycap` 是按键帽，`powerkey_fingerprint_surface` 为独立感应面并随键帽移动。
- `powerkey_board_cable_socket` 是板侧排线座，`powerkey_cable_latch` 为独立翻盖锁扣，可围绕本地 X 轴转动；`powerkey_fingerprint_flex` 与 `powerkey_ffc_end` 分别为排线和端头，端头沿 +Z 脱离接口时需要同步调整弯曲路径。
- `powerkey_bracket_screw`、`powerkey_module_screw` 为单独安装螺丝，保留本地 Y 轴。

GLB 使用标准粗糙度、金属度和基础色刻画成型塑料、感应面、金属、PCB 及柔性排线。高精度工程保存更细的外壳和触点。

## 工坊接入

可用于无反应的电源键、机械卡滞和生物识别模块连接异常的教学。真实设备的指纹数据和电源键电气定义由型号及系统决定；本模型只表现硬件结构和按压交互。实际服务通常更换整件，电容感应面及内部机械结构用于观察。低配仍可沿用既有笔记本示意和设备状态。当前候选未接入游戏，按压行程、固定位置、排线形变、锁扣和拾取待正式集成后核对。
