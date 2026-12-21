# GPU 材质精修试点

[同机位对比](comparison.jpg) 左为原版，右为 PBR，依次为风扇面和背板。[Blender 工程](gpu-pbr.blend) · [游戏 GLB](gpu-pbr.glb)

基于现有 GPU 精修候选，保留几何、装拆坐标及 6.35 导出比例。为金属、塑料及风扇生成 512² 原创粗糙度贴图，按面方向投影 UV。三张图均内嵌 GLB。金属使用细拉丝粗糙度变化，塑料与风扇使用不同细纹。

[MSI 官方产品页](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC)提供双风扇及背板外观参考。未使用产品照片作为贴图。模型仍为通用教学显卡，微纹、材料参数及投影不代表厂商实测；远景差异有限，侧面可能出现纹理方向变化。

| 项目 | 原候选 | PBR |
| --- | ---: | ---: |
| GLB 字节 | 563,924 | 1,567,928 |
| 三角面 | 13,944 | 13,944 |
| 内嵌图像 | 0 | 3 |

SHA-256 `bccb176a6c74b6f5b22f916d04a7a184d05a509894c445859ef4185100292e6a`。显存与游戏内效果尚未测量。

## 离线复现

`maps.py` 使用 NumPy、Pillow 生成贴图。Blender 5.2.6 以两线程加载 `gpu-detail-refinement/gpu-detail-candidate.blend` 执行 `build.py`，生成工程、GLB 和风扇面图。用 `back_render.py` 分别对原工程及新工程执行，脚本参数分别为 `-- before` 和 `-- after`。

只归档候选，未改加载层或 UI。游戏测试、构建、浏览器与 Docker 未运行。
