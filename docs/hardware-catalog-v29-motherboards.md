# 硬件目录 V29 真实主板补充

V29 加入 ASUS TUF GAMING B650M-PLUS WIFI 与 MSI PRO B650M-A WIFI 两款 AM5 DDR5 mATX 主板。

| 型号 | 内存 | 存储 | 板载显示输出 |
| --- | --- | --- | --- |
| ASUS TUF GAMING B650M-PLUS WIFI | 双通道，4 DIMM，最大 256 GB | 2 M.2，4 SATA；M.2_1 对 Ryzen 7000/9000 为 PCIe 5.0 x4、8000 为 4.0 x4；M.2_2 按 CPU 支持 4.0 x4 或 x2 | HDMI 2.1、DisplayPort 1.4，仅 CPU 带集显时输出 |
| MSI PRO B650M-A WIFI | 双通道，4 DIMM，最大 256 GB | 2 M.2，4 SATA；M.2_1 与 M.2_2 最高 PCIe 4.0 x4 | HDMI 2.1、DisplayPort，仅 CPU 带集显时输出 |

## 官方来源

- ASUS [TUF GAMING B650M-PLUS WIFI 当前规格页](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650m-plus-wifi/techspec/) 列出 CPU 支持系列、256 GB 内存上限以及按 CPU 区分的 M.2 模式。2022 年用户手册曾列 128 GB，当前目录跟随 2026-12-22 核对的最新规格页；具体内存套装仍需查看 QVL 和 BIOS 支持。
- MSI [PRO B650M-A WIFI 规格页](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification) 与 [用户手册](https://download.msi.com/archive/mnu_exe/mb/PROB650M-AWIFI.pdf)。规格页列 M.2_2 在 Ryzen 8500/8300 系列上不可用，板载输出取决于 CPU 集显。

核对日期为 2026-12-22。

## 目录建模限制

- `MotherboardPart` 能表达 AM5、mATX、DDR5、双通道、DIMM 数量/容量、M.2/SATA 数量以及是否提供 CPU 集显视频接口。未确认的网卡、无线、背板接口等不进入训练字段。
- 类型只有一个可选 `m2PcieGeneration`，无法表达多 M.2 插槽的不同来源、代际或 CPU SKU 条件。两块实板的 M.2 具体差异留在 `detail`，没有填单一代际字段。
- 当前模型不能表达 CPU BIOS 最低版本、特定 CPU 令 M.2 插槽失效、CPU 世代造成链路变化及其他通道共享条件。做特定 CPU/SSD 选型时仍需核对该板 CPU 支持列表与用户手册。
- 两款实板均未设置 `vrmCoolingEfficiencyPercent`。该值是训练参数，缺少统一测试依据时不从外观、供电相数或厂商宣传推算。
- 两个 V29 ID 在历史目录解析前门控，`getBuildParts('motherboard', ..., catalogVersion)` 根据目录版本过滤选项。默认板、兼容算法、评分公式与 `pcw-build-v19` 不变。API 内置内容版本升为 `builtin-build-v29`。

本次仅静态核对源码和官方资料，没有运行测试、构建、浏览器或 Docker。历史版本解析、主板选项显示、CPU/内存/SSD 组合与集显输出仍待动态验收。
