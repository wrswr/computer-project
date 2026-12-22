# 硬件目录 V25 机械硬盘补充

V25 新增 Seagate BarraCuda ST2000DM008 3.5 英寸 SATA 机械硬盘，容量 2 TB。

厂商 [BarraCuda 3.5-inch 数据表](https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/barracuda-3-5/3-5-barracudaDS2131-1-2302-AMER-en_US.pdf) 列出 ST2000DM008 为 SATA 6 Gb/s、7200 RPM、256 MB 多段缓存，最高持续数据率（外圈读取）220 MB/s。型号产品手册也列 2 TB、7200 RPM、SATA 传输速率与 256 MB 缓存。目录 `capacityGb=2000`、`readSpeedMb=220` 使用厂商标称口径，并标记 `readSpeedBasis='manufacturer-sequential'`。未录入写入速率。

## 使用边界

- `StoragePart` 目前没有介质类型、盘片转速、缓存或机身外形字段。RPM、256 MB 缓存与 3.5 英寸形态保留在 `detail` 文本中，没有扩充字段来假装游戏可计算这些数据。
- `readSpeedMb=220` 是厂商规格表中的最高持续顺序读取数据率（OD read），不能当成 SATA 链路 6 Gb/s 上限，也不能预测游戏加载时间、随机 I/O 或持续写入性能。
- 当前分类只能记为 SATA。3.5 英寸安装位、SATA 数据线与 SATA 电源线需求写入说明，已有字段不验证机箱托架或实际接线。
- 新 ID `storage-seagate-barracuda-st2000dm008` 在 `getHardwarePart` 中仅对 V25 及以上目录可见。`getBuildParts('storage', ..., catalogVersion)` 同步应用历史版本过滤，避免旧挑战的候选列表出现 V25 选项。
- 默认存储、既有目录 ID、评分公式与 `pcw-build-v19` 未变。API 内置内容版本更新为 `builtin-build-v25`。

本次仅做源码、来源与 diff 静态核对。测试、构建、浏览器和 Docker 仍暂停，旧版本存档读取、候选 UI 与游戏加载场景尚未动态验收。
