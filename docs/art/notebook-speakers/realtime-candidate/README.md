# 笔记本双扬声器模组

[可编辑 Blender 工程](../notebook-speakers.blend) · [左右扬声器整体图](../notebook-speakers.png) · [扬声器及 SPK 接头近景](../speaker-connector.png) · [实时 GLB](notebook-speakers.glb) · [资源清单](manifest.json)

原创无品牌的左右声道教学组件，含椭圆振膜、柔性悬边、密封音腔、侧向出声口、橡胶减振环、固定螺丝、路由线束与主板 SPK 接头。拆装结构参考 [Dell 双扬声器与橡胶减振环维修说明](https://www.dell.com/support/manuals/en-us/dellpro-16-plus_pb16255-laptop/dellpro-16-plus_pb16255_om_a00/removing-the-speakers?guid=guid-9377b8a1-2428-46c5-b485-62f245a796f0&lang=en-us)，接头尺寸与锁扣概念参考 [JST GH 1.25 mm 系列](https://www.jst-mfg.com/product/index.php?lang=2&series=105)。外观与接口针脚均为原创教学样板。

## 尺寸与分件

- 单只扬声器主音腔约 44.5 × 22.2 × 4.4 mm，另有侧向音孔、减振安装耳。左右音腔中心距 182 mm，接口针排间距 1.25 mm。GLB 为米制，+Y 从笔记本托盘向外，+X 从左扬声器指向右扬声器，+Z 为 SPK 插头拔出方向。
- `spk_speaker_left`、`spk_speaker_right` 分别为两个音腔，配套 `spk_speaker_left_driver`、`spk_speaker_right_driver` 是振膜与悬边展示部件。两侧各有 `spk_speaker_left_grommet_1..2` 和 `spk_speaker_right_grommet_1..2`，对应两组橡胶减振支撑。
- 两侧各两枚 `spk_speaker_left_screw_1..2`、`spk_speaker_right_screw_1..2` 保留局部 Y 轴，可独立松开。实际设备可能通过卡柱或螺丝安装，左右扬声器可能作为整组替换。
- `spk_board_header` 固定于主板，`spk_speaker_plug` 可移动，`spk_plug_latch` 随插头并可模拟释放，`spk_routed_harness` 保留左右声道连线。移动插头或音腔时需同步更新线尾和走线路径。
- GLB 使用标准 PBR 表现金属驱动器件、模制外壳、橡胶减振环和线材绝缘层；实际声音及振膜运动由游戏后续表现控制。

## 游戏接入与回退

可用于无声、单边失声、连接异常和扬声器组件检查教学。应先确认接口连接及走线，再按设备维修说明移除音腔。真实接头的电气针脚、扬声器阻抗和音频性能取决于实际设备，本候选不定义这些参数。低配可继续使用原笔记本示意视图和故障状态交互。候选未接入正式工坊，安装间隙、走线和拾取待集成时核对。
