# ATX / EPS 主板供电候选

[可编辑 Blender 工程](../board-power.blend) · [ATX 24 针近景](../atx24.png) · [CPU/EPS 近景](../eps8.png) · [资源清单](manifest.json)

两组资产分别表现主板 ATX 24 针与 CPU/EPS 4+4 插头。近景保留双排触点、正方与削角键位、插头锁扣和绝缘导线。实时版导出的是低面数集合，保留开口、触点和可动节点，线束到插头处以短线尾收束。资产无品牌。

| GLB | 主板端节点 | 可移动节点 |
| --- | --- | --- |
| [atx24.glb](atx24.glb) | `board_header`、`board_contacts` | `plug_main` 及其子节点 `latch_main` |
| [eps8.glb](eps8.glb) | `board_header`、`board_contacts` | `plug_main`、`plug_aux`，各自带相应锁扣子节点 |

## 比例、材质与接线

- 按 4.2 mm 样板间距建模。GLB 单位为米，+Y 垂直主板并朝拔出方向，X 沿针排，卡扣朝 +Z。原点在主板安装面中心。默认位置是两组插头各自坐入对应插座的位置。
- 插头的移动原点位于各自配合面，沿 +Y 拔出。锁扣有各自的局部支点，随插头一起移动，可围绕本地 X 轴演示按压，再沿同轴提起插头。锁扣按压角和安全距离由接入时按实际面板空间确定。
- 实时材质用 glTF 基础色、金属度和粗糙度区分尼龙壳体、镀层触点和导线绝缘层。近景用的程序化表面细节和 PCB 展示底板留在 Blender 工程。
- 建议先在独立查看区接入。进入工坊后，把主板端节点挂到现有 `motherboard`，插头节点跟随 `powerCabling` 的现有运动。对齐主板开口、锁扣方向和线束末端，再替换原局部几何。当前候选无接头级存档、判分或独立拾取契约。
- 低配回退保留工坊现有 [V4.2 主板](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb) 和 [单件线束](../../../../public/models/real-pc-v42-staging/powerCabling.glb)，无需加载本目录的额外资源。

## 参考与范围

外观参考双排壳体、间距和卡扣方向。教学模型的键位是配对示意，用于展示如何辨认防呆形状，不提供电气针脚定义或型号兼容承诺。EPS 与显卡辅助供电的键位和用途应按设备说明区分。 [Molex 双排壳体工程图](https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/555/5557/039012080_sd.pdf#page=1) · [Intel ATX 设计指南的 CPU 供电说明](https://cultists.network/wp-content/uploads/2022/03/ATX_Version_3.0-1.pdf#page=18)

工坊挂点、锁扣运动、线尾对位及可拾取性仍待集成验收。
