# ATX 背线盖板 PBR 候选

[同机位对比](comparison.jpg) · [Blender 工程](back-panel-pbr.blend) · [GLB](backPanel-pbr.glb)

沿用独立背线钢板的局部坐标、压筋、折边与卡片。新增固定螺钉的内六角凹位，钢板采用原创粉末涂层粗糙度和微法线，螺钉使用独立金属粗糙度。机架和玻璃侧板未合并。

参考 [Fractal Design Meshify 2 Compact Dark TG](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black-dark-tg/) 的右侧钢板与背线空间。压筋和螺钉位置沿用教学模型，未复刻该产品结构。实际板厚、卡扣公差及线束余量需要具体机型确认。

| 项目 | 原候选 | PBR 候选 |
| --- | ---: | ---: |
| 三角面 | 3,384 | 3,416 |
| GLB 字节 | 170,616 | 463,792 |
| 内嵌图像 | 0 | 3 |

SHA-256 `c57aa1ee327a7fa6afd1659e4b98b849f10df9792fa5a7cb636ed1596281c985`。

## 接入

独立路径 `/models/real-pc-back-panel-pbr-candidate/backPanel.glb`，沿用 `VITE_REAL_PC_BACK_PANEL_CANDIDATE` 和现有背板选择，默认关闭。失败或超时单独回退标准背板，状态通过 `variantFallbacks().backPanel` 上报。旧候选与标准资源保留。

## 制作

运行 `maps.py`，以 Blender 两线程加载 `../panel-detail-refinement/panels-candidate.blend` 执行 `build.py`，再打开生成工程执行 `export.py` 与 `render.py`，最后执行 `compose.py`。左右为同机位原候选和 PBR 候选。

仅静态核对资源路径、GLB 元数据及回退逻辑。游戏内遮挡、装拆与帧时间尚未实测。未运行游戏测试、构建、浏览器或 Docker。
