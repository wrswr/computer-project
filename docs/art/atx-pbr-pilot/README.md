# ATX 主板 PBR 贴图试点

[同机位对比](comparison.jpg) 左为原材质，右为贴图候选。[可编辑工程](board-pbr.blend) · [内嵌贴图 GLB](board-pbr.glb)

基于已归档的 `atx-vrm-refinement/atx-vrm-candidate.blend`，复用原材质合批导出与坐标。板面使用 XY 对应的 UV 投影，原创生成阻焊色彩微纹、少量走线及边缘标记；金属使用粗糙度图。原有几何丝印保留。三张图均内嵌于 GLB，工程内也已打包。

## 依据与限制

[华硕官方规格](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/techspec/)用于核对 ATX 尺寸、接口及散热结构范围。纹理完全程序生成，未使用厂商照片。走线与标记为教学示意，不能代表真实电路或丝印位置。微纹在远景可能不可见，侧面投影可能拉伸。

| 资源 | 原 VRM 候选 | PBR 候选 |
| --- | ---: | ---: |
| 字节 | 3,481,020 | 16,168,576 |
| 三角面 | 70,972 | 70,972 |
| 内嵌图像 | 0 | 3 |

候选 SHA-256 `8dffa4620397144515b642ea793d0cdc83d1489218f6c7e5dcaa2dddefd9fd8e`。2048 图像使体积明显增加，接入前建议评估压缩、降分辨率与显存；尚未测游戏帧耗。正式资产、加载层和 UI 未改。

## 重建

`make_maps.py` 使用 Python、NumPy、Pillow 生成原创 PNG。`build_pilot.py` 复用原 VRM 导出脚本的合批部分，生成 UV、同机位渲染、工程和 GLB。Blender 5.2.6 CPU 两线程，Cycles 12 采样。可在项目根目录以 Blender 后台模式加载原候选工程后执行该脚本。

本轮仅离线资产制作与出图，游戏测试、构建、浏览器和 Docker 均未运行。
