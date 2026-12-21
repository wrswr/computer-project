# ATX 玻璃侧板 PBR 候选

[同机位对比](comparison.jpg) · [可编辑工程](side-panel-pbr.blend) · [GLB](sidePanel-pbr.glb)

## 范围

基于现有独立侧板，保留局部原点、装拆范围、烟色玻璃和固定位置。增加玻璃切边、螺钉内六角凹位；边框使用原创涂层粗糙度与微法线，螺钉采用独立金属粗糙度。机架和背线盖板未合并、未覆盖。

参考 [Fractal Design Meshify 2 Compact Dark TG](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black-dark-tg/)的深色钢化玻璃侧板与钢制另一侧板。该产品采用顶部锁扣，本候选沿用项目的四角螺钉结构，属于教学样件。未模拟玻璃强度、真实折射或螺纹公差。玻璃厚度和边缘尺寸沿用模型坐标。

## 预算

| 项目 | 原候选 | PBR 候选 |
| --- | ---: | ---: |
| 三角面 | 3,804 | 3,916 |
| GLB 字节 | 172,460 | 471,644 |
| 内嵌图像 | 0 | 3 |

贴图为 256 × 256，玻璃本体使用常量粗糙度与原透明度，无噪声法线。SHA-256 为 `ed1ff4abecb8ed87faf26d0d72aff025b9e1c1d2adb373f361806ec0c49863eb`。

## 接入与透明

独立资源 `/models/real-pc-side-panel-pbr-candidate/sidePanel.glb`。沿用现有侧板选择和 `VITE_REAL_PC_SIDE_PANEL_CANDIDATE`，默认关闭。加载失败或超时仅回退标准侧板，沿用 `variantFallbacks().sidePanel`。原候选仍保留在原路径。

GLB 玻璃材质名为 `Smoked tempered glass`，使用 BLEND，保留现有运行时单次透明绘制处理。边缘与固定件为不透明材质。多透明物体交叠时的排序、游戏内反射与帧时间仍待实机确认。

## 复现

运行 `maps.py`，以 Blender 两线程加载 `../panel-detail-refinement/panels-candidate.blend` 执行 `build.py`，再加载生成的工程执行 `export.py`、`render_corner.py` 与 `render_final.py`。最后执行 `compose.py` 拼接图。对比左侧为原候选，右侧为本候选。当前归档另经 `finish_coating.py` 和 `compact.py` 完成涂层与贴图压缩。

仅静态核对加载路径、资源元数据与回退逻辑。未运行游戏测试、构建、浏览器或 Docker。
