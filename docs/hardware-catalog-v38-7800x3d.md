# V38：Ryzen 7 7800X3D 与 L3 / 3D V-Cache 教学对照

日期：2026-12-23

## 新目录项

`cpu-r7-7800x3d` 为 AMD Ryzen 7 7800X3D。AMD 官方规格页列出 AM5、Zen 4、8 核 16 线程、默认 TDP 120 W、L3 96 MB、双通道 DDR5、Radeon Graphics 2 CU，并明确标注 AMD 3D V-Cache 技术。当前目录把其教学 `tier` 设为 5，保持与 Ryzen 7 9700X 相同的分级，避免用 L3 容量伪装成确定的性能排序。

V38 `CpuPart` 新增可选 `l3CacheMb` 与 `l3CacheDesign` 作为规格展示字段。7800X3D 标为 96 MB / `3d-v-cache`；9700X 标为 32 MB / `standard`。它们只被 UI 用于说明缓存架构差异，仿真、相容性分数及评分公式没有读取这些字段。缓存受益取决于具体游戏/应用、数据访问模式和平台状态，不从容量推导固定帧率提升。

7800X3D 目录项使用 AMD 规格页上的 128 GB 最大容量、两通道，双 DIMM 配置最高 DDR5-5200、四 DIMM 配置最高 DDR5-3600。实际主板支持、BIOS 版本、DIMM 数量/Rank 与内存训练可能限制可用配置。

## 版本与历史回放

- `HardwareCatalogVersion` 与当前目录升级到 38。
- `getHardwarePart('cpu', 'cpu-r7-7800x3d', catalogVersion)` 仅在 V38 及以后可返回新选项；V1–V37 的旧回放不会解析到新 CPU。
- API 当前内置标签升级为 `builtin-build-v38`，规则标签升级为 `pcw-build-v38`。服务端精确映射 V38，并保留原 V37、V36、V35、V34 及现有较早版本分派。
- 默认 CPU、兼容性规则和评分计算没有改动。

## UI

整机挑战读数区展示所选 CPU 的官方 L3 容量和架构类型。7800X3D 说明 3D V-Cache 与 9700X 常规 L3 的区别，明确不按缓存加分且收益不是固定 FPS。规格链接落在 AMD 官方产品页。

## 来源与静态边界

[AMD Ryzen 7 7800X3D 官方规格页](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800X3D.html)

仅完成源码与文档静态核对。没有运行单元测试、构建、浏览器、资产 QA 或 Docker；目录显示、旧版回放与官方规格对照仍需获准后的动态验收。
