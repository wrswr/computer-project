# 笔记本摄像头、双麦克风与隐私遮挡滑片

[可编辑 Blender 工程](../notebook-webcam.blend) · [装拆结构近景](../notebook-webcam.png) · [实时 GLB](notebook-webcam.glb) · [资源清单](manifest.json)

原创无品牌的显示屏上缘摄像头小板，保留带光学曲面的镜头、摄像头控制芯片、两个带实体进音孔的 MEMS 麦克风、状态指示灯、局部屏幕边框、机械隐私遮挡滑片和软排线锁扣。参考 [Dell 摄像头/麦克风总成拆卸说明](https://www.dell.com/support/manuals/en-us/latitude-12-7290-laptop/latitude_7290_om/removing-camera-microphone-module?guid=guid-8dc98961-4312-4e53-b33f-a2aad5b1c219&lang=en-us)、[Dell 摄像头遮挡片及线锁相关维修说明](https://www.dell.com/support/manuals/en-tj/latitude-14-5431-laptop/lati5431_sm/removing-the-camera?guid=guid-a253f42e-a7db-4cd7-8aca-08e5942a1a83&lang=en-us)、[ST 顶部进音 MEMS 麦克风尺寸](https://www.st.com/en/mems-and-sensors/mems-microphones.html)。

## 尺寸与方向

- 摄像头 PCB 样板约 57.2 × 8.8 mm，麦克风封装约 4 × 3 × 1 mm。排线为 12 触点、0.5 mm 间距的原创教学接头。
- GLB 米制，Y 向上即朝镜头正面，X 沿屏幕边框宽度，+Z 为排线拔出方向。近景中边框和排线分开，实时默认边框安装，滑片打开。
- `webcam_camera_board` 是摄像头板本体，`webcam_lens_module`、`webcam_microphone_left`、`webcam_microphone_right` 随板移动。它们可用于识别结构，实际维修通常更换小板总成。
- `webcam_cable_header` 与 `webcam_cable_lock` 属于板载排线接口，锁扣绕本地 X 轴动作，`webcam_flex_cable` 可沿 +Z 移出。
- `webcam_privacy_bezel` 为顶部局部边框，`webcam_privacy_slider` 是其子节点。默认滑片中心 X 约 +5.7 mm，沿 X 轴负向平移至镜头中心可演示关闭摄像头。该遮挡片用于光学遮挡教学，实际设备的开关联动规则按型号确定。
- `webcam_mount_screw_1` 与 `webcam_mount_screw_2` 分别保留自身 Y 轴。实际设备也可能使用粘贴或单螺丝固定。

实时 GLB 使用标准 PBR 表现塑料、玻璃状光学镜面、金属封装、PCB、软排线与保护罩。高精度源工程保存细密触点、丝印与表面微结构。

## 工坊接入与回退

可用于镜头被隐私片遮挡、摄像头连接异常、单麦克风无声和整板故障教学。接入实际笔记本显示屏时，将边框小板朝向显示面并与屏幕铰链处线束对齐，保持游戏原故障判定。低配可沿用现有笔记本示意场景与设备状态。当前模型未接入游戏；光路、壳内空间、线端对齐及拾取等仍待集成后核对。
