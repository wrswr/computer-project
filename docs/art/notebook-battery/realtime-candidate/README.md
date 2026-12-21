# 笔记本 OFFICE-4S 封装电池候选

[可编辑 Blender 工程](../notebook-battery.blend) · [整包渲染](../notebook-battery.png) · [BATT 插头近景](../battery-connector.png) · [实时 GLB](notebook-battery.glb) · [资源清单](manifest.json)

原创无品牌的笔记本封装电池组，配有独立固定螺丝、线束、电池供电插头、固定片和主板端插座。外壳标注采用游戏现有的 OFFICE-4S、56 Wh 教学规格，机械外形以 [Dell 4 芯电池尺寸](https://www.dell.com/support/manuals/en-ml/vostro-16-5640-laptop/vostro_16_5640_owners_manual/battery?guid=guid-c11a821b-01ce-44c5-aed5-444b4c1772a5&lang=en-us) 为比例参考。断开电池线后移除固定件的结构参考 [Dell 4 芯电池拆卸图](https://www.dell.com/support/manuals/en-uk/dell-dc16250-laptop/dell_16_dc16250_owners_manual/removing-the-4-cell-battery?guid=guid-d74a3e87-056e-40a2-8b1c-c90f8318ef2c&lang=en-us)。接头和安装耳布局为游戏原创。

## 比例与分件

- 典型壳体约 272 × 82 × 5.8 mm，固定耳和主板端插座另有凸出部分。GLB 使用米制，+Y 为从主板托盘抬起方向，电池长轴为 X，电池线端在 −Z 一侧。
- `notebook_battery` 为完整封装电池及固定耳，`notebook_harness` 随电池移动；`notebook_board_socket` 固定在主板。`notebook_battery_plug` 和 `notebook_plug_latch` 可用于模拟断开操作，样板插头沿 +Z 拔离主板插座。
- `notebook_screw_1` 至 `notebook_screw_5` 各保留独立转轴。接入时先拆除或松开相应固定件，再将整个电池向 +Y 抬起。
- 沙纹塑料、线材绝缘层和镀层金属使用标准 GLB 金属度与粗糙度；品牌无关的标签、细纹和螺纹保留在近景工程。插头位置及针数为教学几何，不能推断真实电气针脚或电池互换性。

## 接入与回退

可先用于现有 `battery` 分类和 OFFICE-4S 故障的局部查看视图。该资源仅表现完整可更换的封装电池，内置电芯和保护电路不分拆。玩家断开外部电源后按设备维修说明断开内部电池，再处理其它部件。电池运行数据、健康度和放电能力继续由既有游戏规则给出。

插头移动时应调整连接线的末端路径，确保线材与插头保持相连。后续接入实际笔记本托盘时再核对耳位、螺柱、接头对位和线缆空间。低配继续复用既有笔记本电池示意及状态交互，当前候选未改动游戏代码和默认资源。
