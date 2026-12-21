# 笔记本 C 面掌托和承力中框

PC WORLD 原创 14 英寸级教学机型的 C 面/内部结构，采用约 320 × 220 mm 的机身外形，与现有 notebook-base-cover 底壳样板的外部尺寸、八处螺丝 XY 坐标及二十处卡扣分布对应。不是实际品牌备件尺寸或原厂装配图。

## 交付件

- notebook-palmrest.blend：可编辑高细节 HERO 和实时合拢 LOD 集合。
- notebook-palmrest.png：座舱上表面及实际贯通的键盘、触控板、电源键开口。
- notebook-palmrest-inside.png：翻转后的内部安装结构。
- realtime-candidate/notebook-palmrest.glb：实时分件资源。
- realtime-candidate/manifest.json：节点、三角面和体积。
- make_palmrest.py：制作脚本，复用已有 cooling-power 模型工具。

## 结构与规格

| 节点后缀（前缀 palmrest_） | 教学对象 |
| --- | --- |
| upper_deck | 铝合金外观面，键盘、触控板、电源键贯通开口 |
| structural_midframe | 承力中框，减重开口、局部加强桥 |
| bottom_cover_mating_rim | 底壳配合翻边及侧边接口让位 |
| base_screw_bosses | 八处加强螺柱与铜色螺纹嵌件 |
| cover_clip_receivers | 二十个底壳扣接接收座 |
| keyboard_seating_rails / keyboard_backing_pan | 键盘定位托边、安装耳、支撑底板及排线通道 |
| touchpad_support | 触控板托边与安装柱 |
| removable_touchpad_bracket / touchpad_bracket_screw_1..3 | 可展开拆装的触控板固定片与三颗螺丝 |
| hinge_reinforcement | 左右转轴载荷扩散件 |
| board_battery_mounts | 主板安装点、局部支撑桥与电池衬垫 |

C 面键盘开口约 286 × 109.5 mm，触控板开口约 116.6 × 71.6 mm；关联已有 284 × 108.5 mm 键盘和 115 × 70 mm 触控板样板。两者安装位置略作原创布局调整以预留边缘固定结构。铜色螺柱使用开放环状几何表示螺纹孔，未建模所有真实螺纹细节。

## 接入建议

GLB 米制，+Y 为外观面法向，X 为机身横向，−Z 为屏幕/转轴后边。模型根位于 C 面中心，内部支撑沿 −Y。接入底壳时保留同一前后方向，令两者外观法向相反，并对齐平面与孔位。C 面与中框总体是一组设备级总成，固定卡扣、拆取底壳、松螺丝及触控板支架分别关联现有交互。

与已有底壳螺丝和卡扣的 XY 坐标已在生成设计中对应，键盘和触控板外尺寸亦已留间隙；Z 向扣合深度、装配公差、整机干涉与完整板件坐标未进行游戏端验收。主板支撑点来源于 notebook-mainboard 自定义参考位置，安装姿态需在集成时结合机身方向确定。

底壳、键盘、触控板、转轴和真实主板均使用已交付候选；旧笔记本示意场景可作为低配回退。本次仅制作独立静态资源，未修改共享游戏代码。

## 资料依据

- Dell Inspiron 5420 掌托/键盘模块拆卸，体现底壳、电池、内存、存储、扬声器、风扇、支架等与 C 面总成的拆装关系。https://www.dell.com/support/resources/en-us/3dviewer/cb040145420002701b/how-to-replace-the-palm-rest-and-keyboard-on-a-inspiron-5420
- Dell Latitude 5530 掌托与机身结构拆卸。https://www.dell.com/support/resources/en-gb/3dviewer/cb050005530002701a/how-to-replace-the-palmrest-on-a-latitude-5530
- Dell Inspiron 3490 服务手册触控板固定片及螺丝结构。https://downloads.dell.com/topicspdf/inspiron-14-3490-laptop_Service-Manual_en-us.pdf#page=35
- 既有独立资产：../notebook-base-cover/realtime-candidate/README.md、../notebook-keyboard/realtime-candidate/README.md、../notebook-touchpad/realtime-candidate/README.md。

暂停测试期间，仅执行 Blender 建模、离线渲染及 GLB 导出，没有运行游戏构建、浏览器、自动化测试、QA 或发布门禁。

