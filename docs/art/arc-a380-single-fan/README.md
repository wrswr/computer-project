# 单风扇显卡候选

原创结构样件参考 [ASRock Intel Arc A380 Challenger ITX 6GB OC 官方页面](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/)。官方外形 190 × 124 × 39 mm，双槽，单风扇，8-pin 辅助供电，3 DisplayPort + 1 HDMI。该参考与 RX 6400 的插槽供电不同。

- 可编辑工程 arc-single-fan.blend，生成脚本 build.py，导出 arc-single-fan.glb（520284 字节）。
- SHA256 76C92FF9AB89E8EE166C1A108F1EB306F1B8A321243200AAB9FD3A417C1C62CE
- front.png / back.png 为候选正背视角。baseline-front.png / baseline-back.png 为 V4.2 双风扇基线同相机灯光参考，比较脚本为 compare.py。基线按包围盒逐轴归一化，比例可能变形，仅供构图对照。
- 模型使用米，正面 +Z，金手指朝 -Y。几何为独立对象。未接入游戏或替换默认资源，需另行适配 V4.2 局部坐标和拾取。

限制：风罩、叶片及背板为原创近似结构，接口孔位与实际内部结构未按机械图精确复刻。接口目前为示意凹槽，不能作为接线尺寸依据。渲染使用 Blender CPU 两线程。未运行游戏验证。
