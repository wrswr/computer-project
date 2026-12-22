# 硬件目录 V24 内存补充

V24 新增两款 Kingston FURY Beast 零售 UDIMM，分别提供入门单条 DDR4 与大容量 DDR5 双条套装。

| 目录 ID | 型号与容量 | 标称档位 | 默认 JEDEC 档 |
| --- | --- | --- | --- |
| `memory-kingston-kf432c16bb1-16` | KF432C16BB1/16，1 × 16 GB DDR4 | XMP 2.0，3200 MT/s，16-18-18，1.35 V | DDR4-2400，CL17，1.2 V |
| `memory-kingston-kf556c40bbk2-64` | KF556C40BBK2-64，2 × 32 GB DDR5 | XMP 3.0，5600 MT/s，40-40-40，1.25 V | DDR5-4800，40-39-39，1.1 V |

来源为 Kingston 官方 [KF432C16BB1/16 数据表](https://www.kingston.com/datasheets/kf432c16bb1_16.pdf) 与 [KF556C40BBK2-64 数据表](https://www.kingston.com/dataSheets/KF556C40BBK2-64.pdf)。核对日期为 2026-12-22。第二款支持 XMP 3.0，当前 `ratedProfile` 结构只允许 `JEDEC | XMP`，因此按 XMP 记录；该 SKU 未描述为 EXPO 套装。

## 游戏字段和边界

- 容量、条数、代际与 `ratedMtps` 来自 SKU 数据表。单条 16 GB 不代表双通道，双条 64 GB 套装也仍须依主板推荐槽位安装。
- `ratedMtps` 表示套装的 XMP 标称档，数据表里 SPD 默认 JEDEC 速率另写在 `detail`。实际运行档受 CPU、主板、BIOS、DIMM 数量与配置影响，不保证自动达到 XMP。
- 游戏 `tier` 继续使用已有字段。没有同一环境的实测依据，所以它只作为教学等级。没有另造厂商性能分数，也没有改变带宽、兼容或评分公式。
- 新 ID 由 `getHardwarePart` 在历史目录返回前门控，`getBuildParts` 也按传入目录版本筛选可见选项。V1–V23 不会解析或列出 V24 内存。API 内置构建内容版本升为 `builtin-build-v24`。
- 本次没有更改规则版本、默认装机配置、既有部件 ID 或历史评分定义。新型号选项参与既有目录评分路径时会依容量/速率字段影响相应计算，这是新增内容的行为。

本次只做源码与文档静态核对，没有运行测试、构建、浏览器、Docker 或资产 QA。历史目录往返、JEDEC/XMP 展示、平台支持边界和评分回归都尚未动态验收。
