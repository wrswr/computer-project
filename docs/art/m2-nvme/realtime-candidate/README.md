# M.2 NVMe 2280 与主板插槽

原创无品牌教学资产，包括一条单面 SSD、M-key 插槽、固定螺柱和可拆螺丝。高精度场景展示抬起的 SSD、金手指、防呆缺口、主控、DRAM、两颗 NAND 封装、PMIC 与固定端。

[可编辑 Blender 工程](../nvme-m2.blend) · [近景](../nvme-m2.png) · [实时 GLB](nvme-m2.glb) · [分件和面数清单](manifest.json)

## 比例与安装

- 参考常见 M.2 2280 单面模块，PCB 原始长度 80 mm、宽 22 mm。接头参考 0.5 mm 间距的 M-key 连接器。参考资料为 [Kingston NV3 规格](https://www.kingston.com/datasheets/SNV3S_en.pdf) 和 [TE M-key 连接器](https://www.te.com/en/product-1-2199119-4.html)。
- GLB 是米制、Y 向上。原点在主板插槽安装区中心，SSD 长轴向 −Z 延伸，+Y 为抬起方向。沿 +Z 将金手指插入槽口，围绕局部 X 轴放平固定。拆卸时先移开螺丝，抬起 SSD 后沿 −Z 退出。具体运动角度按设备结构确定。
- GLB 节点 `socket.002` 为插槽及触点，`standoff.002` 为主板螺柱，`retaining_screw.002` 为固定螺丝，`ssd.002` 为独立固态硬盘。实时资源使用默认放平姿势，高精度场景用斜插姿势展示。共 4,190 个三角面、约 221 KiB。
- 固定部分可挂在主板节点下，SSD 可跟随现有 `storage` 进度节点。对齐原槽和固定端后，才替换既有几何。保留现有状态、拾取和计分契约。
- 材质采用金属度、粗糙度与基础色，区分 PCB、金手指、封装、塑料和固定件。近景中的微走线、丝印及展示底板保留于源工程。

## 回退

现有 [V4.2 主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb) 和 [SSD](../../../../public/models/real-pc-v42-staging/storage.glb) 可继续作为低配工坊资源。候选的插槽接口用于结构与方向教学，实际针脚和兼容性由设备型号及资料决定。游戏内挂点、拾取与机械间隙尚待集成验收。
