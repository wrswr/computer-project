# 笔记本 RTC / CMOS 纽扣电池

[可编辑 Blender 工程](../notebook-rtc.blend) · [电池和插头近景](../notebook-rtc.png) · [实时 GLB](notebook-rtc.glb) · [资源清单](manifest.json)

原创无品牌的 RTC 供电教学组件，包括封装 CR2032 型纽扣电池、绝缘包覆、背面胶垫、红黑绝缘线、两针接头与主板端插座。参考 [Panasonic CR2032 规格](https://energy.panasonic.com/content/dam/panasonic-energy/master/pdf/en/datasheet/lithium/CR2032_Datasheet_EN.pdf) 的 20 mm 直径、3.2 mm 厚度与 3 V 标称电压，以及 [Dell 纽扣电池拆卸维修说明](https://www.dell.com/support/manuals/en-us/latitude-13-3310-2-in-1-laptop/lati3310_2in1_service_manual/removing-the-coin-cell-battery?guid=guid-dda2f6ff-f7ef-4e40-9481-109e16c5ec65&lang=en-us) 的线束与粘贴固定方式。插头局部尺寸、颜色和形状为教学样板。

## 分件与安装方向

- GLB 米制、Y 向上。封装电池约 20.5 mm 直径，略大于裸电芯。两针接头样板间距 1.25 mm；线端沿 +Z 拔出，电池向 +Y 从胶垫移开。
- `rtc_battery` 为完整绝缘包覆电池，`rtc_adhesive_pad` 为固定胶垫，`rtc_header.002` 为主板固定插座，`rtc_plug.002` 为可移动线端插头，`rtc_plug_lock` 是其局部导向锁扣，`rtc_harness.002` 是红、黑绝缘引线。
- 实时默认是安装位置。演示拆装时需要更新线束末端，使线缆始终与插头和电池相连。近景用分离姿势显示固定胶垫和插头。
- 材质使用标准 GLB 金属度与粗糙度区分绝缘套、泡棉胶垫、包覆电池及金属端子；源工程保存高精度细节和原创标记。

## 工坊接入

可用于 RTC 供电异常、日期时间重置和启动诊断的辅助查看场景。相关故障原因及模拟结果沿用现有游戏判定。真实设备的 RTC 电池可能采用不同电池类型、极性及接头排列，替换时应依据对应型号资料并把封装电池作为整体。低配沿用现有主板或笔记本示意和诊断状态交互。候选未修改正式游戏，电池座位置、线束弯折、开合空间与拾取待集成后核对。
