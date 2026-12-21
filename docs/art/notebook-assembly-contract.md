# PC WORLD 笔记本资产装配合同（候选）

> 目的：主力直接取用 GLB 作笔记本维修交互、整机陈列和局部器件教学。本合同基于现有 Blender 制作说明、导出清单、GLB 节点元数据和病例目录盘点。没有进行浏览器、游戏、构建、运动、碰撞或性能验收。

## 1. 机型范围与资源所有权

建议以 **PC WORLD Mobile Study 14** 作为原创视觉教学机型。机身外壳候选约 320 × 220 mm，内屏候选采用 14 英寸 16:9。现有 19 个部件目录（含独立 SO-DIMM、M.2 NVMe）、21 个 GLB 是来自多个真实设备结构资料的独立教学样件，尺寸及接口只代表各自的声明。以下的「可优先拼接」仅表示存在设计上的对应关系，完整几何与电气适配尚未完成。

| 等级 | 接入方式 | 资产 |
| --- | --- | --- |
| A — 有明确尺寸或锚点关系 | 优先作为整机外形基础，核实配合深度、方向和干涉 | C 面中框、底壳、键盘、触控板 |
| B — 主板局部原生节点 | 默认整机概览可直接使用已有简化模型，不能与详细替代件同时显示 | 主板内存、SSD、WLAN、连接器、CPU、VRM |
| C — 详细教学候选 | 适合局部放大，整机接入前需单独匹配挂点、占位、线束、接口 | 独立 SO-DIMM、M.2 2280、WLAN、散热模组、电池、RTC、扬声器、侧 I/O、DC-in、显示铰链/eDP、摄像头、电源键、LCD 层叠、屏幕外盖与内边框 |
| D — 仍缺整机基础 | 需后续建模或明确复用已有游戏模型 | 整机屏幕铰链和 A/B 壳对位、天线跨铰链与底座走线、机身各接口精确开口、装配线束、电池舱、热模组固定孔对位 |

资源位于 docs/art 下，候选 GLB 尚未进入正式 public 资源目录。统一发布由主力决定。旧笔记本示意及现有状态、存档与服务端验分规则可继续使用。模型不自行推断硬件兼容性、额定功率、帧率、温度、维修结果或分数。

## 屏幕适配装配候选

[屏幕装配候选](notebook-display-fit/README.md)是屏幕支线的组合替代资源，与下方独立件总计分开统计。它保留 LCD 显示窗口，提供改孔的摄像头边框、双铰链转接片、屏线与双天线底座接入锚点。组合 GLB 已包含原 LCD、摄像头板和转轴，屏幕场景可直接使用此候选，器件特写仍可各自加载。闭合姿态、底座转轴孔、跨转轴动态走线和游戏集成待处理。

## 底座适配装配候选

[底座装配候选](notebook-base-fit/README.md)将原 C 面、底盖和主板合并为同一坐标系下的组合替代资源。主板翻转后已有七处新支承，底盖保留八处螺丝和二十处扣位，并提供屏幕轴及 eDP、MAIN、AUX 的底座侧接入位置。该组合与独立件清单分开统计。[USB-C 侧口适配候选](notebook-usbc-fit/README.md)提供替换侧梁、四个实体开窗、独立小板和板端转接锚点，可与原底座组合。端口、底盖扣合和线束实际配合仍待集成。[电池舱适配候选](notebook-battery-fit/README.md)提供 248 × 42 mm 窄电池、五处支承、独立线端及主板锚点。原 82 mm 深电池仅适用于独立观察或其他机型。[电池线束主板端候选](notebook-battery-connector-fit/README.md)增加详细插座定位托、可拾取锁扣、导向槽与拔插锚点，接入时替换电池舱原插头、插座和线束。触控板空间、底盖凸筋、线束弯曲半径、实际固定脚和电池拆出路径待核对。[散热模组适配候选](notebook-cooling-fit/README.md)提供冷板接触面、四点固定位置、底盖进气和后部出口。[后缘排风开口候选](notebook-exhaust-fit/README.md)提供有共用让位通道的后梁和底盖翻边，并移位第 5 个后卡扣。[CPU 四点固定候选](notebook-cpu-mount-fit/README.md)提供 42 × 24 mm 孔距的主板变体、贯通孔、绝缘背托架及改位固定耳。冷板压力、热管与固定桥避让、局部高度、屏幕线束和整机运动待核。

[最终整机资源清单与冲突图](notebook-integrated-assembly-handoff.md)汇总七个首选 GLB、替换优先级、共同坐标和剩余物理未知项。[装配变换修正版](notebook-transform-fit/README.md)修复底座主板与底盖朝向、扣座、散热风扇及组合屏幕的局部单位。组合时优先使用清单中的修正版。

## 2. 坐标和节点约定

- GLB 米制（1 单位 = 1 m），+Y 为模型名义向上或朝功能表面的方向；Blender 源使用厘米数值，导出已乘 0.01，GLB 不再乘厘米缩放。
- 整机建议固定主坐标系：X 为使用者左右，+Y 为 C 面上方，−Z 为屏幕铰链后缘，+Z 为前缘；C 面中心世界原点。
- 资产局部轴不是所有部件的整机世界轴。始终通过节点局部方向、父级矩阵和目标锚点求变换。读取 GLB 精确节点名，保留原层级与局部枢轴，不用重命名或修改顶点坐标模拟拆装。
- 所有数值以当前 GLB LOD 安装姿势为准，HERO 爆炸渲染是示意。部分节点包含直接子件，移动父级时不再次叠加位移。父节点不可见时仍可用其变换；拾取采用 mesh 或明确对应部件，避免整机根抢占子部件。
- 资源包装层应接收既有 gameplay 的部件 ID、progress、selected、onPick 或对应模块状态。未知/旧档应按现有规则回退。只将分件动作映射既有状态，不扩展规则、写存档或跨病例授分。

## 3. 主要装配锚点

以下采用整机坐标或注明所属父级，单位 m。建议值来自源文件与当前 GLB 节点的静态元数据，尚未作为装配公差签核。

| 资产 | 推荐锚点/对位方式 |
| --- | --- |
| C 面 | notebook_palmrest_asset 放整机原点，+Y 朝外；structural_midframe 本地 (0,-.004,0)，下方为部件空间 |
| 底壳 | 对齐 320×220 外轮廓；保留 −Z 后缘、让本地 +Y 朝整机 −Y，可绕整机 Z 旋转 π；镜像左右螺丝序号须按真实空间匹配；Y 由实际壳体堆叠决定 |
| 键盘 | 窗口中心 (0,0,-.0405)，键帽 +Y 朝外，284×108.5 mm 对 286×109.5 mm 开口；实际键帽顶点高度与支撑底板须核对 |
| 触控板 | 窗口中心 (0,0,+.0523)，玻璃 +Y 朝外，115×70 mm 对 116.6×71.6 mm 开口；支架和螺钉组选一套，Y 取接触玻璃与承力支承的实际高度 |
| 主板 | 254×126 mm，建议按板体固定孔建立独立 anchor；不能将 +Y 原样朝向掌托外侧。部件面应朝底盖维修侧，因此需要整板翻转并重新映射固定点；芯片方向、接口出壳、螺柱匹配后才给绝对位置 |
| 主板内存 A/B | 根局部插槽位置 (-.038,.0008,+.018) 与 (+.038,.0008,+.018)，原生模块相对插槽 (0,.0018,+.0165) |
| 主板 SSD/WLAN | SSD Socket (+.089,.0008,-.0245)，WLAN Socket (-.09,.0008,+.003)，原生模块相对槽位分别 (0,.0014,+.0412)、(0,.0014,+.0162) |
| 主板冷板 | CPU 节点根局部 (-.038,.0008,-.032)，应以实际裸 die 的接触表面作为热接触锚点，风扇出风对应外壳后/侧出风口 |
| 主板连接器 | 根局部 fan (-.074,.0008,-.020)，battery (+.030,.0008,+.0563)，eDP (-.070,.0008,-.047)，keyboard (-.032,.0008,+.0562)，touchpad (+.001,.0008,+.0562)，speaker (+.054,.0008,+.0535)，io (+.1,.0008,+.012)，仅作位置语义锚点，不能假定触点匹配 |
| 铰链与屏幕 | C 面两处铰链固定座以源 x=±.108、后缘 z≈-.0945 对称布置；实际左右叶片孔位和屏幕端轴心另核。屏幕根挂到轴中心，+Y 局部法向旋转为屏幕朝向使用者的正面，不能把面板中心当轴心 |
| LCD | 310×174 mm 有效显示区域；屏幕内框以 panel 外框而非有效显示尺寸确定。eDP 应挂在底部驱动板，不与主板端相同对象复用 |
| 电池、RTC、扬声器、侧 I/O、DC-in、电源按钮、摄像头 | 按电池舱、胶垫、出声口、外壳端口、按键孔、屏幕边框独立 anchor，明确包围盒或接口端点，下节说明适配冲突；暂不填猜测的绝对位置 |

底壳与中框设计时按 Blender XY 坐标对应的 8 个 screw 点为 (-142,95.5)、(142,95.5)、(-142,9)、(142,9)、(-142,-92.5)、(142,-92.5)、(-51.5,-92.5)、(51.5,-92.5) mm。二十卡扣为后/前缘每侧 6 个，左右边各 4 个，接收座沿 X 使用 ±120、±70、±20 mm。翻转底壳后先在整机空间核对左右对应，不可只凭序号。深度及卡扣按压量未测。

## 4. 每件资产使用合同

以下链接为对应资源 GLB 和其说明文件，说明文件保留真实原始资料链接、近景、源工程及安装边界。图示结构仅可解释样件，真实操作与维修依据设备厂商指定手册。精确所有节点列于附录。

| GLB / 规格 | 局部方向/建议挂点 | 操作依赖、病例用途及已知限制 |
| --- | --- | --- |
| [底壳](notebook-base-cover/realtime-candidate/notebook-base-cover.glb) · [说明/资料](notebook-base-cover/realtime-candidate/README.md) 320×220 mm | +Y 外面、−Z 后缘，底面独立根 | base_cover、base_feet、两防脱、六拆出螺丝及 20 弹扣。枚举松螺丝→卡扣解锁→抬盖，防脱螺丝随盖；教学各内部故障的进入路径。深度、卡扣挠曲及干涉待验。 |
| [掌托/C 面](notebook-palmrest/realtime-candidate/notebook-palmrest.glb) · [说明/资料](notebook-palmrest/README.md) 320×220 mm | +Y 外面、−Z 后缘，内部 −Y | palmrest_*，承力中框、固定柱、卡扣接收座、键盘托边/背板、触控板托边、独立支架、3 颗支架螺钉等。仅在移除跨越其结构的部件线缆后释放相应模块，内部拆装从底盖侧完成；用于开壳、装配定位、键盘/触控板更换。配合深度未签核。 |
| [主板](notebook-mainboard/realtime-candidate/notebook-mainboard.glb) · [说明/资料](notebook-mainboard/README.md) 254×126 mm | +Y 功能面、X 宽，翻转后独立对位 | mobile_*；CPU BGA 与 VRM 可观察、不能作为普通拔插。板级原生内存/SSD/WLAN可用简化局部操作，接头按主板根锚定。7 个固定孔经 Blender 结构复核贯通，0 非流形边；完整干涉及真实电气未核。用于主板部件识别、供电、启动及存储诊断。 |
| [SO-DIMM](sodimm-ddr5/realtime-candidate/sodimm-ddr5.glb) · [说明/资料](sodimm-ddr5/realtime-candidate/README.md) DDR5，69.6×30 mm，262 触点双面样板 | +Y 抬起，X 长边，模块向 −Z，沿 +Z 插入并绕 X 放平 | sodimm_socket / contacts / clip_left / clip_right / module。先松两卡扣再斜抬拔出；安装斜插、压平合扣。适用 laptopMemory 与内存松动/容量/内存故障；不适用焊接 LPDDR。主板简化槽默认模块向 +Z，详细件需绕 Y 旋转 π 对齐并处理键位，不能套叠。 |
| [M.2 NVMe](m2-nvme/realtime-candidate/nvme-m2.glb) · [说明/资料](m2-nvme/realtime-candidate/README.md) 2280，22×80 mm，M-key | +Y 抬起、−Z 延伸、+Z 插入 | socket.002 / standoff.002 / retaining_screw.002 / ssd.002；先拆螺丝、抬 SSD、沿 −Z 退出，反向装入。用于存储识别、热降速/接触异常及部件拆换。主板原生 NVMe 模块向 +Z，详细资产旋转并核对槽键、固定柱，M key 外形不证明协议兼容。 |
| [Wi-Fi/BT](notebook-wlan/realtime-candidate/notebook-wlan.glb) · [说明/资料](notebook-wlan/realtime-candidate/README.md) M.2 2230 E-key，22×30 mm | +Y 抬起、−Z 延伸、+Z 插入，天线扣沿 −Y | wlan_card、socket/post、MAIN/AUX 可扣分离、固定片/螺钉；断开两天线、拆压片及螺丝、斜抬拔出；回装分别对准扣接，按实际设备标签。PC-116 无线信号掉包，networkAntenna；主板简化卡向 +Z，线尾须重做，避免强拉。 |
| [散热模组](notebook-cooling/realtime-candidate/notebook-cooling.glb) · [说明/资料](notebook-cooling/realtime-candidate/README.md) 约 150 mm 跨距，冷板 35.5×33.6 mm，51 mm 风扇壳 | +Y 抬起，−Z 排风，叶轮本地 Y | cooling_fan_housing/rotor/cable/plug、cooling_heat_sink 父节点、cold_plate/heat_pipes/fin_stack、四颗螺丝。按样板顺序松螺丝、解除风扇接头、移走组件；教散热、积尘、风扇转速/热降速，冷板尺寸不等于主板的实际四点孔距，出风、风道及螺柱待对应。 |
| [封装电池](notebook-battery/realtime-candidate/notebook-battery.glb) · [说明/资料](notebook-battery/realtime-candidate/README.md) 272×82×5.8 mm，OFFICE-4S 56Wh | +Y 抬离，长轴 X，线端 −Z，插头样板沿 +Z 拔出 | notebook_battery/harness/board_socket/plug/latch、五螺钉。进入内部维修先按机型规则处理内部供电，再拆固定取电池；PC-104 旧电池、PC-130 BMS 功率限制，battery。参考 16 英寸设备，14 英寸壳内装配与线端待核，电芯/保护板不作为普通拆件。 |
| [RTC](notebook-rtc/realtime-candidate/notebook-rtc.glb) · [说明/资料](notebook-rtc/realtime-candidate/README.md) 封装 CR2032 约 20.5 mm、两针样板 1.25 mm | +Y 离胶垫，+Z 拔插头，主板端静止 | rtc_battery/adhesive_pad/header.002/plug.002/plug_lock/harness.002；按设备规定先处理主供电再拔 RTC、移胶垫，线尾跟随。PC-113 断电日期/启动项重置；主板简化图无独立 RTC 口，是否使用此类型由训练型号决定。 |
| [圆口 DC-in](notebook-dc-in/realtime-candidate/notebook-dc-in.glb) · [说明/资料](notebook-dc-in/realtime-candidate/README.md) 7.4 mm 外插头，独立六线样板 | 外部与内部 +Z 退出，+Y 抬插孔及压片 | dcin_jack/bracket/screw/board_socket/internal_plug/lock/harness/adapter_plug/cable；外部断电→内部断线→压片→插孔。PC-105 适配器功率、PC-122 圆口接触；主板自带 USB-C 布局、无明确 DC-in 插孔，与 USB-C 供电属于不同配置选项；额定值和针脚不是几何规则。 |
| [侧 I/O](notebook-side-io/realtime-candidate/notebook-side-io.glb) · [说明/资料](notebook-side-io/realtime-candidate/README.md) 60.5×24.8 mm，USB-A/C/3.5 mm，28 触点 FFC | +Y 功能面，外口 +Z，FFC 从 −Z 进，锁扣绕 X | sideio_board/usb_a/usb_c/audio_jack/ffc_header/lock/ribbon/screw_1/2；断线与螺丝后侧向脱离外壳再抬起。可做外设失灵、接头松动、端口损坏；PC-128 可作为 PD 控制器示意（病例状态仍由规则决定）。主板 io_flex 是 20 针样板，与独立 28 针不匹配，侧口也未按此板开孔。 |
| [扬声器组](notebook-speakers/realtime-candidate/notebook-speakers.glb) · [说明/资料](notebook-speakers/realtime-candidate/README.md) 单只 44.5×22.2×4.4 mm，中心距 182 mm | +Y 抬出，X 从左到右，插头 +Z 拔出 | spk_speaker_left/right、driver、grommet、各螺钉、board_header/plug/latch/routed_harness；断主板线、解除固定后移走音腔，用于无声/单边失声/线束；主板 SPK 样板及外壳出音孔、减振间隙和实际线束未对位，阻抗等由其他数据定义。 |
| [键盘](notebook-keyboard/realtime-candidate/notebook-keyboard.glb) / [ZIF 接头](notebook-keyboard/realtime-candidate/keyboard-ffc.glb) · [说明/资料](notebook-keyboard/realtime-candidate/README.md) 284×108.5 mm，30 针 FFC | 键帽 +Y，−Z 后侧；独立 FFC +Z 拔出、锁扣绕 X | 键盘壳、membrane、keys、G 样板剪刀脚和圆顶；接头 socket/contacts/latch/ribbon。先断 FFC，再按样板支撑与固定路径移走键盘整件；单键是局部结构教学。可做不触发、按键卡住、排线松动；主板键盘口为 32 针，独立 30 针不可视作真实配对。 |
| [触控板](notebook-touchpad/realtime-candidate/notebook-touchpad.glb) · [说明/资料](notebook-touchpad/realtime-candidate/README.md) 115×70 mm，14 针 FFC | +Y 正面，−Z 后缘/排线拔出，锁扣用局部枢轴 | glass_surface/sensor_board/electrodes/click_spring/switch/support_bracket/ffc_* 与五颗螺钉；解锁排线、去固定片、取整件。触控失灵、按压无效、排线松动；主板触控板口 12 针与 14 针不匹配；C 面与触控板自带支架/螺丝存在重复，两套不叠加。 |
| [电源键/指纹](notebook-power-button/realtime-candidate/notebook-power-button.glb) · [说明/资料](notebook-power-button/realtime-candidate/README.md) 14.8×14.8 mm 键帽、12 mm 感应面、12 针 FFC | +Y 按键外面，−Y 按压，锁扣绕 X，端头沿 +Z 拔出 | powerkey_retaining_bracket/power_board/tactile_switch/return_spring/keycap/fingerprint_surface/socket/latch/flex/ffc_end/两螺丝；先断线与固定件再整件拆，局部按键操作与指纹是不同功能。用于启动按键、指纹识别异常；C 面孔 12×7.2 mm，与 14.8 mm 方键实际不配，需改板或换独立机型。 |
| [转轴](notebook-display/realtime-candidate/display-hinge.glb) / [eDP](notebook-display/realtime-candidate/edp-connector.glb) · [说明/资料](notebook-display/realtime-candidate/README.md) 25.6 mm 轴长，30 针/0.5 mm eDP | 铰链 X 转轴，eDP +Y 法向、+Z 线缆退出，锁条绕 X | base_leaf/display_leaf/shaft/各螺钉；eDP header/contacts/plug/locking_bar/microcoax_cable。断开屏线及相关天线与外部固定件后移除屏幕，屏幕总成旋转与线缆路径同步。PC-138 内屏刷新/屏线异常；LCD 内另有屏端插头，两个没有共用物理锁扣或实际线长认证。 |
| [LCD](notebook-lcd-panel/realtime-candidate/notebook-lcd-panel.glb) · [说明/资料](notebook-lcd-panel/README.md) 14″ 16:9，310×174 mm | +Y 为正面法向，X 宽，挂屏幕轴后单独定位底部驱动板 | lcd_rear_tray/edge_led_rail/光学9层/front_edge_frame/driver_board/panel_cof_flex/edp_header/plug/cable。内部薄层仅供虚拟分层观察，真实维修通常更换整体。PC-139 面板刷新异常、可补背光或黑屏示意；无光学仿真、无精确电气或刷新率模拟。外部 A/B 壳候选见下一行，实际公差待对位。 |
| [屏幕 A/B 壳](notebook-display-shell/realtime-candidate/notebook-display-shell.glb) · [说明/资料](notebook-display-shell/README.md) 324×211 mm | +Y 朝屏幕正面，+Z 为屏底，与 LCD 根共用面板中心 | 独立内边框、外盖、支撑垫、铰链加强座、eDP 导槽及屏内双天线，供 PC-138、PC-139、PC-116 观察。下机身宽 320 mm，铰链轴心、配合公差、摄像板对位及底座走线待集成。 |
| [摄像头](notebook-webcam/realtime-candidate/notebook-webcam.glb) · [说明/资料](notebook-webcam/realtime-candidate/README.md) 57.2×8.8 mm PCB，12 针 FFC | +Y 镜头前方，X 沿屏宽，+Z 拔 FFC；隐私滑片沿 X | webcam_camera_board/lens_module/microphone_left/right/cable_header/lock/flex_cable/privacy_bezel/slider/两螺钉。释放线锁后按设备结构拆出小板；可做图像遮挡、麦克风或摄像头连接异常。局部边框不等于完整显示壳，隐私滑片只示意光学遮挡。 |

现有病例 ID 与根因来自 src/content/cases-data.json。表中「可做」为后续可映射的玩法，用语不代表已实现新病例；现有 ID 仍以原状态及验分规则为准。

## 5. 必须显式处理的跨资产不匹配

1. **机型与电源拓扑**：电池参考 16 英寸独立结构、DC-in 圆口为特定训练家族，C 面和主板参考不同品牌/代际。主板自带 USB-C，圆口、独立侧 I/O、内置电源键/指纹并非必然共存。不要把不同设备的额定电压、线色、针脚、机械锁扣解释成通用兼容性。
2. **板体方向与机械锚点**：主板与 C 面使用相同的教学孔位来源，但板体需要翻转至底盖侧，左右非完全对称孔位置因此不能直接声称配套。板体原点在 PCB 中心。固定柱、螺丝长度、热模组四点固定和端口开孔仍需要统一一张真实装配图。14 英寸外壳内电池占位与主板/音腔/支架等交叠也未核定。
3. **连接器不同**：主板简化键盘口 32 针对独立 30 针，触控 12 针对独立 14 针，侧 I/O 20 针对独立 28 针；电源/风扇/音频/eDP 即使针数相似，也没有经型号及插入间隙证明。解决方法为保留原生简化视图，或单独建立详细机型的连接器替换与线端映射。
4. **三组扩展卡**：主板简化内存/M.2 卡向局部 +Z 延伸，独立详细候选向 −Z，键位几何和锚点也不同。若详细替换，隐藏原生 socket/module 等同组几何，先旋转与同轴定位，再匹配缺口和固定柱，不叠加显示。原生 SSD/WLAN 有固定端但没有完整独立天线/螺丝操作件，使用详细局部视图时切换资源所有权。
5. **按键尺寸**：独立电源键约 14.8×14.8 mm，C 面开口 12×7.2 mm，无法原样装入。选择新的 C 面开口规格或将该资源保留为独立特写。
6. **重复部件**：触控板资源包含支架及五螺钉，C 面另含三螺钉与支架；同一装配步骤选用一套结构。屏端 LCD eDP 和独立 eDP 近景也不可作为同一个同时显示的物体。摄像头带局部边框，后续全屏边框需删除重复零件。
7. **薄层示意**：LCD 彩膜、液晶与光学膜厚度及颜色仅用于观看，CPU/VRM 焊接芯片不可采用插拔式装机进度，电池封装不可拆电芯。只有样板明确有机械拆装的节点设置允许的交互。真实设备的拆换、安全步骤随型号资料变化。

## 6. 教学拆装依赖和集成门禁

以下为训练机的初始交互依赖建议，实际病例保留当前玩法状态与维修步骤。如果已有规则给出顺序或厂家手册，该顺序优先。

- 关机、断外部电源；松底盖防脱件、拆可取螺钉，按可见卡扣路径脱开底盖。按训练型号的既有规则解除内置电池供电后才处理其他内部部件。
- 电池本体：断线再解除固定。存储/内存：解除固定螺钉/弹扣后斜抬退出。WLAN：先释放两天线扣和保持件，再拔卡。风扇/散热：断风扇线、按既有顺序松固定件、整件抬出。
- RTC、侧 I/O、电源键、键盘/触控板、扬声器：释放各自线锁和约束后拆部件；排线两个端点独立更新，走向与端部保持连接；底部螺丝旋转沿各自局部轴。
- 显示总成：先断屏线/天线与相关固定，框架和屏幕一起移离；只有局部观察时才分离 LCD 光学层、摄像头滑片或铰链内部结构。
- 主板拆除依赖所有穿越线路和固定组件已释放，包括相关电池、散热、显示、I/O、输入部件。回装按依赖逆向，恢复插接、固定、合盖后才能使用既有复测入口。
- 用既有确定性规则/存档/计分、复测和回放验证交互。详细模型仅为场景表现；任何脱离、错误选择、回退或重新进入都调用原来的操作契约。
- 待用户恢复测试后，主力应依次核对单位和姿势、真实包围盒与孔/槽/线端、每步鼠键拾取、同件父子层级、半程回退、场景帧时间和低配回退、旧存档与病例隔离。当前合同不包含这些验收结果。

## 7. 导出清单与精确节点名

以下以当前磁盘上的 GLB JSON 与 manifest 元数据直接生成。节点数指 manifest 中有几何的部件，空父节点另列。三角面和体积为导出清单统计，不是浏览器 GPU 实测。由此可供主力按 exact node.name 绑定，无需猜测名称或从截图识别。

### m2-nvme / nvme-m2.glb

- 路径 [nvme-m2.glb](m2-nvme/realtime-candidate/nvme-m2.glb)；[manifest](m2-nvme/realtime-candidate/manifest.json)。4 个分件，4,190 三角面，226,632 B。
- 空父节点 `nvme_m2_asset`。
- 网格节点 `retaining_screw.002`, `socket.002`, `ssd.002`, `standoff.002`。

### notebook-base-cover / notebook-base-cover.glb

- 路径 [notebook-base-cover.glb](notebook-base-cover/realtime-candidate/notebook-base-cover.glb)；[manifest](notebook-base-cover/realtime-candidate/manifest.json)。30 个分件，19,052 三角面，945,372 B。
- 空父节点 `notebook_base_cover_asset`。
- 网格节点 `base_captive_screw_1`, `base_captive_screw_2`, `base_clip_front_1`, `base_clip_front_2`, `base_clip_front_3`, `base_clip_front_4`, `base_clip_front_5`, `base_clip_front_6`, `base_clip_left_1`, `base_clip_left_2`, `base_clip_left_3`, `base_clip_left_4`, `base_clip_rear_1`, `base_clip_rear_2`, `base_clip_rear_3`, `base_clip_rear_4`, `base_clip_rear_5`, `base_clip_rear_6`, `base_clip_right_1`, `base_clip_right_2`, `base_clip_right_3`, `base_clip_right_4`, `base_feet`, `base_cover`, `base_screw_3`, `base_screw_4`, `base_screw_5`, `base_screw_6`, `base_screw_7`, `base_screw_8`。

### notebook-battery / notebook-battery.glb

- 路径 [notebook-battery.glb](notebook-battery/realtime-candidate/notebook-battery.glb)；[manifest](notebook-battery/realtime-candidate/manifest.json)。10 个分件，9,176 三角面，436,256 B。
- 空父节点 `notebook_battery_asset`。
- 网格节点 `notebook_harness`, `notebook_battery`, `notebook_plug_latch`, `notebook_battery_plug`, `notebook_board_socket`, `notebook_screw_1`, `notebook_screw_2`, `notebook_screw_3`, `notebook_screw_4`, `notebook_screw_5`。

### notebook-cooling / notebook-cooling.glb

- 路径 [notebook-cooling.glb](notebook-cooling/realtime-candidate/notebook-cooling.glb)；[manifest](notebook-cooling/realtime-candidate/manifest.json)。11 个分件，8,732 三角面，358,196 B。
- 空父节点 `cooling_heat_sink`, `notebook_cooling_asset`。
- 网格节点 `cooling_fan_cable`, `cooling_fan_plug`, `cooling_fan_rotor`, `cooling_fan_housing`, `cooling_cold_plate`, `cooling_fin_stack`, `cooling_heat_pipes`, `cooling_screw_1`, `cooling_screw_2`, `cooling_screw_3`, `cooling_screw_4`。

### notebook-dc-in / notebook-dc-in.glb

- 路径 [notebook-dc-in.glb](notebook-dc-in/realtime-candidate/notebook-dc-in.glb)；[manifest](notebook-dc-in/realtime-candidate/manifest.json)。9 个分件，7,524 三角面，357,324 B。
- 空父节点 `notebook_dc_in_asset`。
- 网格节点 `dcin_adapter_cable`, `dcin_adapter_plug`, `dcin_board_socket`, `dcin_bracket_screw`, `dcin_dc_harness`, `dcin_internal_plug_lock`, `dcin_internal_plug`, `dcin_jack`, `dcin_mounting_bracket`。

### notebook-display / display-hinge.glb

- 路径 [display-hinge.glb](notebook-display/realtime-candidate/display-hinge.glb)；[manifest](notebook-display/realtime-candidate/manifest.json)。7 个分件，5,012 三角面，218,524 B。
- 空父节点 `display-hinge_asset`。
- 网格节点 `display-hinge_base_leaf`, `display-hinge_base_screw_left`, `display-hinge_base_screw_right`, `display-hinge_display_screw_1`, `display-hinge_display_screw_2`, `display-hinge_display_leaf`, `display-hinge_shaft`。

### notebook-display / edp-connector.glb

- 路径 [edp-connector.glb](notebook-display/realtime-candidate/edp-connector.glb)；[manifest](notebook-display/realtime-candidate/manifest.json)。5 个分件，3,348 三角面，167,388 B。
- 空父节点 `edp-connector_asset`。
- 网格节点 `edp-connector_contacts`, `edp-connector_header`, `edp-connector_locking_bar`, `edp-connector_microcoax_cable`, `edp-connector_plug`。

### notebook-keyboard / notebook-keyboard.glb

- 路径 [notebook-keyboard.glb](notebook-keyboard/realtime-candidate/notebook-keyboard.glb)；[manifest](notebook-keyboard/realtime-candidate/manifest.json)。8 个分件，18,372 三角面，1,045,628 B。
- 空父节点 `notebook-keyboard_asset`。
- 网格节点 `notebook-keyboard_backplate`, `notebook-keyboard_keys`, `notebook-keyboard_membrane`, `notebook-keyboard_sample_dome`, `notebook-keyboard_sample_keycap`, `notebook-keyboard_sample_scissor_inner`, `notebook-keyboard_sample_scissor_outer`, `notebook-keyboard_sample_switch`。

### notebook-keyboard / keyboard-ffc.glb

- 路径 [keyboard-ffc.glb](notebook-keyboard/realtime-candidate/keyboard-ffc.glb)；[manifest](notebook-keyboard/realtime-candidate/manifest.json)。4 个分件，1,972 三角面，108,972 B。
- 空父节点 `keyboard-ffc_asset`。
- 网格节点 `keyboard-ffc_contacts`, `keyboard-ffc_ribbon`, `keyboard-ffc_latch`, `keyboard-ffc_socket`。

### notebook-lcd-panel / notebook-lcd-panel.glb

- 路径 [notebook-lcd-panel.glb](notebook-lcd-panel/realtime-candidate/notebook-lcd-panel.glb)；[manifest](notebook-lcd-panel/realtime-candidate/manifest.json)。17 个分件，11,916 三角面，663,000 B。
- 空父节点 `notebook_lcd_panel_asset`。
- 网格节点 `lcd_color_filter`, `lcd_diffuser`, `lcd_edp_cable`, `lcd_edp_plug`, `lcd_edp_header`, `lcd_driver_board`, `lcd_edge_led_rail`, `lcd_front_edge_frame`, `lcd_front_polarizer`, `lcd_light_guide`, `lcd_liquid_crystal`, `lcd_panel_cof_flex`, `lcd_prism_film`, `lcd_rear_polarizer`, `lcd_rear_tray`, `lcd_reflector`, `lcd_tft_glass`。

### notebook-mainboard / notebook-mainboard.glb

- 路径 [notebook-mainboard.glb](notebook-mainboard/realtime-candidate/notebook-mainboard.glb)；[manifest](notebook-mainboard/realtime-candidate/manifest.json)。20 个分件，22,752 三角面，1,169,620 B。
- 空父节点 `notebook_mainboard_asset`。
- 网格节点 `mobile_battery_connector`, `mobile_cpu_bga_soldered`, `mobile_edp_connector`, `mobile_fan_connector`, `mobile_io_flex_connector`, `mobile_keyboard_connector`, `mobile_left_usb_c_ports`, `mobile_nvme_module`, `mobile_nvme_socket`, `mobile_pcb`, `mobile_right_usb_c_ports`, `mobile_sodimm_module_1`, `mobile_sodimm_socket_1`, `mobile_sodimm_module_2`, `mobile_sodimm_socket_2`, `mobile_speaker_connector`, `mobile_touchpad_connector`, `mobile_vrm`, `mobile_wlan_module`, `mobile_wlan_socket`。

### notebook-palmrest / notebook-palmrest.glb

- 路径 [notebook-palmrest.glb](notebook-palmrest/realtime-candidate/notebook-palmrest.glb)；[manifest](notebook-palmrest/realtime-candidate/manifest.json)。14 个分件，24,232 三角面，1,145,556 B。
- 空父节点 `notebook_palmrest_asset`。
- 网格节点 `palmrest_base_screw_bosses`, `palmrest_board_battery_mounts`, `palmrest_cover_clip_receivers`, `palmrest_bottom_cover_mating_rim`, `palmrest_hinge_reinforcement`, `palmrest_keyboard_backing_pan`, `palmrest_keyboard_seating_rails`, `palmrest_touchpad_bracket_screw_1`, `palmrest_touchpad_bracket_screw_2`, `palmrest_touchpad_bracket_screw_3`, `palmrest_removable_touchpad_bracket`, `palmrest_touchpad_support`, `palmrest_structural_midframe`, `palmrest_upper_deck`。

### notebook-power-button / notebook-power-button.glb

- 路径 [notebook-power-button.glb](notebook-power-button/realtime-candidate/notebook-power-button.glb)；[manifest](notebook-power-button/realtime-candidate/manifest.json)。12 个分件，5,372 三角面，279,400 B。
- 空父节点 `notebook_power_key_asset`。
- 网格节点 `powerkey_cable_latch`, `powerkey_board_cable_socket`, `powerkey_bracket_screw`, `powerkey_ffc_end`, `powerkey_fingerprint_flex`, `powerkey_fingerprint_surface`, `powerkey_keycap`, `powerkey_module_screw`, `powerkey_tactile_switch`, `powerkey_power_board`, `powerkey_retaining_bracket`, `powerkey_return_spring`。

### notebook-rtc / notebook-rtc.glb

- 路径 [notebook-rtc.glb](notebook-rtc/realtime-candidate/notebook-rtc.glb)；[manifest](notebook-rtc/realtime-candidate/manifest.json)。6 个分件，3,348 三角面，173,368 B。
- 空父节点 `notebook_rtc_asset`。
- 网格节点 `rtc_adhesive_pad`, `rtc_battery`, `rtc_harness.002`, `rtc_header.002`, `rtc_plug_lock`, `rtc_plug.002`。

### notebook-side-io / notebook-side-io.glb

- 路径 [notebook-side-io.glb](notebook-side-io/realtime-candidate/notebook-side-io.glb)；[manifest](notebook-side-io/realtime-candidate/manifest.json)。9 个分件，9,768 三角面，496,340 B。
- 空父节点 `notebook_side_io_asset`。
- 网格节点 `sideio_audio_jack`, `sideio_ffc_lock`, `sideio_ffc_header`, `sideio_usb_a`, `sideio_usb_c`, `sideio_board`, `sideio_ribbon`, `sideio_screw_1`, `sideio_screw_2`。

### notebook-speakers / notebook-speakers.glb

- 路径 [notebook-speakers.glb](notebook-speakers/realtime-candidate/notebook-speakers.glb)；[manifest](notebook-speakers/realtime-candidate/manifest.json)。16 个分件，9,400 三角面，406,908 B。
- 空父节点 `notebook_speakers_asset`。
- 网格节点 `spk_board_header`, `spk_routed_harness`, `spk_speaker_left_driver`, `spk_speaker_left_grommet_1`, `spk_speaker_left_grommet_2`, `spk_speaker_left`, `spk_speaker_left_screw_1`, `spk_speaker_left_screw_2`, `spk_plug_latch`, `spk_speaker_plug`, `spk_speaker_right_driver`, `spk_speaker_right_grommet_1`, `spk_speaker_right_grommet_2`, `spk_speaker_right`, `spk_speaker_right_screw_1`, `spk_speaker_right_screw_2`。

### notebook-touchpad / notebook-touchpad.glb

- 路径 [notebook-touchpad.glb](notebook-touchpad/realtime-candidate/notebook-touchpad.glb)；[manifest](notebook-touchpad/realtime-candidate/manifest.json)。14 个分件，8,770 三角面，447,408 B。
- 空父节点 `notebook_touchpad_asset`。
- 网格节点 `touchpad_bracket_screw_1`, `touchpad_bracket_screw_2`, `touchpad_bracket_screw_3`, `touchpad_click_spring`, `touchpad_click_switch`, `touchpad_ffc_ribbon`, `touchpad_glass_surface`, `touchpad_module_screw_1`, `touchpad_module_screw_2`, `touchpad_electrodes`, `touchpad_ffc_lock`, `touchpad_ffc_header`, `touchpad_sensor_board`, `touchpad_support_bracket`。

### notebook-webcam / notebook-webcam.glb

- 路径 [notebook-webcam.glb](notebook-webcam/realtime-candidate/notebook-webcam.glb)；[manifest](notebook-webcam/realtime-candidate/manifest.json)。11 个分件，8,266 三角面，375,096 B。
- 空父节点 `notebook_webcam_asset`。
- 网格节点 `webcam_cable_lock`, `webcam_cable_header`, `webcam_lens_module`, `webcam_microphone_left`, `webcam_microphone_right`, `webcam_camera_board`, `webcam_flex_cable`, `webcam_mount_screw_1`, `webcam_mount_screw_2`, `webcam_privacy_slider`, `webcam_privacy_bezel`。

### notebook-wlan / notebook-wlan.glb

- 路径 [notebook-wlan.glb](notebook-wlan/realtime-candidate/notebook-wlan.glb)；[manifest](notebook-wlan/realtime-candidate/manifest.json)。11 个分件，5,838 三角面，284,144 B。
- 空父节点 `notebook_wlan_asset`。
- 网格节点 `wlan_aux_cable`, `wlan_aux_plug`, `wlan_aux_socket`, `wlan_main_socket`, `wlan_card`, `wlan_m2_socket`, `wlan_main_cable`, `wlan_main_plug`, `wlan_mounting_post`, `wlan_retaining_bracket`, `wlan_retaining_screw`。

### sodimm-ddr5 / sodimm-ddr5.glb

- 路径 [sodimm-ddr5.glb](sodimm-ddr5/realtime-candidate/sodimm-ddr5.glb)；[manifest](sodimm-ddr5/realtime-candidate/manifest.json)。5 个分件，4,724 三角面，258,940 B。
- 空父节点 `sodimm_asset`。
- 网格节点 `sodimm_clip_left`, `sodimm_clip_right`, `sodimm_module`, `sodimm_socket`, `sodimm_socket_contacts`。

### notebook-display-shell / notebook-display-shell.glb

- [GLB](notebook-display-shell/realtime-candidate/notebook-display-shell.glb) · [manifest](notebook-display-shell/realtime-candidate/manifest.json)。8 个分件，7,692 个三角面，397,460 B。
- 空父节点 `notebook_display_shell_asset`。
- 网格节点 `lid_rear_cover`、`lid_front_bezel`、`lid_panel_supports`、`lid_hinge_left`、`lid_hinge_right`、`lid_edp_cable_guides`、`lid_antenna_left`、`lid_antenna_right`。

合计 21 个 GLB、231 个记录分件、199,456 三角面、9,961,532 B（全部候选相加，包含互斥替换件；真实场景只按需加载）。













