# Mobile Study 14 后缘排风开口候选

为 [低矮散热模组](../notebook-cooling-fit/README.md) 制作底座后缘的配套开口。原 C 面后梁和底盖内外翻边跨越排风位置。本候选分开后梁两侧并保留上方跨梁，同时让底盖的内外翻边在同一横向位置让开。沿用现有盖板格栅、螺丝位置、USB-C 四口侧梁与板端节点。原底壳和 USB-C 候选保留。

- [Blender 工程](notebook-exhaust-fit.blend) · [后缘开口与内部风道渲染](notebook-exhaust-fit.png)
- [组合 GLB](realtime-candidate/notebook-exhaust-fit.glb) · [导出清单](realtime-candidate/manifest.json)
- [底座](../notebook-base-fit/README.md) · [USB-C 侧壁](../notebook-usbc-fit/README.md) · [整机装配合同](../notebook-assembly-contract.md)

## 位置与装配

坐标沿用 C 面中心、米制 GLB，X 横向、+Y 向上、−Z 为后缘。以单位变换放置 mobile_exhaust_fit_asset，候选自带已翻转的底盖姿态，底盖外观面 Y = −23.2 mm。GLB 中的屏幕、主板和散热件由整机独立加载，渲染额外放入原低矮散热件说明出口位置。

- 排风净开口设计宽 50 mm，X = −91 至 −41 mm。中心参考 (−66,−19.5,−104.3) mm，名义竖向间距约 7.4 mm，取决于所在 Z 截面和底壳厚度。对应 45 mm 宽级散热出口。净空为设计尺寸，未作公差签核。
- 被开口占用的后缘第 5 卡扣从整机 X = −70 mm 移至 X = −98 mm，并配置 exhaust_receiver_rear_5。整机需要隐藏原 fit_receiver_rear_5 的可见网格，卡扣仍归原序号和玩法。其他卡扣、八颗螺丝及格栅保留相同的位置逻辑。
- exhaust_replacement_cover 为底盖组合根。原底盖取出动作挂到此节点，可拆螺丝和卡扣按节点名映射。exhaust_usbc_variant 带对应替换梁和既有侧口小板。采用该变体时隐藏原底盖与被替换的后梁、避免重复加载独立 USB-C 侧梁。原 C 面主体和主板继续复用。

## 局限

本轮优先补机壳出口。CPU 四点支承仍需另做主板孔位变体或独立托架。冷板接触压力、格栅进气间隙、后缘开孔和导风件的贴合公差、卡扣压入量、合盖扫掠和热性能均未知。未改游戏代码，未执行测试、构建、浏览器或验收。
