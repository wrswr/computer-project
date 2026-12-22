# 语义观察节点

资源为 `motherboard-semantic.glb`，与整体 LOD 使用同一原点、米制单位和 glTF 轴向。按导出的 node.name 匹配，前缀均为 `msi-b650m-`。

| 后缀 | 观察区域 |
| --- | --- |
| cpu-socket-am5 | AM5 插座、压框、固定机构 |
| dimm-1 … dimm-4 | 四个 DDR5 插槽，按模型从左至右编号 |
| dimm-details | 内存槽附近文字 |
| pcie-e1 / pcie-e2 / pcie-e3 | PCIe 插槽 |
| m2-1 / m2-2 | M.2 插槽及固定件，M2_1 包含散热片 |
| vrm-left / vrm-upper / vrm-components | 左侧、上侧散热块与供电元件 |
| chipset | 芯片组散热块 |
| rear-io | 后置接口组 |
| power-atx / power-cpu | 主板与 CPU 供电接口 |
| fan-headers / sata / usb-headers | 风扇、SATA、前置 USB 接口组 |
| front-headers | 前面板及其他排针 |
| rtc-battery / pcb / board-details | CMOS 电池、PCB、其余板载元件 |

每组包含多个材质 primitive，拾取子网格时沿父节点查找语义名称。组内细件已经合批，不能单独拆卸。PCB 位于元件下方，拾取可能被前方结构遮挡。编号用于观察映射，不能假定与主板丝印的通道顺序一致。

预算为 90,408 三角面、25 网格、16 材质、74 primitive，约 4.71 MB。74 是全部可见且单渲染通道时的绘制上界估计，阴影等额外通道另计。SHA-256 为 `dcbd58acadcf0e74bdbed75ffc5c0fe8ec6a76907d81344c83b56d43bb2e3672`。

源工程与来源见 `docs/art/msi-pro-b650m-a-wifi/`，导出脚本为 `export_semantic.py`。接口及焊盘布局为教学近似，未验证游戏内拾取、帧率或机械装配。整体 LOD 与默认 ATX 资源保持独立。
