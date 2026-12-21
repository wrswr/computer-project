# 笔记本 LCD 面板分层样板

原创通用 14 英寸、16:9 边缘背光 TFT-LCD 教学资产。有效显示区域约 310 × 174 mm，由 14 英寸对角线和宽高比推算；外壳及底部电路的布局为教学样件。并非特定型号备件尺寸。

## 文件

- notebook-lcd-panel.blend：可编辑分层源文件，HERO 为展开摄影陈列，LOD 为合拢状态的独立分件。
- notebook-lcd-panel.png：Blender Cycles 离线渲染。
- realtime-candidate/notebook-lcd-panel.glb：供游戏后续接入的低面数分件。
- realtime-candidate/manifest.json：节点、三角面和资源体积。
- make_lcd.py：可复刻的建模脚本，复用原有 cooling-power 制作工具。

## 观察顺序

| 节点后缀（前缀 lcd_） | 观察对象 |
| --- | --- |
| rear_tray / edge_led_rail | 背部金属托盘、边缘 LED 灯条及出光方向 |
| reflector / light_guide | 反射膜、导光板 |
| diffuser / prism_film | 扩散膜、增亮膜 |
| rear_polarizer / tft_glass | 后偏光片、TFT 阵列玻璃 |
| liquid_crystal / color_filter | 液晶层及彩膜玻璃 |
| front_polarizer / front_edge_frame | 前偏光片、边缘固定框 |
| driver_board / panel_cof_flex | 底部驱动 PCB、玻璃绑定软膜电路 |
| edp_header / edp_plug / edp_cable | 屏端 30 针样式微同轴连接器、插头及线束 |

GLB 使用米制、+Y 向上转换、X 为屏幕宽度，Blender 源的 +Z 为屏幕正面。导出后对应 +Y 为正面法向；可整体旋转挂载至笔记本竖立屏幕。各薄层有独立几何，适合沿正面法向执行查看动画。驱动板、插头、线束保留层级。首图彩膜边缘为放大的 RGB 子像素示意，TFT 边缘为放大走线示意；它们只存在于 Hero，并不代表真实像素尺寸和完整电路。玻璃、光学膜和液晶层的着色及厚度为可视化教学示意，未进行光学透射仿真。

维修玩法可观察背光是否开启、屏线是否就位、面板图像是否异常。内部光学层、玻璃和液晶一般作为面板整体处理；分层仅供虚拟观察。实际电气接口、连接器位置和维修更换方式取决于型号。已有 notebook-display 铰链与屏线资产可作为低配回退。尚未接游戏，不修改共享源码。

## 结构参考

- BOE Varitronix TFT-LCD 结构，双偏光片、TFT 与彩膜玻璃、液晶层及背光组件。https://boevxusa.com/tft-lcd/
- TOPPAN Electronics 彩色滤光片与黑矩阵示意。https://www.toppan.com/en/electronics/profile/library/pdf/TOPPAN_Electronics_ENG.pdf?ver=202311#page=8
- FUJIFILM LCD 光学膜与背光层叠示意。https://www.natureasia.com/en/advertising/PDF/tech-forum/01/FUJIFILM.pdf#page=7
- I-PEX CABLINE-VS 0.5 mm 间距微同轴连接器，包括 30 针选项。https://www.i-pex.com/product/cabline-vs

本候选仅做静态资产制作、离线出图和资源导出。按当前暂停验收要求，未运行游戏、构建、浏览器、测试或 QA。
