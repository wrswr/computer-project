# CPU 集显规格核对

根据厂商产品规格页的 GPU Specifications / Graphics Capabilities 栏核对。

| 处理器 | integratedGraphics.name | unitCount | unitType | 官方来源 |
| --- | --- | ---: | --- | --- |
| Core i5-12400 | Intel UHD Graphics 730 | 24 | EU | [Intel 规格](https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html) |
| Core i5-13600K | Intel UHD Graphics 770 | 32 | EU | [Intel 规格](https://www.intel.com/content/www/us/en/products/sku/230493/intel-core-i513600k-processor-24m-cache-up-to-5-10-ghz/specifications.html) |
| Ryzen 5 8600G | AMD Radeon 760M | 8 | CU | [AMD 规格](https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html) |
| Ryzen 7 8700G | AMD Radeon 780M | 12 | CU | [AMD 规格](https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-7-8700g.html) |

Intel 使用 Execution Units，AMD 此处以 Graphics Core Count 列出计算单元数量。EU 与 CU 属于不同架构的计量方式，不能按数量直接比较性能。集显通常使用系统内存，实际可用量受平台配置和系统策略影响。视频输出还取决于主板接口与配置。

目录约定 `null` 表示无可用集显，字段缺省表示尚无规格资料。注意 i5-12400 与 i5-12400F 是不同型号，不能套用同一集显信息。

整机挑战当前仍通过独立显卡位的性能等级与显存要求评估桌面配置。集显信息仅用于识别与解释，不抵扣任务显卡要求，不改变配置、计分或存档。
