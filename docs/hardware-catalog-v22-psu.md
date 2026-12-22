# 硬件目录 V22 电源补充

V22 新增两款可识别的 CORSAIR 桌面 ATX 电源，以及各自独立的原配线束目录项：

- `psu-corsair-cv650-cp9020236` / `power-cables-corsair-cv650-cp9020236`：CV650，SKU CP-9020236-NA，650 W、80 PLUS Bronze、固定线材、ATX12V v2.31；官网列机身长 125 mm，+12 V 为 52 A / 624 W。原配资料列一根 PCIe 6+2-pin 线缆并带两个 6+2-pin 端头。
- `psu-corsair-rm750x-2021-cp9020199` / `power-cables-corsair-rm750x-2021-cp9020199`：2021 RM750x，SKU CP-9020199-NA，750 W、80 PLUS Gold、全模组 Type 4 线材、ATX12V v2.4 / EPS12V v2.92，机身 160 × 150 × 86 mm。2021 系列指南列两根 PCIe 6+2-pin 线缆与两根 CPU/EPS 4+4-pin 线缆。

来源分别为厂商 [CV650 产品与规格页](https://www.corsair.com/us/en/p/psu/cp-9020236-na/cv-series-cv650-650-watt-80-plus-bronze-certified-psu-cp-9020236-na)、厂商 [RM750x 2021 SKU 规格页](https://www.corsair.com/us/en/p/psu/cp-9020199-na/rmx-series-rm750x-750-watt-80-plus-gold-fully-modular-atx-psu-cp-9020199-na) 与 [RMx 2021 快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf)。CV650 页面能直接确认 125 mm 长度但本目录类型没有尺寸字段，另外两个外廓轴未录入；未按 ATX 通用尺寸推断。

## 兼容与教学边界

- `connectors` 只表示现有模拟可核对的接口类别。CV650 和 RM750x 都在目录中列 `8-pin`，并没有用此字段表示插头数量。线束详细说明记载厂商列出的电缆与端头数量。
- 为避免把 PCW 教学线束当成 CORSAIR 产品原配线，新增两个独立 `cableFamily` 与匹配的练习目录条目。CV650 对应固定线束，RM750x 对应 2021 Type 4 模组线束。模拟可以按现有线束家族、接口类别、专用线缆数与接触完整度字段评估，但仍不会验证逐个端头的真实接插或模块化 PSU 端引脚电气兼容。
- `80 PLUS Bronze/Gold`、ATX 版本、尺寸、线束构成和认证均只作产品规格说明。`PsuPart` 没有这些分立字段，因此未新增类型字段；也未把效率等级推导为游戏效率分数。
- V22 没有改变功耗、供电、评分或服务器验分规则，`BUILD_RULES_VERSION` 仍为 `pcw-build-v19`。默认 PSU 和默认线束保持原样。

## 目录版本与验收

电源与匹配线束 ID 在 `getHardwarePart` / `getBuildHardwarePart` 旧版本查找返回之前门控，V1–V21 无法解析 V22 IDs。`getBuildParts` 增加可选 `catalogVersion` 参数，旧版本过滤上述新增 PSU 和线束选项；不传版本时仍显示当前目录。API 内置内容版本升级为 `builtin-build-v22`。

本次仅静态修改和对规格原始来源的核对。由于用户暂停测试、构建、浏览器与 Docker，历史目录往返、选项列表、装机兼容/功耗场景和 UI 均未执行动态验收。
