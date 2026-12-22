# V35 Noctua NH-D14 散热器目录与边界

## 目录记录

`cooler-noctua-nh-d14` 是独立真实型号选项，catalog V35 起可见。它没有替换默认散热器，也没有给现有挑战修改阈值或评分公式。`getBuildParts('cooler', challenge, catalogVersion)` 会通过 `getHardwarePart` 的版本筛选，不会把 V35 ID 暴露给 V34 或更早的历史目录。

厂商规格页记录 NH-D14 已停产、六根 6 mm 热管、140 mm 与 120 mm 两个风扇、带风扇约 140 × 158 × 160 mm、无风扇深度 130 mm，以及 NSPR 161。`heightMm=160` 直接映射带风扇总高，并由既有机箱限高比较使用。

`capacityW=215` 是 PC WORLD 散热余量公式的**教学模型值**。Noctua 的 NSPR 161 不是瓦数、TDP 或可散热功耗，本目录没有将 NSPR 换算成瓦数。215 仅提供课程选件间可操作的模型差异，不能代表 NH-D14 的实测能力、推荐 CPU 功耗或热负载边界。

## 插座与安装包边界

- 本记录的自动 `sockets` 字段仅包含 `AM5`。Noctua 表示 NH-D14 自 2019 年起包含 AM4/AM5 安装部件。更早库存或二手件可能需要 NM-AM4/5 kit，游戏规则不表示具体包装批次，玩家仍需核对实物附件。
- Noctua 的 NM-i17xx-MP83 升级套件可支持使用 83 mm 安装孔距的 NH-D14 到 LGA1700，但需要另购/另备套件。当前 `CoolerPart` 没有附件选件字段，所以 LGA1700 不写入自动 `sockets`，避免评分判为可直接安装。
- Noctua 强调需另外检查主板和 CPU 限制。现有模拟只核 CPU 插座与机箱散热器高度，不表达内存前风扇偏移、DIMM 高度、VRM 散热片、显卡干涉或各主板净空。

## 官方来源

- [NH-D14 官方规格](https://www.noctua.at/en/products/nh-d14/specifications)，核对日期 2026-12-23。
- [Noctua 对 NH-D14 AM4/AM5 扣具的说明](https://www.noctua.at/en/support/faqs/how-can-i-check-if-my-noctua-cpu-cooler-already-includes-am4-5-mounting-parts)，说明该型号自 2019 年起包含 AM4/AM5 安装件。
- [NM-i17xx-MP83 官方规格](https://www.noctua.at/en/products/nm-i17xx-mp83/specifications)及[兼容说明](https://www.noctua.at/en/products/nm-i17xx-mp83)，仅适用 83 mm mounting pitch。
- [Noctua NM-i17xx-MP83 安装手册](https://noctua.at/pub/media/blfa_files/manual/noctua_nm_i17xx-MP83_manual_en_web.pdf)列出 NH-D14 (SE2011)，并要求另核散热器与主板元件的间距。

## 版本、验分与待验收

- catalog V35 在 `hardware.ts` 中增加单 ID 门控。历史 catalog 1–34 的解析不会返回该 cooler。`getBuildParts` 已通过 `getHardwarePart` 过滤，因此无单独 UI 过滤分支。
- API 内置装机构建内容与新建挑战规则标签升级到 `builtin-build-v35` / `pcw-build-v35`，回放分支仍保留 V34 exact 与旧 V19 catalog 19–33 的兼容。V35 沿用已有 `evaluateBuild` 公式，不修改计算代码。该标签主要绑定当前目录版本，不能理解为另造评分算法。
- 默认选择不变。模型外观仍可按已有观察入口使用，照片观察样件不用于目录兼容、尺寸或评分字段。
- 仅源码/文档静态修改。测试、构建、浏览器、资产 QA 与 Docker 均未运行。catalog 门控、服务端新旧回放、挑战 UI、分数、选件复位和真实主板/内存净空均待后续动态验证。
