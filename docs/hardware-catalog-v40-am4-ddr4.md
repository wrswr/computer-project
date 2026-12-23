# V40 AM4 / DDR4 硬件目录与兼容边界

V40 将可选平台扩展到 AM4 与 DDR4。此次新增一颗 CPU 和一块非 Wi-Fi 主板，并未更改挑战默认选件、评分公式或已有版本的规则数据。

## 新增型号

- `cpu-r5-5600g` — AMD Ryzen 5 5600G。AMD 规格列出 Zen 3、AM4、6 核/12 线程、默认 TDP 65 W、PCIe 3.0、双通道 DDR4、最高 DDR4-3200，以及 Radeon Graphics 的 7 个 graphics cores。游戏目录将 graphics cores 映射为 7 CU 教学字段，集显 tier 2 是教学估值，不是跑分。AMD 页面没有列最大内存容量，所以 `CpuPart.maxMemoryGb` 保持未定义；评估时仍按所选主板容量限制，本次配套主板的上限为 128 GB。
- `board-asus-rog-strix-b550-f-gaming` — ASUS ROG STRIX B550-F GAMING（非 Wi-Fi）。官方规格列 AM4、ATX、DDR4 双通道、4 个 DIMM、最大 128 GB、2 个 M.2 和 6 个 SATA 6 Gb/s 端口。主板视频输出为 DisplayPort 1.2 和 HDMI 2.1，只有装有可用集显的处理器才能输出画面。

## 连接与边界

- 5600G 规格为 PCIe 3.0。尽管主板对部分 Ryzen 处理器标出 PCIe 4.0，5600G 组合下 CPU 侧显卡与 M.2_1 链路受处理器 PCIe 3.0 能力限制。目录的 `m2PcieGeneration: 3` 是该 V40 组合的教学上限，并非对该主板搭配所有 CPU 的描述。
- ASUS 列出 M.2_1 支持 PCIe 4.0 x4/SATA 模式，M.2_2 支持 PCIe 3.0 x4/SATA 模式。填入 M.2_2 后 SATA6G_5 和 SATA6G_6 会禁用。现有字段只表示 SATA 1–4 端口共享，无法准确编码 SATA 5/6，因此不设置 `m2Slot2DisablesSataPorts`，仅在型号说明中告知限制。不能据此把本板与原有虚构 SATA_2 共享训练题混为一谈。
- ASUS CPU 支持表列 Ryzen 5 5600G 自 BIOS 1401 起验证。规则不会检测主板当前 BIOS，也不会保证任意库存主板无需更新即可启动。装机前应核对实物 BIOS 版本与 ASUS 支持表。
- 型号与 CPU/主板基本插槽、内存代际和上限可被现有兼容逻辑表达。QVL、内存训练、每个 M.2 的协议模式、SATA6G_5/6 禁用、GPU/SSD 分别的协商链路速度及 BIOS 版本没有完整模拟。

## 版本兼容

硬件目录当前版本升为 V40。两个新 ID 在 `getHardwarePart` 的历史读取中门控，并因此从历史 `getBuildParts` 选项中排除。API 当前规则标签为 `pcw-build-v40`、内置内容标签为 `builtin-build-v40`。V39 及更早回放仍通过记录的目录版本读取原目录；V40 不覆盖旧规则字段或历史结果。未改变默认配置和评分公式。

## 官方来源

- [AMD Ryzen 5 5600G 规格](https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html)
- [ASUS ROG STRIX B550-F GAMING 规格](https://rog.asus.com/motherboards/rog-strix/rog-strix-b550-f-gaming-model/spec/)
- [ASUS ROG STRIX B550-F GAMING CPU 支持表](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b550-f-gaming-model/helpdesk_cpu/)

本次只完成源码与文档静态核对。没有运行构建、游戏测试、浏览器、资产 QA 或 Docker。组合可见性、集显输出、旧目录回放和 SATA/M.2 实际反馈仍待恢复测试后验收。
