# V37 CORSAIR RM850x 2021 规格与装配外观边界

更新日期：2026-12-23

## 目录 SKU

V37 新增真实零售 PSU `psu-corsair-rm850x-2021-cp9020200-na`，对应 CORSAIR RM850x 2021 CP-9020200-NA。厂商产品页列出 850 W、全模组 Type 4 线材及 ATX 外形。Corsair 2021 快速指南给出的外廓为 160 × 150 × 86 mm，并列出 3 根 CPU/EPS 4+4-pin 线缆和 2 根 PCIe 6+2-pin 线缆。PCIe 每根线的分支插头不等于额外独立线缆。

来源：[Corsair RM850x CP-9020200-NA 产品页](https://www.corsair.com/us/en/p/psu/cp-9020200-na/rmx-series-rm850x-850-watt-80-plus-gold-fully-modular-atx-psu-cp-9020200-na) · [Corsair RMx 2021 快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf)

同时新增目录线束 `power-cables-corsair-rm850x-2021-cp9020200`，只匹配同 SKU 的 `corsair-rm850x-2021-cp9020200-na` 线材家族。已有规则只处理 8-pin 接口类别和独立 GPU 线缆数，不逐头确认实际插接。Type 4 名称不意味着可跨型号自行混用；本目录项只表示对应 CP-9020200-NA 训练线束。

目录的 `wattageW=850`、`connectors=['8-pin']`、`formFactor='ATX'`、`modular=true` 和唯一 `cableFamily` 分别对应厂商额定功率、规则已有接口类别、机箱外形类别及线材家族。现有负载与评分公式不变。80 PLUS Gold 认证不参与游戏分数，也不被解释为实际效率或稳定性测试。

## 主装配外观

选择精确 SKU 时，V4.2 标准资源集按需把现有 `public/models/real-pc-psu-rm850x-rear-v2/psu.glb` 装入既有 PSU 机位。其余 SKU 不会因本改动改用该样件；标准 PSU、其他 PBR 预览与资源回退保留。该资源是无品牌标识的原创 C14 后板外观研究件，参考 RM850x 2021 公开结构，但实际项目包络长 140 mm；厂商规格为 160 mm。它不是精确产品 CAD，不能用于机箱净空推断，也不证明线束已安装或物理兼容。加载失败时使用标准 PSU 外观并显示回退提示。装配进度、选件、规则、评分及存档不变。

## 版本边界与未验事项

- 当前目录提升为 V37。新增 PSU 和匹配线束仅 V37 及以后可读取，`getBuildParts` 经现有版本过滤；V36 及更早保存内容不暴露新 ID。
- API 内置构建内容与规则标签为 `builtin-build-v37` / `pcw-build-v37`。服务端 V37 回放按目录 37 复算；V36、V35、V34 等历史规则映射保留。
- 默认部件选择、兼容评分公式及客户端/服务端共用规则没有改变。
- 本轮仅做静态源码、来源和资源路径核对。测试、构建、浏览器、资产 QA 和 Docker 均未运行。目录可见性、历史回放、新 SKU 装配视觉、模型失败回退与真实间隙均待动态验收。
