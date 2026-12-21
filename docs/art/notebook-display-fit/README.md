# Mobile Study 14 屏幕装配候选

在一个可编辑装配中复用原 LCD、摄像头电路板及左右转轴。候选包含外盖变体、内边框、两个转轴转接片、摄像头柱及密封圈、屏线尾段和两条天线尾段。采用独立 GLB，避免运行时从多个资产拼接同一外壳。

- [Blender 装配源工程](notebook-display-fit.blend) · [展开渲染](notebook-display-fit.png)
- [装配 GLB](realtime-candidate/notebook-display-fit.glb) · [导出节点与枢轴](realtime-candidate/manifest.json)
- [整机接入合同](../notebook-assembly-contract.md)

## 机械与挂载

GLB 米制。以下坐标均为已导出的显示组件参考姿态，X 横向，+Y 指向观看面，+Z 朝屏幕下方。根节点 mobile_display_fit_asset。所有固定件和活动件的父级及局部坐标见导出清单。现有 LCD 的基准中心放在 fit_display_panel_anchor，不移动已有 310 × 174 mm 显示窗口。

| 部件 | 接入坐标与处理 |
| --- | --- |
| 共轴转轴 | fit_lid_pivot 坐标为 (0, .0027, .119)，绕本地 X 轴动作。旋转侧叶片随屏幕，fit_left_hinge_base 与 fit_right_hinge_base 各自固定，保持 X = ±.108。初始值是组装参考姿态，闭合零点需按 C 面与机身姿态定义。 |
| 转接片 | 原加强座为横向 ±7.8 mm 孔对，Z 为 104.7 mm；转接片的两处叶片孔沿 Z 布置于 107.5、96.3 mm，复用原叶片和装配螺丝。现有掌托的转轴底部孔位与参考姿态仍需另配。 |
| 摄像头 | fit_camera_board_anchor 为 (0,.00315,−.0975)，镜头和板体复用，独立候选自带的局部边框已移除。后盖上沿向上加宽 7.5 mm，底边位置保留。顶框的双麦克风孔改为 X = ±17 mm，并新增从板端到前框的密封圈。 |
| eDP | fit_edp_panel_connector_anchor 为 (.04,.0035,.095)，屏端插头继续由 LCD 自带节点管理。新增尾段从原线尾延伸至 fit_edp_base_route_anchor，不把独立教学接头与 LCD 屏端座重复加载。 |
| 天线 | 上沿天线片随外盖，左右同轴沿侧边进入下方出线区域。fit_main_base_route_anchor、fit_aux_base_route_anchor 是底座延长线的对接点。左白为 MAIN、右深色为 AUX，仅作为本教学样例。主板侧可接现有 WLAN 候选的两个插头节点。 |
| LCD 去重 | 当前 GLB 已内置 LCD、摄像头和两组铰链。正式场景使用此候选时，屏幕总成中不同时加载对应的独立模型。可保留独立件供器件特写。 |

## 依赖与范围

- 用于屏线、屏幕故障、摄像头遮挡和天线连接的观察。屏幕作为整件卸下前，按现有玩法解除底座端线缆约束与两个铰链固定点。进入屏内观察后，再分离边框和所需组件。
- 静态形状提供屏幕侧定位。底座内线路、电缆随转轴铰接时的弯折与应力、孔位公差、合盖扫掠与实体碰撞仍待集成。上盖宽 324 mm，现有底座为 320 mm，候选强调内部配件对位。可回退到原独立屏幕外壳、铰链与局部特写。
- 仅进行了 Blender 资产制作、渲染和导出。未修改游戏源码，未运行构建、浏览器、测试或验收。

设计依据为 [原外盖尺寸与资料](../notebook-display-shell/README.md)、[LCD 面板](../notebook-lcd-panel/README.md)、[转轴和屏线](../notebook-display/realtime-candidate/README.md)、[摄像头板](../notebook-webcam/realtime-candidate/README.md) 和 [WLAN 双天线](../notebook-wlan/realtime-candidate/README.md)。
