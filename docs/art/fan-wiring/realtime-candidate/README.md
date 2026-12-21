# 风扇 PWM 接头与线束固定夹

[可编辑 Blender 工程](../fan-wiring.blend) · [PWM 接头近景](../pwm4.png) · [理线夹近景](../cable-clip.png) · [实时资源清单](manifest.json)

两套无品牌教学资产，分别展示主板风扇针排与线端插头，以及机箱背线仓内的可开合固定夹。PWM 外形与引导结构参考 [Noctua PWM 说明](https://cdn.noctua.at/media/Noctua_PWM_specifications_white_paper.pdf#page=2)。固定夹是供游戏使用的原创通用结构。

## PWM 四针

[pwm4.glb](pwm4.glb)

- 四针按 2.54 mm 样板间距排列，插头壳体约 10.75 mm 宽。米制，+Y 为插头拔出方向，X 沿针排，偏置导向片朝 −Z。四根导线均保留独立外形，并合并成一个实时网格。
- `pwm4_header`、`pwm4_pins` 固定在主板，`pwm4_plug` 是可以沿 Y 轴移动的插头。子节点 `pwm4_leads` 随插头运动。
- CPU 风扇接头可挂到工坊散热器对应线缆，主板针排挂到 CPU_FAN 处。机箱风扇的同类型接口需按实际主板标签选 SYS_FAN 或 CHA_FAN。导向片、针位和接口标签应配合判断。具体接线定义以设备说明为准。

## 线束固定夹

[cable-clip.glb](cable-clip.glb)

- 底座宽约 18.8 mm、长 11.7 mm，夹内通道宽约 10.4 mm，样板包含四根线。米制坐标，Y 向上，导线通道沿 Z。
- `cable-clip_base` 固定在机箱背板理线区，`cable-clip_lid` 以左侧转轴为支点，按节点本地 Z 轴正向旋转约 70° 对应打开姿势。实时资源为闭合姿势。独立 `cable-clip_cable_route` 可被现有线束路径替换。
- 教学可依次演示松开卡扣、放入线束与合上夹盖。布线后观察侧板空间和扇叶，避免导线压在运动部件上。

## 材质与回退

实时资源使用带金属度和粗糙度的标准 GLB 材质，区分绝缘导线、塑料、金属触点和机箱钢材。高精度的丝印、压痕和机箱展示底板放在源工程中。

可先接入工坊局部检查视图，再对齐主板和机箱上的真实安装位置。低配继续使用现有 [V4.2 线束](../../../../public/models/real-pc-v42-staging/powerCabling.glb)、[机箱](../../../../public/models/real-pc-v42-staging/case.glb) 和 [主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb)。实际接合间隙、线束布置和交互仍待游戏接入验收。
