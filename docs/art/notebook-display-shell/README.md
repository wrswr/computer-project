# 14 英寸笔记本屏幕外盖与内边框

PC WORLD Mobile Study 14 的原创屏幕外壳候选。按现有 LCD 模型 318 × 185 mm 的后托盘和 310 × 174 mm 的显示区设计，外形 324 × 211 mm，内腔名义宽 320.2 mm，边框具有显示窗口、一个摄像头孔、两个麦克风孔和内侧卡爪。尺寸取自项目样板和建模设计，不作为品牌机器的备件规格。

- [Blender 源工程](notebook-display-shell.blend) 包含展开的 HERO 和合拢的 LOD，可编辑造型与材质。
- [展开渲染](notebook-display-shell.png) 展示内边框、后盖、线缆出口和铰链加强位。
- [GLB 模型](realtime-candidate/notebook-display-shell.glb) · [节点清单](realtime-candidate/manifest.json)

## 接入锚点

GLB 单位为米，屏幕正面方向为本地 +Y，X 沿屏宽，+Z 指向屏幕下缘。根节点 notebook_display_shell_asset 与原 LCD 资产采用相同面板中心。屏幕根旋转到机身轴心时，应使用单独的合页层级。

| 节点 / 对象 | 局部定位与用途 |
| --- | --- |
| lid_rear_cover | A 面金属后盖。包括有线缆/铰链让位的外围翻边。 |
| lid_front_bezel | B 面内边框，节点平面距 LCD 原点 +7.9 mm（Y）。卡爪随边框，拆除时沿局部 +Y 分离。 |
| lid_panel_supports | LCD 先与外盖根节点同原点对齐。后托盘及限位垫以其底面关系定位，导入后还需核对四角、部件厚度与卡扣。 |
| lid_hinge_left、lid_hinge_right | 两侧后盖加强片，中心 X 为 ±108 mm、Z 为 +104.7 mm。坐标用于对位加强座，实际铰链轴心及孔距需另配。 |
| lid_edp_cable_guides | 下缘 X = +40 mm 的屏线槽，对应 LCD 样板屏端接头所在列。 |
| lid_antenna_left、lid_antenna_right | 两条屏内天线片与同轴线段，从上缘沿两侧通至下缘铰链开口。机身内余段及 WLAN 端另用资产。 |
| 前框摄像头窗口 | 中心 X = 0，Z = −94.6 mm。沿孔对准独立镜头，隐藏摄像头候选自带的局部边框；麦克风有效声路待布置。 |

建议用于 PC-138 屏线异常、PC-139 面板故障和 PC-116 天线线路观察。游戏可以从边框、屏线和 LCD 整件三个操作对象展示结构依赖。具体机型的屏幕和无线部件维修流程以厂商手册为准。LCD 薄层仅作局部教学。该资产的后盖比现有 320 mm 下机身宽 4 mm，两侧各有 2 mm 的名义差值。合盖边齐、卡扣配合、铰链固定孔、摄像板和线缆弯折空间待集成核对。没有定义真实电气连接或射频性能。

## 参考

- Dell Vostro 3491 服务手册展示内边框和后盖的分体与扣合方式。[拆除边框](https://www.dell.com/support/manuals/en-lk/vostro-14-3491-laptop/vostro_3491_sm/removing-the-display-bezel?guid=guid-41280bf2-7352-4b15-b011-d1bec57649c1&lang=en-us)
- Dell Inspiron 3490 服务手册图示后盖内侧沿边缘的天线走线。[后盖与天线总成](https://downloads.dell.com/topicspdf/inspiron-14-3490-laptop_Service-Manual_en-us.pdf#page=72)
- [项目 LCD 尺寸与分件](../notebook-lcd-panel/README.md) · [项目铰链及 eDP 资产](../notebook-display/realtime-candidate/README.md)

仅进行离线建模、渲染和导出。游戏集成、构建、浏览器及验收保持暂停。
