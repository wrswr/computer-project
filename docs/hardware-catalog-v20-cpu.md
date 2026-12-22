# 硬件目录 V20 CPU 增补

V20 新增两款可选桌面处理器。V20 是目录版本，构建模拟规则版本保持 `pcw-build-v19`，因为本次没有改变规则。

| 型号 | 目录中的官方规格字段 | 教学性能档 |
|---|---|---|
| AMD Ryzen 7 7700 | AM5、8 核 16 线程、65 W 默认 TDP、双通道 DDR5、最高内存容量 128 GB、2 CU Radeon Graphics | Tier 4，估值，不是实测 |
| Intel Core i7-13700K | LGA1700、8P+8E 共 16 核 24 线程、125 W Processor Base Power、DDR4/DDR5、最高内存容量 192 GB、32 EU UHD Graphics 770 | Tier 5，估值，不是实测 |

- AMD 官方规格来源 <https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html>
- Intel 官方规格来源 <https://www.intel.com/content/www/us/en/products/sku/230500/intel-core-i7-13700k-processor-30m-cache-up-to-5-40-ghz/specifications.html>

新增 ID 仅在 V20 及以后可由版本化目录查询。V1–V19 构建结果继续使用其原目录视图和原选择 ID。默认装机配置没有改动。CPU 内存带宽教学上限按公开内存规格设置，XMP/档案及平台差异仍按现有简化模型处理。

本次只做静态源码核对。没有运行测试、构建、浏览器、Docker 或资产 QA。后续需验收新 CPU 的选择器呈现、AM5/LGA1700 兼容路径、集显与独显路径、服务端排位验分及历史 V19 回放复算。
