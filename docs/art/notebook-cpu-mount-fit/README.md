# Mobile Study 14 CPU 四点散热固定候选

基于 [现有笔记本主板](../notebook-mainboard/README.md) 和 [冷板适配](../notebook-cooling-fit/README.md)。原散热模组四个示意点落在处理器封装投影内，因此将孔移到封装两侧，同时提供同轴固定耳、绝缘背托架和独立螺丝。候选 PCB 延续原板形、七个机身固定孔及可拆内存、SSD、网卡。原 PCB 和散热资产保留。

- [Blender 源工程](notebook-cpu-mount-fit.blend) · [冷板与固定点近景](notebook-cpu-mount-fit.png)
- [GLB 分件](realtime-candidate/notebook-cpu-mount-fit.glb) · [导出清单](realtime-candidate/manifest.json)
- [整机装配合同](../notebook-assembly-contract.md)

## 孔位和接触面

GLB 米制，按整机原点直接挂载，+Y 朝 C 面，−Z 朝转轴。主板中心平面 Y = −13.1 mm，冷板与裸芯的名义接触面 Y = −17.45 mm。

| 顺序 | 整机孔轴 X、Z（mm） | 板局部孔轴 X、Z（mm） |
| --- | --- | --- |
| 1 | 17，−42 | −17，−20 |
| 2 | 59，−42 | −59，−20 |
| 3 | 59，−66 | −59，−44 |
| 4 | 17，−66 | −17，−44 |

新增四处 3.0 mm 贯通孔，名义孔距 42 × 24 mm。CPU 封装投影约 X = 20～56 mm，孔缘横向名义余量约 1.5 mm。此余量只针对封装外形。板面小元件沿新增孔规划区域避让，实际布线和叠层需另行设计。

- cpu_mount_pcb_variant 是已翻转和定位的整块替换 PCB，其部件空节点以 cpu_mount_mobile_ 开头。替换底座 fit_mainboard_release 下原主板模型时，将该变体保持在既定根坐标。原七颗底座固定螺丝继续沿用原操作锚点。
- cpu_mount_insulated_backing 为主板背面绝缘托架和四个贯通螺套，固定于主板侧。cpu_mount_coldplate_retainer 和 cpu_mount_captive_screws 按冷板拆装状态一起移动，其中螺丝可单独松开。cpu_mount_axis_1..4 是对应的孔轴定位点。
- 冷板继续从原低矮散热模组加载，隐藏该模组旧的四组条件式支柱、固定耳与螺丝网格。原散热片、风扇、风道和热路径保留。近景图引用原冷板用于说明接触关系。
- 工坊可用四点对角逐步收紧的教学动画，真实扭矩和顺序以具体设备要求为准。简化套筒和弹簧座用于机械识别，几何不提供真实压力或可靠性结论。

孔边至铜层、绝缘边界、热管与固定桥的垂向避让、冷板平面度、导热材料厚度、弹簧压缩和底盖间隙仍待整机核对。本轮只制作资产并更新文档，未改共享游戏代码，未运行测试、构建、浏览器或验收。
