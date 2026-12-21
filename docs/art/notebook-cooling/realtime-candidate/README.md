# 笔记本涡轮风扇与双热管散热模组

[可编辑 Blender 工程](../notebook-cooling.blend) · [写实近景](../notebook-cooling.png) · [实时 GLB](notebook-cooling.glb) · [资源清单](manifest.json)

原创无品牌的单风扇双热管模组，展示低矮离心式涡轮、蜗壳风道、密集排风鳍片、两根扁平铜热管、处理器冷板、四颗弹簧固定螺丝和风扇接头。参考 [Dell 四点固定散热器拆卸](https://www.dell.com/support/manuals/en-ca/dell-ds16260-laptop/dell_16s_ds16260_sm/removing-the-heat-sink?guid=guid-cafff590-2416-41cd-9d8b-e1e53bc63c15&lang=en-us) 和 [Dell 风扇与散热器组件拆装](https://www.dell.com/support/manuals/en-us/latitude-15-5531-laptop/lati5531_sm/removing-the-heat-sink-and-fan-assembly-uma?guid=guid-cc36740f-f185-40fd-88e4-97a7a8e723b1&lang=en-us)，部件尺寸采用原创训练样板。

## 比例和方向

- 叶轮外径约 44 mm，风扇壳体直径约 51 mm；CPU 接触冷板约 35.5 × 33.6 mm；尾部鳍片宽约 44 mm。主体跨约 150 mm，具体安装位置按训练笔记本调整。
- GLB 单位为米，Y 向上，+Y 为从处理器和主板抬起的方向。风扇从 +Y 侧进气，经叶轮和蜗壳向 −Z 排气，经过尾部鳍片。轮轴为节点本地 Y 轴。
- 四颗固定螺丝各自有枢轴。教学时按样板编号依次松开，再解除风扇接头并取出对应组件；具体设备的螺丝顺序和拆卸步骤以相应维修手册为准。

## 交互节点

| 节点 | 用途 |
| --- | --- |
| `cooling_fan_housing` | 风扇蜗壳、出风口和固定座 |
| `cooling_fan_rotor` | 独立叶轮，随风扇蜗壳移动，可绕自身 Y 轴旋转 |
| `cooling_fan_cable`、`cooling_fan_plug` | 风扇线缆和插头，可用于断开线端的教学 |
| `cooling_heat_sink` | 散热模组整件父节点 |
| `cooling_cold_plate`、`cooling_heat_pipes`、`cooling_fin_stack` | 冷板、热管和鳍片，作为整件子节点并可用于辨认 |
| `cooling_screw_1` 至 `cooling_screw_4` | 各自保留安装轴线的固定螺丝 |

冷板、热管和鳍片用于观察原理，通常作为焊接成套的散热器整体更换。实时材质使用标准 GLB 金属度、粗糙度和基础色表现铜、铝、钢、尼龙及线材；高精度源工程保留更多叶片、鳍片、机械标记和弹簧细节。

## 游戏接入与回退

可在笔记本散热故障处复用独立叶轮和风道零件，随后接到原笔记本设备模型的对应位置。风扇转速、温度、散热能力继续使用现有模拟数据，模型几何不推算实际热性能。连接线末端应随插头的位置更新。低配继续使用原笔记本示意模型和散热交互。候选未接入正式工坊，轴向、线端位置与壳内空间待后续集成验收。
