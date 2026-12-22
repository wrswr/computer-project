# 硬件目录 V23 散热器补充

V23 加入两款有官方产品页的塔式风冷散热器，保留原有随盒散热器和教学塔式散热器不变。

| 目录 ID | 产品与定位 | 官方可核规格 | 游戏字段边界 |
| --- | --- | --- | --- |
| `cooler-deepcool-ak400-r-ak400-bknnmn-g-1` | DeepCool AK400 单塔，SKU `R-AK400-BKNNMN-G-1` | AM5 / AM4、LGA1851 / LGA1700 等扣具平台；四根热管、一个 120 mm 风扇；整机外廓 127 × 97 × 155 mm。官网说明采用随附金属安装支架进行多平台安装。 | `sockets` 只录 AM5、LGA1700，`heightMm=155` 取厂商高度；`capacityW=190` 是游戏兼容教学估值。 |
| `cooler-deepcool-ak620-r-ak620-bknnmt-g` | DeepCool AK620 双塔双风扇，SKU `R-AK620-BKNNMT-G` | AM5 / AM4、LGA1851 / LGA1700 等扣具平台；六根热管、两个 120 mm 风扇；整机外廓 129 × 138 × 160 mm；官网列内存净空 43 mm，单风扇配置 59 mm。官网说明随附全金属安装支架。 | `sockets` 只录 AM5、LGA1700，`heightMm=160` 取厂商高度；`capacityW=245` 是游戏兼容教学估值。 |

型号规格以厂商 [AK400 产品页](https://deepcool.com/products/Cooling/cpuaircoolers/AK400-Performance-CPU-Cooler-1851-1700-AM5/2024/15222.shtml) 和 [AK620 产品页](https://global.deepcool.com/products/Cooling/cpuaircoolers/AK620-High-Performance-CPU-Cooler-1851-1700-AM5/2024/13067.shtml) 为准。核对时间为 2026-12-22。AK620 的内存净空数字仅作型号说明，目录当前没有 RAM 高度和方向字段，兼容模拟不会自动校验该间距。

## 教学与兼容边界

- 两个新增 `capacityW` 数字是 PC WORLD 的确定性兼容练习输入，不是 DeepCool 发布的 TDP 额定值，也不代表温度、噪声或散热实测。AK400 页面提到的厂商热耗散描述没有映射为游戏能力数值。
- 插槽字段仅表达当前目录能筛选的 AM5 与 LGA1700 扣具兼容。实际安装须使用对应包装内的扣具，确认主板、机箱限高、内存、显卡与周边净空。当前模型不表达冷板/内存干涉、散热膏状态及安装压力。
- V23 只新增两个目录条目并复用既有比较模型。原 `cooler-stock`、`cooler-tower`、默认选件、评分公式与 `pcw-build-v19` 均未更改。新教学估值会参与既有能力比值计算，因此玩家选择新部件时可能得到不同的兼容结果，这是内容选件差异，不是规则版本改动。
- `getHardwarePart` 在历史版本返回前门控 V23 ID，`getBuildParts('cooler', ..., catalogVersion)` 同步过滤。目录版本小于 23 的存档不可解析这两个 ID，当前目录不传版本时可见。
- API 内置内容版本升至 `builtin-build-v23`，用于让客户端读取到更新后的目录内容。

本次只做源码和文档静态核对。按用户要求，没有运行测试、构建、浏览器、Docker 或资产 QA。版本迁移、旧档读取、页面显示、装机兼容边界与评分回归尚未动态验收。
