# 笔记本侧边 USB / 音频 I/O 小板

[可编辑 Blender 工程](../notebook-side-io.blend) · [写实近景](../notebook-side-io.png) · [实时 GLB](notebook-side-io.glb) · [资源清单](manifest.json)

原创无品牌的笔记本侧边接口子板，含 USB-A、USB-C、3.5 mm 音频口、PCB 控制器与贴片元件、金属接口外壳、可见焊接端子、ZIF 软排线和两枚固定螺丝。参考 [Dell I/O 子板拆卸说明](https://www.dell.com/support/manuals/en-lk/dell-pro-pv15260-laptop/dell-15-pv15260-service-manual/removing-the-io-daughter-board?guid=guid-e8be8c8a-13f3-498d-8890-279220a91036&lang=en-us)、[TE 9 触点 USB-A](https://www.te.com/en/product-1932258-1.html)、[TE 24 触点 USB-C](https://www.te.com/en/product-2338792-1.html) 与 [TE 0.5 mm ZIF 接头](https://www.te.com/en/products/connectors/pcb-connectors/wire-to-board-connectors/ffc-fpc-ribbon-connectors/intersection/flexible-printed-circuit-connector.html)。板形、排线规格和布局是原创训练样品。

## 比例与分件

- PCB 约 60.5 × 24.8 mm，不含外伸安装耳。USB-A 与 USB-C 为侧向低矮接口，音频入口按 3.5 mm 结构示意。软排线设 28 个触点、0.5 mm 间距。GLB 米制，Y 向上，X 沿端口排列；外部端口朝 +Z，软排线从 −Z 进入小板。
- `sideio_board` 为 PCB、控制芯片和部分贴片。其子节点 `sideio_usb_a`、`sideio_usb_c`、`sideio_audio_jack` 为已焊接端口，可用于局部查看。一般整板拆装应随 PCB 一起移动。
- `sideio_ffc_header` 为板载排线接口，`sideio_ffc_lock` 是翻盖式独立锁扣，围绕本地 X 轴动作。 `sideio_ribbon` 为主板方向的独立排线，可在解锁后沿 −Z 拔出。
- `sideio_screw_1`、`sideio_screw_2` 为独立螺丝，保留自身 Y 轴。取下小板时，先按设备维修顺序断开排线和固定件，沿机身开口方向平移后抬起。实际维修步骤和螺丝数量按对应型号说明。
- GLB 以标准 PBR 表现 PCB、金属屏蔽、成型塑料、焊点和软排线。高精度源工程保留更多可见端子、贴片细节和丝印。

## 工坊接入与回退

可用于笔记本单个 USB 口失灵、耳机无声或整侧 I/O 无响应的教学检查。小板外观与桌面机箱的 [前置 I/O 候选](../../front-io/realtime-candidate/README.md) 分开，已有键盘 [ZIF 排线连接器](../../notebook-keyboard/realtime-candidate/README.md) 可共用基础交互。低配沿用现有笔记本示意和系统诊断状态。当前模型未接入正式游戏，侧边开口、排线长度、焊接和拆装间隙仍待集成核对。接口实际速率、电源能力和针脚定义由设备规格及既有游戏规则确定。
