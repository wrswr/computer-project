# Arc 单风扇结构候选 V2

参考 [ASRock 官方产品页](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/)。官方规格 190 × 124 × 39 mm，双槽，8-pin，3 DP + 1 HDMI。

官方图片 M2 为风扇面，M3 为斜视，M1 为包装展示。上级目录保存的 reference-back.png 实为官方 M2 风扇面，文件名不代表背面。V2 使用原创几何，无官方图片贴入模型。

- arc-v2.blend、arc-v2.glb 为独立候选，build.py 复用上级 V1 脚本的材质及几何辅助函数。
- front.png、back.png、angle.png 为正面、背面和斜视渲染。
- GLB SHA256 84E6AF04CE5283E2016E505810B804AC8EC8C87A0674322CCE4F4046410237EA

V2 使用曲面扇叶、斜向表面纹路与条带、裸 PCB 和分组焊点，背面没有厚背板。风罩轮廓、开孔、连接器与元件位置为近似设计，缺少真实拆解图与机械尺寸。挡板由条形几何围出开口，接口内部为简化示意。尚未达到照片级复刻。

坐标为米，风扇面 +Z，金手指朝 -Y。未接入默认资源，尚需适配游戏坐标和拾取。Blender 离线渲染使用两线程。

现提供整机挑战选中 gpu-arc-a380-cli 后的可展开独立旋转预览，资源位于 public/models/arc-a380-preview/gpu.glb。原模型尺寸和 V4.2 安装坐标系尚未完成适配，装配舱继续使用原模型。预览加载失败时可重试或关闭，其他显卡不使用该候选。预览按包围盒居中缩放，仅用于观察。
