# 显卡辅助供电接口与线束候选

[可编辑 Blender 工程](../gpu-power.blend) · [PCIe 6+2 近景](../gpu-pcie-6plus2.png) · [12V-2×6 近景](../gpu-12v-2x6.png) · [资源清单](manifest.json)

PCIe 6+2 有独立六针主体、两针副头和线尾，主头带可动锁扣。12V-2×6 场景保留双排电源触点与独立的一排四个侧带触点。两套近景都表现了卡扣、插入方向和线束出线位置。规格和外观参考 [Intel PCIe 6+2 接口图](https://www.intel.la/content/dam/www/public/us/en/documents/guides/single-rail-power-supply-platform-atx12vo-design-guide.pdf#page=34) 与 [Intel 12V-2×6 规格图](https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=60)。

| 文件 | 显卡端固定节点 | 插头与线尾 |
| --- | --- | --- |
| [gpu-pcie-6plus2.glb](gpu-pcie-6plus2.glb) | `gpu_header`、`gpu_contacts` | `plug_main` 携带 `latch_main`、`harness_main`。副头 `plug_aux` 携带 `harness_aux`。 |
| [gpu-12v-2x6.glb](gpu-12v-2x6.glb) | `gpu_header`、`gpu_contacts` | `plug_main` 携带 `latch_main`、`harness_main`。 |

## 安装方向与回退

- 米制坐标。+Y 是从显卡插座沿轴线拔出的方向，X 沿主针排，卡扣朝 +Z。原点位于显卡端安装面中心。GLB 用插头就位姿势导出。将接口基座对齐显卡原插座后，沿 +Y 移动插头，锁扣可绕自己的局部 X 轴演示解锁。
- 固定节点可挂在现有 `gpu` 下。移动节点随现有 `powerCabling` 接管。已有线束的 GPU 端头只保留一套几何。候选线尾用于衔接现有走线，整条线的电源端仍由原模型承载。
- 现有内容把 `8-pin` 和 `12VHPWR` 分开记录。6+2 可作为 `8-pin` 的展示候选。12V-2×6 先作为独立教学模型，接入时按显卡的实际接口类型选择。候选的键位细节供辨认，未定义电气针脚、接触判定或不同电源的模组线兼容性。
- GLB 使用常量金属度与粗糙度区分镀层触点、成型壳体和导线绝缘材料。源工程保留独立导线、参考 PCB 和高精度材质。实时集合把触点分组、简化小尺寸倒角，省去参考 PCB。
- 低配回退复用现有 [V4.2 显卡](../../../../public/models/real-pc-v42-staging/gpu.glb)与[整件线束](../../../../public/models/real-pc-v42-staging/powerCabling.glb)，可继续使用当前拾取与安装进度。

候选保持独立。显卡安装面、线束拼接、锁扣活动空间和游戏内拾取仍待接入验收。
