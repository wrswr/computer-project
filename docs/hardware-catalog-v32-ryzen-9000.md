# V32 Ryzen 9000 CPU 规格与兼容边界

核对日期：2026-12-22。V32 扩充 CPU 目录，不改变建造规则、历史评分、服务端验分或默认配置。

| 目录 ID | 型号 | 厂商规格 | 目录教学字段 |
| --- | --- | --- | --- |
| `cpu-r5-9600x` | AMD Ryzen 5 9600X | Zen 5、AM5、6 核 12 线程、默认 TDP 65 W；双通道 DDR5；最大容量 256 GB；Radeon Graphics 2 CU | tier 4 为教学等级；2×1R/2×2R 最高 DDR5-5600，4×1R/4×2R 最高 DDR5-3600 |
| `cpu-r7-9700x` | AMD Ryzen 7 9700X | Zen 5、AM5、8 核 16 线程、默认 TDP 65 W；双通道 DDR5；最大容量 256 GB；Radeon Graphics 2 CU | tier 5 为教学等级；2×1R/2×2R 最高 DDR5-5600，4×1R/4×2R 最高 DDR5-3600 |

来源为 AMD 官方产品页：[Ryzen 5 9600X](https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html) 与 [Ryzen 7 9700X](https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html)。

## 兼容与建模边界

- 两款 CPU 都是 AM5 和 DDR5，规格中列双通道。官方最高内存速率取决于 rank 与 DIMM 数量，条数增加时最高速率降低，已在说明内写出；当前内存带宽教学模拟按其已有二 DIMM 简化模式运行，不模拟四条内存配置。
- AMD 将集显型号写为 Radeon Graphics，图形核心数为 2。目录标识为 Radeon Graphics / 2 CU。没有把它解释成可独立替代高性能独显的性能结论。
- AM5/B650 支持清单不表示每块主板出厂 BIOS 都支持 Ryzen 9000。可能需要更新 BIOS，当前兼容算法不核验最低 BIOS 版本或升级路径。
- `tier` 是项目内教学分档，非独立跑分或游戏性能测量。
- 两款 CPU 的双 DIMM 速率上限录入带宽模型，集显教学等级设为 1，与现有 2 CU Radeon Graphics 教学档一致。实际性能需按具体负载测量。
- 新 ID 在 V32 前由 `getHardwarePart` 过滤，并由 `getBuildParts('cpu', ..., catalogVersion)` 的目录解析结果过滤。API 内置构建内容版本更新为 `builtin-build-v32`。
- 本次仅静态核对源码、官方规格与 diff。CPU 选项显示、旧目录读取、BIOS 兼容提示及服务端验分仍未动态验收。
