# Samsung 990 PRO 1TB 厚度候选署名

## 来源与许可

- 原模型：M.2 NVME SSD Samsung 990 Pro 1TB 3D model
- 作者账号：lime.ball.animations.official
- 许可：Creative Commons Attribution 4.0 International（CC BY 4.0）
- 原作页：[Sketchfab 模型页](https://sketchfab.com/3d-models/m2-nvme-ssd-samsung-990-pro-1tb-3d-model-41b7bfda7eab40f8b13330913fd66fc2)
- API 记录：[Sketchfab v3 元数据](https://api.sketchfab.com/v3/models/41b7bfda7eab40f8b13330913fd66fc2)
- 上游映射：[CustomPc public/models/README.md](https://github.com/Jacob-Baker-Git/CustomPc/blob/main/public/models/README.md) 将 `storage.glb` 标注为该作品。
- 许可全文：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

署名：**“M.2 NVME SSD Samsung 990 Pro 1TB 3D model” by lime.ball.animations.official, licensed under CC BY 4.0.** 本候选基于该 CC BY 4.0 模型改编。上游仓库文件与 Sketchfab 原始下载文件的二进制同一性未独立证实。

## 本候选改动

- 保留原模型两面授权纹理/标签。原始来源 GLB 未修改。
- 按 Samsung 官方裸盘最大外廓 80 × 22 × 2.3 mm 作为尺寸目标，新增通用深色 PCB 核心和近似 M-key 缺口。PCB 核心 1.5 mm 厚度以及缺口深度/宽度是示意假设，不是 Samsung 公布的内部结构或精密机械尺寸。
- 未添加可识别芯片型号或声称真实的内部封装布局。
- 为消除 Blender glTF 导出器多图像节点警告，候选副本背面材质简化为单一基色纹理与常量金属度/粗糙度；正面标签基色纹理保留。

## 导出坐标与文件

- 文件：`storage.glb`
- SHA-256：`a0d12aab2bfb563bc5e54020281b799001c0a21a9ed7f2b82a0ab2142d866f85`
- 导出坐标：glTF 2.0，米制坐标；名义外廓约 `0.080 × 0.022 × 0.0023 m`。
- 轴向：长轴 `+X/−X`，宽向沿 Z，标签面朝 `+Y`，金手指端在 `+X`。M.2 场景通常应旋转 `+90°` 绕 X，使标签面转向场景 `+Z`，再按变换后的包围盒中心定位。
- GLB root 含小的非零平移，不能假设局部原点正好是几何中心。当前标称外廓是建模目标，不是 GLB 重导入后测得的验收值。

此候选尚未做 GLB 重导入验收、资产 QA 或游戏实机验证，纹理显示、尺寸、厚度、缺口、材质和安装坐标均未验收。不得仅凭本文件称其已通过兼容性或机械精度验证。
