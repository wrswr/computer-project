# V31 机箱风扇规格与边界

核对日期：2026-12-22。V31 只增加可选真实型号，不调整 caseCooling 规则、挑战评分、存档或默认配置。

## 新增型号

| ID | 型号与数量 | 厂商标称规格 | 目录表示 |
| --- | --- | --- | --- |
| `case-fan-noctua-nf-a12x25-pwm` | Noctua NF-A12x25 PWM，单风扇 | 120 × 120 × 25 mm；0–2000 rpm；厂商最大风量 102.1 m³/h / 60.09 CFM；最大静压 2.34 mm H₂O；最大噪声 22.6 dB(A)；4-pin PWM | `fanSizeMm: 120`、`fanCount: 1`、`airflowCfm: 60.09`、`connector: '4-pin PWM'` |
| `case-fan-arctic-p12-pwm-pst` | ARCTIC P12 PWM PST，单风扇 | 120 × 120 × 25 mm；200–1800 rpm；厂商最大风量 95.70 m³/h / 56.30 CFM；最大静压 2.20 mm H₂O；噪声 0.3 Sone；4-pin PWM 输入及 PST 4-pin 输出插座 | `fanSizeMm: 120`、`fanCount: 1`、`airflowCfm: 56.30`、`connector: '4-pin PWM'`；PST 串接说明留在 detail |

来源：Noctua [NF-A12x25 PWM 官方规格](https://www.noctua.at/en/products/nf-a12x25-pwm/specifications)；ARCTIC [P12 PWM PST 官方单只产品规格](https://www.arctic.de/en/P12-PWM-PST/ACFAN00120A) 与[官方规格 PDF](https://www.arctic.de/media/42/84/78/1693306001/Spec_Sheet_P12_PWM_PST_EN.pdf)。

## 数值口径

- `airflowCfm` 使用各厂商列出的最大风量规格。ARCTIC 同时给出 95.70 m³/h 与 56.30 CFM；Noctua 同时给出 102.1 m³/h 与 60.09 CFM。单位没有把 m³/h 数值原样写入 CFM 字段。
- 厂商最大风量指标不是安装进机箱后的实测风量。滤网、格栅、散热器阻力、风扇曲线、安装位置与机箱压力都会改变结果。数值不能作为相同风道的实测排名。
- 转速、噪声和静压作为规格辨识资料记录在 `detail`，当前 caseCooling 模型没有对应字段，也不把这些量并入游戏分数。
- 两项都是单个风扇商品记录，`fanCount` 均为 1。ARCTIC PST 是一个风扇上的串接插座，不代表多风扇包装；Noctua 随附 PWM 分线配件也不改变风扇数量。
- `connector` 只表示 4-pin PWM 接口类别。PST 的串接、电流上限和主板风扇针脚实际负载没有被游戏模型验证。

## 版本与验收边界

- 新 ID 在 V31 前由 `getBuildHardwarePart('caseCooling', id, catalogVersion)` 隐藏；`getBuildParts('caseCooling', ..., catalogVersion)` 现在通过版本化解析筛选，旧版挑战仍只见旧目录。
- API builtin build content version 更新到 `builtin-build-v31`，硬件目录版本更新为 31。
- 本次仅做源码、来源与差异静态核对；没有运行测试、构建、浏览器或 Docker。历史目录解析、选项和装机结果仍需恢复测试后验收。
