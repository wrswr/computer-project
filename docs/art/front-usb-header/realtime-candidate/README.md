# 主板前置 USB 3.2 Gen 1 19 针接口候选

[可编辑 Blender 工程](../usb3-header.blend) · [接头近景](../usb3-header.png) · [实时 GLB](usb3-header.glb) · [资源清单](manifest.json)

原创无品牌教学资产，表现两排共 20 个位置其中一个缺针的主板前置 USB 接口和对应封孔插头。主板端壳体中央的导向槽和线端凸键均有真实几何。近景使用分离姿势展现两端插合面、金属针脚、封孔和双路线束。

## 依据与比例

参考 [Intel USB 3.0 Internal Connector & Cable Specification，第 17 页](https://www.intel.com/content/dam/www/public/us/en/documents/technical-specifications/usb3-internal-connector-cable-specification.pdf#page=17) 的接口外形、2 mm 针距及第 20 位缺针，以及 [ASUS 主板手册](https://dlcdnets.asus.com/pub/ASUS/mb/LGA1200/TUF_GAMING_Z590-PLUS_WIFI/E18030_TUF_GAMING_Z590-PLUS_WIFI_UM_v2_web.pdf#page=26) 的 U32G1 接口标识。样板主板端外壳约 22.85 × 7 mm，针位间距 2 mm。接口细节供结构、方向教学，电气定义和品牌型号公差由设备资料确定。

## 节点与安装方向

- GLB 使用米制，Y 向上。安装面中心为原点，X 沿针排，+Y 为插头拔出方向；导向槽位于 +Z 侧。实时资源采用已对齐的插合姿势。
- `usb3_header` 是主板固定外壳，`usb3_pins` 是 19 根导电针脚，`usb3_plug` 是可移动线端插头，`usb3_cable` 是随插头运动的线尾子节点。
- 教学时先移开插头让玩家看清缺针、封孔和导向方向，沿主板法线对齐后向 −Y 装入。型号不同的前置 USB-C Type-E、USB 2.0 等接口应依照主板标识使用相应接头。
- 实时采用标准 glTF PBR 材质，区分成型尼龙、镀层针脚、金属端子和绝缘线束。展示主板、局部丝印和微表面细节留在 Blender 源工程中。

## 接入与回退

与 [现有机箱前置 I/O 候选](../../front-io/realtime-candidate/README.md) 配套，主板固定部分挂在现有 motherboard，插头与线尾可接到前置 I/O 布线交互。实际接插件位置按当前主板安装面匹配。低配保留现在的 [主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb)、[机箱](../../../../public/models/real-pc-v42-staging/case.glb) 和 [线束](../../../../public/models/real-pc-v42-staging/powerCabling.glb)。

候选未接入正式工坊，实际插合间隙、线尾连接和操作拾取仍待验收。
