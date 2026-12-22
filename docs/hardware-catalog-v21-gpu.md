# 硬件目录 V21 显卡补充

V21 在现有目录加入 NVIDIA GeForce RTX 4070 SUPER Founders Edition 参考规格，以及 AMD Radeon RX 7800 XT 参考规格。`gpu-rtx-4070-super-fe` 与 `gpu-rx-7800-xt-reference` 在 `getHardwarePart` 的通用返回及 V1 显卡兼容返回之前统一做版本门控，因此 V1–V20 解析不到这两个 ID，V21 才可见。内置构建内容版本同步为 `builtin-build-v21`。默认装机配置、规则版本、模拟、成绩和存档结构未改。

## 规格来源与字段口径

- RTX 4070 SUPER 使用 NVIDIA Founders Edition 参考规格。12 GB GDDR6X、220 W Total Graphics Power、650 W Required System Power 和 244 mm 卡长来自 [NVIDIA RTX 4070 系列规格](https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/)。NVIDIA 指南记录 244 × 112 × 41 mm 外廓及 16-pin PCIe Gen 5 供电，可用双 PCIe 8-pin 转接器或满足指南要求的 16-pin 线缆，见 [RTX 4070 SUPER 用户指南](https://www.nvidia.com/content/geforce-gtx/GEFORCE_RTX_4070_SUPER_User_Guide_Rev1.pdf)。目录的 `powerConnector: '12VHPWR'` 是沿用现有类别枚举来代表该参考卡的 16-pin 供电类型。指南描述了 PCIe Gen 5 16-pin，但未在此处确认连接器修订；不得据此宣称其为 12V-2x6。
- RX 7800 XT 使用 AMD 发布的参考规格。16 GB GDDR6、263 W Typical Board Power、700 W Minimum PSU Recommendation、双 8-pin、267 mm 长和 2.5 槽来自 [AMD Radeon RX 7800 XT 产品页](https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html)。AMD 的系统电源建议基于其说明中的参考配置，并非保证所有系统都需要同一电源瓦数。
- `GpuPart.powerConnector` 现有字段只能表达接口类别，无法表达一个还是两个插头。RX 7800 XT 的双 8-pin 已写入型号说明，但兼容校验仍使用既有接口类别和挑战中的专用 GPU 线数量要求，不会从目录字段单独验证此型号必须接两只 8-pin。整机选卡 UI 单独呈现已明确的型号插头要求、目录接口类别和所选线束样件的接口类别/专用线数量，并提醒玩家这些目录值不能证明实际插头数量齐全或已经接线。完整逐型号插头数量校验需要后续扩展目录/兼容数据并做回归，V21 不改变该规则契约。
- `tier: 5` 是游戏内部的相对教学档位，不是 NVIDIA/AMD 跑分或跨游戏性能排名。显存、厂商功耗建议与参考卡长使用厂商字段。RX 7800 XT 的 `lengthMm` 是 AMD 参考尺寸，不能代表任意 AIB 零售卡。

## 静态边界

新增选项沿用现有供电、机箱长度和功耗估算字段。未改变默认选择或 `pcw-build-v19` 规则版本。测试、构建、浏览器和 Docker 当前暂停，因此候选仍需在恢复后做目录历史版本、供电/机箱选择和实际 UI 验收。
