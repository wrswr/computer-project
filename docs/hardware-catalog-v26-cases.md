# 硬件目录 V26 机箱补充

V26 增加两款不同结构的 ATX 中塔机箱。兼容字段记录厂商列出的基线限制，条件依赖写在各型号说明中。

| 型号 | 主板 / 电源 | GPU 与 CPU 散热限制 | 风扇与外廓 |
| --- | --- | --- | --- |
| CORSAIR 4000D AIRFLOW `CC-9011200-WW` | ATX、Micro-ATX、Mini-ITX；ATX PSU，最长 220 mm | GPU 最长 360 mm；CPU 散热器最高 170 mm | 前 3×120 或 2×140，顶 2×120/140，后 1×120；外廓 453×230×466 mm |
| Fractal Design North TG `FD-C-NOR1C-01` | ATX、Micro-ATX、Mini-ITX；ATX PSU。一个 HDD 托架时 PSU 最长 255 mm，两个托架时 155 mm | 前置风扇时 GPU 最长 355 mm；装 360 mm 前置散热排时 300 mm；CPU 散热器最高 170 mm | 前 3×120 或 2×140，顶 2×120/140，后 1×120；外廓 447×215×469 mm |

来源分别为 CORSAIR [4000D AIRFLOW 型号页](https://www.corsair.com/us/en/p/pc-case/cc-9011200-ww/4000d-airflow-tempered-glass-mid-tower-atx-case-cc-9011200-ww) 与 [4000D 系列快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_4000D_4000D_Airflow_QSG_AB.pdf)，Fractal Design [North TG 型号页](https://www.fractal-design.com/products/cases/north-series/north/north-charcoal-black/) 与 [North 产品规格表](https://assets.fractal-design.com/files/uxzbxy2o/production/23a01a08f4b1cecd7b3efda20f85d8dcee09d891.pdf)。核对日期为 2026-12-22。

## 兼容与字段边界

- `formFactors`、`psuFormFactors`、`gpuClearanceMm`、`coolerClearanceMm` 和风扇尺寸/安装位复用当前 `CasePart` 字段。机箱外廓与容量据厂商规格记入字段；未扩展规则模型。
- 4000D 的散热排与风扇会改变 GPU 可用长度，顶部散热排支持还受内存高度影响。North TG 前置 360 mm 散热排使 GPU 上限从 355 mm 降为 300 mm。此处把适用条件保留在 `detail`，现有单一 GPU 限长字段只记风扇基线值。
- North TG 的电源长度取决于 HDD 托架位置。现有 `CasePart` 没有 PSU 长度字段，255 mm/155 mm 条件写在 `detail`，模拟器不能据此自动判定 PSU 长度兼容。
- North 的侧置风扇支架仅属于 Mesh 版本，故未作为 North TG 安装位记录。风扇安装位数是规格上限，120 mm 与 140 mm 选择属于替代配置，不是可以同时相加安装的数量。
- 两个 V26 ID 在 `getHardwarePart` 中由目录版本门控，`getBuildParts('case', ..., catalogVersion)` 同步过滤。默认配置、兼容算法、评分公式与 `pcw-build-v19` 未改，API 内置内容版本为 `builtin-build-v26`。

本次只做源码和规格说明静态核对。按要求没有运行测试、构建、浏览器或 Docker。历史存档、机箱选择 UI、装配空间冲突与风扇/散热排组合场景尚未动态验收。
