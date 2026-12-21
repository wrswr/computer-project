# 笔记本主板总成教学样件

原创 PC WORLD Mobile Board Study，约 254 × 126 mm 的 14 英寸级笔记本主板教学样件。参考可维修笔记本配置及部件关系，以实际 69.6 mm 级 SO-DIMM 和 M.2 2280 / 2230 外形组织布局。板形、接口位置、电路数量和零件距离为独立设计，不是任何厂商的生产主板或维修备件图。

## 交付

- notebook-mainboard.blend：可编辑高细节 HERO 和合拢 LOD 分件。
- notebook-mainboard.png：Blender Cycles 渲染模块图，内存和 M.2 略向上展示。
- realtime-candidate/notebook-mainboard.glb：米制实时资源，带独立节点。
- realtime-candidate/manifest.json：输出节点和体积元数据。
- make_mainboard.py：复刻建模脚本，复用 cooling-power 工具。

## 节点与教学用途

GLB 节点前缀为 mobile_，CPU 封装和 VRM 供观察，不属于普通玩家可无损拔插的零件。

| 区域 | 节点后缀 |
| --- | --- |
| PCB 和固定孔 | pcb |
| 焊接处理器、供电区 | cpu_bga_soldered, vrm |
| 两条内存槽和内存 | sodimm_socket_1/2, sodimm_module_1/2 |
| NVMe 和无线网卡 | nvme_socket, nvme_module, wlan_socket, wlan_module |
| 屏线、键盘、触控板 | edp_connector, keyboard_connector, touchpad_connector |
| 电池、风扇、扬声器 | battery_connector, fan_connector, speaker_connector |
| 侧边柔性排线、USB-C | io_flex_connector, left_usb_c_ports, right_usb_c_ports |

Blender 板面法向 +Z、宽度 X；导出转换为 GLB +Y 板面法向，尺寸为米。源工程的内存及 M.2 板卡在对应插槽下分层，LOD 就位可作为交互起始姿态。安装时先沿插槽方向插入对应键位，再平放固定；具体角度和实际接口规格须以实际机型为准。CPU BGA 焊接结构不应采用台式机 CPU 拔插交互。显微触点、走线和丝印均经过教学简化，不能用作电子维修线路图。

已有 notebook-cooling、notebook-battery、notebook-display、m2-nvme、notebook-wlan、sodimm-ddr5 等素材可用作后续机型装配、近景或回退。该样板未接游戏，未修改共享源码。

## 参考

- Framework Laptop 13 Ryzen 7040 系主板配置，双 DDR5 SO-DIMM、存储和接口。https://frame.work/products/mainboard-amd-ryzen-7040-series/
- Framework DDR5 SO-DIMM 配置说明。https://knowledgebase.frame.work/what-ram-memory-is-supported-in-framework-laptop-13-ryzen-7040-series-B1M60foth
- Framework 官方维修指南，内存、SSD、风扇与主板拆换及连接关系。https://guides.frame.work/Guide/Mainboard%2BReplacement%2Bfor%2BFramework%2BLaptop%2B13/79
- Lenovo ThinkPad L14 Gen 4 说明书，笔记本内存及 M.2 拆换结构的另一参考。https://download.lenovo.com/pccbbs/mobiles_pdf/l14_l15_gen4_linux_ug.pdf#page=47

仅制作静态资产和离线摄影渲染，未执行游戏测试、构建、浏览器、QA 或发布门禁。
## 主板结构修订

- 七个 PCB 固定孔均为真实通孔，由布尔运算先开孔并随后倒角，不使用表面贴图假孔。HERO 与 LOD 的实际计算网格均有 0 条非流形边。
- 每孔中心及四个偏移 0.8 mm 的垂直射线均穿通，距中心 3.4 mm 处的对照射线均命中 PCB；共 14 个孔位实例、70 条通孔射线和 14 条板体对照射线。结构数据见 pcb-structure.json。
- SO-DIMM 槽重新分开上下壳体与弹片，实体防呆键和内存缺口相对应，合拢状态插入空间修正。
- M.2 M/E 键位分别建立实体缺口，固定端采用开口半圆，金属环以表层半环示意；SSD 支柱移入板边范围。避免把金属表层装饰视为独立承力实体。
- 表面贴片采用区域避让，防止遮盖开孔、接口和主要部件的空间。其他板级零件位置仍为教学布局，未做完整跨件碰撞或真实电气审核。

仅对 Blender 板体及固定孔执行上述结构复核；没有游戏端点选、装拆、构建或性能验收。

