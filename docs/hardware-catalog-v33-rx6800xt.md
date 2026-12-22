# V33 RX 6800 XT 规格与外观边界

核对日期：2026-12-22。V33 在现有硬件目录加入一款 AMD Radeon RX 6800 XT 公版参考规格。未改变默认装机选择、确定性评分公式、规则版本或服务端验分契约。

## 厂商规格与目录映射

AMD 官方产品页：[Radeon RX 6800 XT Graphics Card](https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6800-xt.html)。页面列出 16 GB GDDR6、典型板卡功耗 300 W、2×8-pin 辅助供电、267 mm 长、2.5 槽，以及最低 750 W 系统电源建议。目录字段对应为 `vramGb: 16`、`tdpW: 300`、`lengthMm: 267`、`requiredPsuW: 750` 和 `powerConnector: '8-pin'`。GPU 通用字段 `tdpW` 此处承载 AMD 的典型板卡功耗口径，并非 CPU TDP。`tier: 5` 是教学估值，不是跑分。

现有 `GpuPart.powerConnector` 只能表示接口类别，无法记录双 8-pin 数量。数量已写在型号详情与装机界面说明中。`powerCabling` 相关模型/规则不证明两个端头均存在、线缆匹配或插头已接入，仍需按具体电源和线束资料核对。集显选择仍由 `gpu-integrated` 表达，本型号保持独显显存路径；目录没有新增显存带宽字段，不从 GPU 型号或照片模型推断带宽。

新 ID `gpu-rx-6800-xt-reference` 在 `getHardwarePart` 的历史 GPU 解析入口、包括旧版提前返回路径之前执行 V33 门控。`getBuildParts('gpu', ..., catalogVersion)` 通过同一解析器筛除旧版选项。当前内置构建内容版本由 `CURRENT_HARDWARE_CATALOG_VERSION` 产生 `builtin-build-v33`。历史规则与成绩继续使用对应的原硬件目录版本。

## 实机工作台外观

标准 ATX 工作台仅在 `gpuModelId === 'gpu-rx-6800-xt-reference'` 时请求 `public/models/radeon-rx6800xt-photo-study/gpu.glb`。GLB 的 Blender 本地长轴为 X、厚度为 Y、高度为 Z；glTF Y-up 导出后保持 X 长轴、Y 高度、+Z 照片正面。工作台只按 X 轴包围范围与基础 GPU 场景模型对齐并居中，供视觉呈现使用。由于模型的代理尺寸/接口几何未通过资产 QA，不将此拟合用于机箱净空、PCIe 接触、插头位置或任何兼容性结论。

候选加载由现有隔离资源尝试机制管理。失败时保留标准显卡示意并显示重试入口；恢复后再加载专属参考。该路径不改装机选择、物理装拆进度、正式规则或得分。

照片来源、许可及修改归属见[运行资源归属说明](../public/models/radeon-rx6800xt-photo-study/ATTRIBUTION.md)和[照片样件说明](art/radeon-rx6800xt-photo-study/README.md)。复制到 public 的 GLB SHA-256 与交付件相同，为 `E9FF04EF197C29E577FCFFC66B38E033429C5B28F103204BADFDBAC45A6FAACF`。

## 尚未验收

- 未运行构建、测试、浏览器或资产 QA，暂停要求仍有效。
- GLB 需在后续确认真实载入、方向/尺度、遮挡、点选命中、失败重试及标准显卡回退。
- 2×8-pin 需要的具体线束数量、实际布线及兼容仍未纳入确定性模型。
- 模型外观、代理长度和几何不可作为显卡机械尺寸或装配验证证据。
