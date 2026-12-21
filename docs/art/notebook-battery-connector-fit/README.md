# Mobile Study 14 电池线束主板端定位候选

沿用 [电池舱变体](../notebook-battery-fit/README.md) 的八线插头、板侧插座和锁扣，并接续 [底座](../notebook-base-fit/README.md) 及 [四孔主板变体](../notebook-cpu-mount-fit/README.md) 的电池位置。本次新增折边定位托座、绝缘垫、独立线束导向、束带和拔插定位点。继续使用现有电池外壳及舱位。

- [Blender 工程](notebook-battery-connector-fit.blend) · [主板端近景](notebook-battery-connector-fit.png)
- [GLB 分件](realtime-candidate/notebook-battery-connector-fit.glb) · [导出清单](realtime-candidate/manifest.json)
- [更新后的整机装配合同](../notebook-assembly-contract.md)

## 对位与拆装

GLB 米制，机身 C 面中心为原点，+Y 朝 C 面，−Z 朝转轴。mobile_battery_connector_fit_asset 挂底座根时使用单位变换。下表为整机坐标，单位 mm。

| 对象 | 几何与对应状态 |
| --- | --- |
| battery_dock_board_socket、battery_dock_socket_cradle | 名义锚点 (−30,−13.9,34.3)，与现有主板口示意中心对齐。两侧定位脚夹持插座，后端横梁保留插口方向空间。板侧托座的实际固定方法由整机设计确定。 |
| battery_dock_line_plug、battery_dock_plug_latch | 就位 (−30,−16.6,39.2)，松开锁扣后沿局部 +Z 移出，示意退出坐标 Z = 45.2。张开角、插拔阻力和触点啮合深度均待核。 |
| battery_dock_chassis_guide、battery_dock_service_strap | 导向槽中心 (−28.15,−16.15,50.7)，底座侧固定。释放束带后可将线束移出导向槽。 |
| battery_dock_harness | 两端沿电池舱既有线位衔接。电池出线位 (−27,−16.2,54.3)，导向槽上的线缆为就位形态。移动时按插头、电池和导向状态更新动态线段。 |

接入时替换电池舱原有 fit_battery_board_socket、fit_battery_line_plug 及其锁扣、fit_battery_line_harness，保留原电池和固定件。详细插座使用本资源时隐藏主板的示意电池口，保留其位置和状态。现有 PC-104 与 PC-130 可复用模型展示断电、检查线端及恢复供电。电压、引脚定义、BMS 状态和功率行为继续由游戏数据决定。

## 空间边界

导向槽设在主板前缘与电池入线口之间，避开 CPU 冷板区域。主板插座最低处约 Y = −19.95 mm，与底盖外平面的名义差约 3.25 mm。这一差值尚未扣除底盖凸筋、接头活动行程和走线压扁量。仍需核对触控板支架、邻近扬声器线、底盖内筋、固定脚的实际承座、插拔行程和线束弯曲半径。CPU 冷板压力与热管间隙继续按散热和四点固定候选的约束处理。保留原模型供回退，仅交离线资源及文档。
