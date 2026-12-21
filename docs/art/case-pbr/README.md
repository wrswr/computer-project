# ATX 机架 PBR 候选

[同机位对比](comparison.jpg) · [可编辑工程](case-pbr.blend) · [游戏 GLB](case-pbr.glb)

## 结构与范围

从 case-detail-optimized 工程继承机架坐标、贯通网孔、折边、风扇位、托盘及走线孔。增加前部沉孔六角紧固件，保留独立侧板和背线盖板资源。粉末涂层使用原创平铺粗糙度和微法线，裸露钢边使用独立粗糙度。贴图内嵌于 GLB，未使用产品照片贴图。

参考 [Fractal Design Meshify 2 Compact 官方资料](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black/)的前部通风、风扇安装、走线孔和电源仓结构。参考产品外形尺寸为 424 × 210 × 475 mm，支持前部 3 × 120 mm 风扇。当前资产沿用项目的教学机架尺寸与局部坐标，网孔为简化方孔，非该型号的精确复刻。面板、风扇和线束的可操作分件仍由原资源提供。

## 资源预算

| 项目 | 优化机架 | PBR 候选 |
| --- | ---: | ---: |
| 三角面 | 28,384 | 29,656 |
| GLB 字节 | 1,237,068 | 2,615,032 |
| 内嵌图像 | 0 | 3 |
| 网格节点 | 8 | 8 |

候选 SHA-256 `5e83cfc74a053e3793c28263ee4a63740ee3513ee7fa68107e765688293163ed`。

## 接入

独立路径 `/models/real-pc-case-pbr-candidate/case.glb`。沿用 `VITE_REAL_PC_CASE_CANDIDATE` 和现有 case 预览选择，默认关闭。候选加载失败或超时由现有资源层回退 `/models/real-pc-v42-staging/case.glb`，通过 `variantFallbacks().case` 上报。旧候选 `/models/real-pc-case-candidate/case.glb` 保留供人工回退。标准资源、侧板与背板均未覆盖。

## 生成与对比

`maps.py` 生成原创贴图。Blender 5.2.6 加载 `../case-detail-optimized/case-candidate.blend` 执行 `build.py`，再加载 `case-pbr.blend` 执行 `export.py` 和 `render_compare.py`。渲染比较优化机架的相同几何与 PBR 候选，三个相机位置保持一致。Blender 限两线程。

离线渲染仅反映工程灯光下的效果。游戏内贴图观感、点选遮挡、组合加载及帧时间尚未实测。未运行游戏测试、构建、浏览器或 Docker。
