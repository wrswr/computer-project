# V39 Samsung 990 PRO 1TB 无散热片版

日期：2026-12-23

## 目录项与来源

新增 `storage-samsung-990-pro-1tb`，对应 Samsung 990 PRO 1 TB SKU `MZ-V9P1T0B/AM`。Samsung 官方产品页列出 1 TB、PCIe 4.0 NVMe M.2 和最高 7,450 MB/s 顺序读取、6,900 MB/s 顺序写入。Samsung 990 PRO 数据表将 1 TB 型号代码列为 `MZ-V9P1T0BW` 与 `MZ-V9P1T0B/AM`，规格为 PCIe 4.0 x4、NVMe 2.0、M.2 2280、最高 80 × 22 × 2.3 mm、1 GB LPDDR4 DRAM；对应的是不带散热片的 990 PRO。带散热片型号是独立产品及数据表。

目录映射使用 `interface: 'M.2 NVMe'`、`capacityGb: 1000`、`pcieGeneration: 4` 与 `readSpeedBasis: 'manufacturer-sequential'`。现有类型没有 NVMe 版本、写入速度或 DRAM 字段，相关规格仅放在说明中，没有扩充规则 schema。`readSpeedMb: 7450` 继续走既有装机教学输入和评分公式，不把厂商峰值解释为实际游戏加载速度、随机 I/O 或当前系统吞吐。三星数据表说明测试配置及固件/系统会影响实际表现。

## 版本边界

- `HardwareCatalogVersion` 与当前目录为 V39。
- `getHardwarePart('storage', 'storage-samsung-990-pro-1tb', catalogVersion)` 在 V1–V38 返回 `undefined`；V39 起可见。`getBuildParts('storage', ..., catalogVersion)` 沿用该目录解析过滤。
- 内置构建内容标签和服务端规则/目录兼容标签更新为 `builtin-build-v39` 与 `pcw-build-v39`。服务端新增 V39 到目录版本的回放映射，既有 V38 和更早的明确映射保留。版本标签记录目录/复算契约，评分公式没有改变。
- 本机旧结果若缺少显式 `hardwareCatalogVersion`，`builtin-build-vN` 与 `-hwN` 后缀解析现在支持多位版本号；已有显式目录版本优先。
- 默认选件未变。未修改装机挑战内容、兼容规则或分数公式。

## 来源

- [Samsung Business US · 990 PRO 1 TB MZ-V9P1T0B/AM](https://www.samsung.com/us/business/memory-storage/nvme-ssd/990-pro-pcie-4-0-nvme-ssd-1tb-sku-mz-v9p1t0b-am/)
- [Samsung 990 PRO 数据表 Rev. 1.0](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_Datasheet_Rev.1.0_10129514072296.pdf)
- [Samsung 990 PRO with Heatsink 独立数据表](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_with_Heatsink_Datasheet_Rev.1.0_10129597010591.pdf)

仅完成来源核对、源码与文档静态审阅。未运行测试、构建、浏览器、资产 QA 或 Docker。目录选项呈现、V1–V38 历史回放、新 V39 服务端复算和实际游戏读数仍需获准后验收。
