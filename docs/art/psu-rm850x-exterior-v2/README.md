# ATX 模组电源后板与 C14 接口候选 V2

[同角度对比图](comparison.jpg) · [当前效果](after-rear.png) · [可编辑 Blender 工程](psu-rm850x-exterior-v2.blend) · [游戏 GLB](psu-rm850x-exterior-v2.glb) · [建模脚本](build.py) · [导出脚本](export.py)

## 改动

基于现有 PSU PBR 工程，只调整独立候选集合的交流输入和摇臂开关区域。新增 C14 入口外框、内凹接触腔、三个可辨认的插孔轮廓与内置触片，以及边框固定件。沿用原风扇格栅、模块线接口、材质和坐标，未改变部件 ID、装拆路径或标准 GLB。

## 真实参考与限制

结构参考 [Corsair RM850x 2021 官方产品页](https://www.corsair.com/ww/en/p/psu/cp-9020200-ww/rmx-series-rm850x-850-watt-80-plus-gold-fully-modular-atx-psu-ww-cp-9020200-ww)和[官方快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf#page=5)。指南给出的产品尺寸为 160 × 150 × 86 mm。项目原教学电源包络为 140 × 150 × 86 mm，候选沿用项目包络和安装坐标，因此这是受项目尺寸约束的原创外观研究件，不是 RM850x 精确复刻。产品页面和官方资料是结构参照，模型不含其品牌标识或额定规格。

C14 开孔和接触片用于外观识别，不呈现真实内部电路、供电针序或电气安全细节。禁止据此拆修真实电源。模型外观、机箱安装间隙和显卡/主板线束实际连接仍须游戏内核验。

## 文件与预算

| 项目 | V1 PSU PBR | V2 C14 后板候选 |
| --- | ---: | ---: |
| GLB 字节 | 1,616,884 | 1,432,048 |
| 三角面 | 18,138 | 19,170 |
| 顶点 | — | 29,805 |
| 网格 / 材质 / 内嵌图像 | 14 / 14 / 2 | 14 / 14 / 2 |

SHA-256 `9edaf8fc39309ab479c9caa22b2260fda1b6782d7600f2e4456b12001906232a`。

Blender Asset QA 对新增入口/开关网格执行 game profile，结果为通过，未发现 z-fighting、非流形或浮件错误。保留了少量预期的背面对层面片提示和无纹理网格 UV 重叠提示。本次未做游戏运行、构建或浏览器验收。

## 接入状态

游戏资源位于 `public/models/real-pc-psu-rm850x-rear-v2/psu.glb`，与文档 GLB SHA 一致。V4.2 整机预览默认选中 PSU 后板 V2，玩家可显式切回标准 PSU 或 PBR V1；候选走现有独立资源加载层，失败回退 V4.2 标准 `psu.glb` 并提供重试提示。使用 V4.1 回退资源集时默认保持标准 PSU，避免显示状态与实际加载资源不一致。旧 PSU PBR 候选仍留在 `public/models/real-pc-psu-pbr-candidate/psu.glb` 供对照。

候选与标准 GLB 的静态包围盒接近，三轴差异均在 1.5% 内。由于本轮未进行游戏内加载、拆装或机箱干涉验收，暂不将其视作运行时确认。

工坊可分别选择‘标准’、‘后板 V2’和‘PBR V1’，用于同机位观察。两种候选加载失败时均回退标准模型。
