# Mobile Study 14 最终装配资源清单与冲突图

适用于主力接入原创笔记本维修工坊。以底座 C 面为整机基准。本清单来自已导出 GLB 的节点、父级和变换元数据，以及资产源码和装配合同。坐标对照属于静态盘点，没有运行游戏、转轴运动、碰撞、性能、浏览器、构建或验收。已确定的导出变换问题由独立修正版处理。第 3 节保留原始数据作为诊断与集成依据，使用旧资产时会重现这些阻断。

## 1. 最终装配资源与替换优先级

首选装配包由下列七个 GLB 组成，磁盘文件总计 7,341,604 B（约 7.34 MB）。这是资源交接版本，整机可动状态与物理配合待确认。按下表的接入顺序继承部件状态。独立原件可用于单件特写或对应分组回退。USB-C 已包含在排风壳体变体中。

| 资产 / 文件字节 | 根节点 | 保留、替换及挂载 |
| --- | --- | --- |
| [底座](notebook-transform-fit/realtime-candidate/notebook-base-fit-transforms.glb) · 3,123,720 B | mobile_base_fit_asset | 整机基准。保留 notebook_palmrest_asset、fit_mounting_anchors、七颗 fit_mainboard_fasteners 及 C 面固定结构。保持 fit_mainboard_release 作为原操作语义锚点。 |
| [屏幕](notebook-transform-fit/realtime-candidate/notebook-display-fit-transforms.glb) · 1,565,668 B | mobile_display_fit_asset | 对齐 fit_lid_pivot 与 fit_display_axis_center_anchor。叶片和屏幕随 pivot 绕本地 X，固定座随底座。修正版已修复固定端、活动叶片、内置 LCD 与摄像板的单位。 |
| [四孔主板](notebook-cpu-mount-fit/realtime-candidate/notebook-cpu-mount-fit.glb) · 1,174,444 B | mobile_cpu_mount_fit_asset | 以整机根为父级，cpu_mount_pcb_variant 的翻转、平移和缩放已在 GLB 内。隐藏原 notebook_mainboard_asset，保留底座七颗板螺丝独立操作。cpu_mount_insulated_backing 随主板，cpu_mount_coldplate_retainer 随冷板。完整节点名见该资产清单，使用 cpu_mount_mobile_ 前缀。 |
| [散热](notebook-transform-fit/realtime-candidate/notebook-cooling-fit-transforms.glb) · 306,924 B | mobile_cooling_fit_asset | 挂整机根。保留 fit_cooling_cold_plate、fit_cooling_heat_pipes、fit_cooling_fin_stack、风扇和风道。使用四孔主板时隐藏原 fit_cooling_mount_1..4、fit_cooling_screw_1..4，以及 Fixed spring ear return、Open spring screw ear、Stamped cold-plate arm 各自的 4 个网格变体。修正版已调整风扇朝向。 |
| [排风开口及 USB-C 壳](notebook-exhaust-fit/realtime-candidate/notebook-exhaust-fit.glb) · 507,284 B | mobile_exhaust_fit_asset | exhaust_replacement_cover 接管底盖动作，保留其已导出的整机位姿。隐藏原底座 fit_base_cover_release 下旧几何和旧操作热点，隐藏 palmrest_bottom_cover_mating_rim。直接用 exhaust_usbc_variant 的四口，并用本候选的开口接散热风道。用替换壳的新 rear_5 扣座替代修正版底座同号扣座，其他十九处保留。 |
| [窄电池](notebook-battery-fit/realtime-candidate/notebook-battery-fit.glb) · 443,048 B | mobile_battery_fit_asset | 整机根挂载。保留 fit_narrow_battery_pack、fit_battery_bay、fit_battery_mount_ears 和五颗螺丝。固定结构留在底座，拆电池时安装耳随封装。 |
| [电池主板端](notebook-battery-connector-fit/realtime-candidate/notebook-battery-connector-fit.glb) · 220,516 B | mobile_battery_connector_fit_asset | 接管插头、锁扣、插座与线束，替换 fit_battery_board_socket、fit_battery_line_plug 子树、fit_battery_line_harness 及主板简化电池口网格。固定插座归主板，导向槽归底座，束带可释放，插头和线在断开后随电池。 |

单用 [USB-C 侧梁](notebook-usbc-fit/realtime-candidate/notebook-usbc-fit.glb) 可作为局部分件或排风变体的回退。采用它时保留独立原底盖，并保留机身后缘原状。两个侧梁候选不可叠放。

### 接入顺序

| 顺序 | 启用组合 | 必须同时处理的旧节点与回退 |
| --- | --- | --- |
| 1. 确立机身与底盖 | 底座修正版作为唯一整机根。挂排风壳体、四口 USB-C 和替换底盖。 | 隐藏原盖几何与原后梁，拆装控制交给替换盖。启用新后缘第 5 扣座，保留其余 19 处。若回退至底座修正版自带底盖，恢复原后梁和第 5 扣座，关闭排风壳体整组。 |
| 2. 安装主板和散热 | 四孔主板先定位，绝缘背托随主板；再加冷板、风扇、热管和鳍片。 | 隐藏底座内置板几何及热点，七颗机身固定螺丝仍由底座控制。用新四点固定组取代旧散热装饰耳和螺丝。回退必须把主板和对应固定件成组替换。 |
| 3. 接 USB-C 与电池 | USB-C 随排风壳体；挂窄电池和独立主板端托座。 | 不重复加载独立侧梁，端口按世界 X 绑定。隐藏电池舱内原线束与插头、原板示意电池口；保留电池座与五颗螺丝。若回退电池线束，则恢复电池舱对应子树，同步关闭详细线束及它的交互热点。 |
| 4. 安装显示总成 | 用屏幕修正版，以轴心对齐底座两侧固定点，先处理父子依赖再定义闭合角。 | LCD、摄像头、双天线及铰链由屏幕总成持有。主板/屏幕两端走线是静态片段，待配跨轴段。独立 LCD 与铰链只用于单件查看。 |

每个逻辑拆装件在同一组装中只有一个可见几何与可操作入口。隐藏旧网格时同步移除旧热点，保留原玩法 ID 和进度映射。已定位的子组重新挂父级时保留世界位姿。玩家进度与故障状态继续由既有接口管理。

## 2. 共用坐标与节点依赖

GLB 单位为米。整机 X 左右、+Y 朝 C 面、−Z 朝后缘。表中为毫米及静态基准。四孔主板、排风壳体、窄电池和详细电池线束共用整机原点。不可按文件名猜单位，也不要把定位好的子件再平移一次。

| 连接处 | 共同基准 / 操作绑定 |
| --- | --- |
| CPU | cpu_mount_die_plane 与 fit_cooling_cpu_contact_anchor 同为 (38,−17.45,−54)。四个孔的 X 为 17、59，Z 为 −42、−66。孔轴共享 Y，接触压力另计。 |
| 主板 | 新版 cpu_mount_pcb_variant 以旋转后的状态位于 (0,−13.1,−22)。如为旧 fit_mainboard_release 挂载子项，保留世界变换。其坐标已经在整机中定位。 |
| 风道 | 进气中心 (−66,−21.4,−68)。fit_cooling_rear_exhaust_anchor 与 exhaust_opening_center 同为 (−66,−19.5,−104.3)，壳体让位 X = −91 … −41。 |
| USB-C | 壳口中心 X = ±157.4、Y = −14.5，Z = −60 / −39。主板端对位基准 X = ±126.05、Y = −16.4。四孔主板翻转后原名字 left/right 对应相反的整机 X，按世界侧换映射。 |
| 电池 | cpu_mount_mobile_battery_connector 与 battery_dock_board_footprint_anchor 同为 (−30,−13.9,34.3)。插头就位 (−30,−16.6,39.2)，释放目标 Z = +45.2。束带在 Z≈50.7，电池出线在 Z≈54.3。 |
| 盖体与铰链 | 底盖外平面 Y = −23.2，整机轴锚点 (0,−3.8,−103)。显示 GLB 内轴心 (0,2.7,119)。仅在参考姿态同方向时，平移显示根 (0,−6.5,−222) 可使中心重合，实际开盖角需另定义。 |

```mermaid
flowchart LR
  Deck["底座 C 面与支承"] --> Cover["替换底盖和后梁"]
  Deck --> PCB["四孔主板变体"]
  PCB --> Backplate["绝缘背托架"]
  Backplate --> Plate["冷板与四点固定耳"]
  Plate --> Fins["热管及鳍片"]
  Fins --> Exhaust["共用后缘排风开口"]
  Cover --> Exhaust
  PCB --> USB["USB-C 接口与侧梁"]
  Cover --> USB
  PCB --> Socket["电池板端插座"]
  Deck --> Guide["束带和线束导向"]
  Socket --> Harness["活动插头与线束"]
  Guide --> Harness
  Harness --> Battery["窄电池"]
  Deck --> Axis["底座转轴固定端"]
  Axis --> Lid["屏幕、eDP 和双天线"]
```

## 3. 原始冲突与剩余空间

下表区分元数据已能确定的方向或数值冲突，以及仍需整机确认的实体间隙。[变换修正版](notebook-transform-fit/README.md)已处理原始导出的方向和单位问题。表中仍待核对的实体配合继续适用。

| 位置 | 静态结论 | 接入动作 |
| --- | --- | --- |
| 原版主板方向 | 底座生成脚本设定过主板翻转，但底座 GLB 的 notebook_mainboard_asset 没有旋转。旧 CPU 节点为 (−38,−12.3,−54)，旧电池口为 (+30,−12.3,34.3)，位于详细模组锚点的另一侧。四孔主板变体已有正确翻转，锚点闭合。 | 首选四孔新板时隐藏底座内置板；修正版内置板也已正确翻转，可用于原装演示。父级重挂保留世界位姿。板固定螺丝和托架继续按原流程绑定，螺柱接触高度待确认。 |
| 原版底盖扣座及左右映射 | 原底座 GLB 的 notebook_base_cover_asset 没有翻转。旧 fit_receiver_rear_2 为 (−70,−29.1,−102.1)，替换后这里的卡扣已移。新的 exhaust_base_clip_rear_5 位于 (−98,−22.4,−104.7)，新扣座为 (−98,−17.3,−102.1)。原 rear_5 在 +70 mm，不能只按尾号删一个节点。 | 使用修正版的 20 个扣座。装排风壳时仅把修正版 fit_receiver_rear_5 替换成 exhaust_receiver_rear_5，实际扣件压入和行程待核。 |
| 原版风扇进气方向 | fit_cooling_fan_housing 出口 GLB 里没有预定翻转，比例为 (.86,.52,.74)。叶轮沿其局部 +Y 偏移 4 mm，当前朝向主板；底盖进气位于 −Y。 | 改用已翻转的散热 GLB，运行时不再附加同向半周。保持后退方向 −Z，在相同坐标复核风扇支耳、接头方向和出口高度。之后只让叶轮围绕自身轴旋转。 |
| 冷板与四点拧紧 | 四孔锚点与芯片名义接触平面已对齐，未核实 CPU 周边元件高度、热管与金属桥空间、基板受力或冷板压力。 | 使用新托架，抑制旧固定件；按整机姿态复核热管扫掠和底盖空间。展示固定顺序，避免从网格位移推导真实扭矩或压力。 |
| 排风配套 | 45 mm 级风道和 50 mm 壳体让位同中心，横向理论余量合计约 5 mm。名义进气面距底盖外平面 1.8 mm，格栅、胶垫和筋位会消耗此空间。 | 使用联动壳体，检查格栅高度、后唇、压缩垫及显示线束交叉。尺寸对齐不能代替实际风量或干涉结果。 |
| USB-C | 排风壳体已内含同款 USB-C 侧梁。延长件只对接板上的端口示意坐标，不能证明插件、外周净空或电气规范。 | 禁用独立重复侧梁；维持外口与板端按世界 X 分配。核对插头探入空间、底盖扣合和与邻近螺丝的间隔。 |
| 电池接头 | 四孔主板的负 X 电池口与详细托座同中心。插座下缘到外盖名义面约 3.25 mm，尚未扣除内筋。详细线束静态根分开，未绑定拆装形变。 | 选一个插座及一条线束。核对 +Z 释放到 +45.2 mm 是否会挤入导向区，并检查底盖、束带、触控板支架及扬声器线。插头先解锁，再移除电池。 |
| 原版屏幕固定端比例 | display-fit 的 fit_left_display-hinge_base_screw_left 节点导出局部平移为 (−1.1,0.2,−1.43) m，独立 donor 对应值为 (−.011,.002,−.0143) m，固定端祖先未提供 0.01 缩放。轴节点本身仍在正确毫米级。 | 使用显示修正版。固定端、活动叶片、LCD 和摄像板已在各自子树处理。保持整机等比例，另核对底座孔位、闭合姿态和跨铰链 eDP/天线路径。 |

### 尚待确认的实体配合

| 装配界面 | 已知设计基准 | 缺少的物理信息 |
| --- | --- | --- |
| 主板、冷板、固定桥 | 四孔 42 × 24 mm，冷板与裸芯名义接触面 Y = −17.45 mm。 | 背托架与中框的实际支承、孔缘与 PCB 铜层空间、弹簧压缩、冷板接触压力、热管和固定桥的最小间隙、底盖螺丝头净空。 |
| 底盖、卡扣、风扇与排风 | 排风缺口 50 mm，风道约 45 mm。进气位置与外盖基准面的名义差 1.8 mm。 | 底盖加强筋与格栅实际开孔截面、卡扣压入量和行程、后缘密封压缩、风扇到格栅的最小净空、线束避让与实际风量。 |
| USB-C 侧口 | 四口有开窗和板侧定位，端口替换规则已定。 | 插头可用探入深度、侧梁和底盖间隙、主板端连接器机械及电气映射、线束过弯与固定。 |
| 电池与主板插头 | 窄电池已定位，插座下缘至底盖外平面名义差约 3.25 mm，插头沿 +Z 示意取出。 | 插座固定脚、插拔啮合量、底盖筋与触控板真实占位、束带打开行程、线束最小弯折空间、电池拆出路径和螺柱压紧量。 |
| 屏幕与底座 | 轴心位置已定义，上盖 324 mm，底座 320 mm。 | 底座叶片孔距与轴端限位、闭合扫掠与侧边台阶、eDP 和双天线跨轴布线、摄像头密封压缩和麦克风声路。 |

键盘、触控板、扬声器及其他外围器件仍为可选独立资产。底座只包含它们的预留开口、托边或语义锚点。整机没有足够依据宣称这些资产已按同一机型的真实尺寸完成配套。装配数量和字节数属于静态资源记录，碰撞、运动与性能均待恢复验收后处理。

## 4. 操作依赖与交付边界

1. 底盖依赖外部供电已解除，先松 8 处固定件，再解除周边卡扣。可拆螺丝、两颗防脱螺丝和底盖移动仍使用既有状态。
2. 电池板端解锁后可拔插头和释放线束约束，才允许移走电池。主板以断开相关线缆、散热件和七颗固定件为拆除前提。
3. 四颗散热螺丝和风扇线释放后，用同一散热移动组带走冷板、固定耳、热管和鳍片。后缘壳体开口留在机身。
4. 屏幕移除依赖底座侧转轴和屏线/天线释放。屏幕轴只驱动屏幕叶片及壳体，底座固定端留在机身。
5. 确定性病例、成绩、回放、存档与规则由既有入口维护。几何候选只提供位置、动作和反馈。

已提供独立变换修正版，原资源均保留。恢复验收后核对各机械间隙以及实际操作路径。

来源与各资产尺度详见 [整机装配合同](notebook-assembly-contract.md)、[底座适配说明](notebook-base-fit/README.md)、[屏幕适配说明](notebook-display-fit/README.md)、[CPU 固定](notebook-cpu-mount-fit/README.md)、[排风壳](notebook-exhaust-fit/README.md) 和 [电池主板端](notebook-battery-connector-fit/README.md)。
