# ATX 模组电源外观候选

## 交付

- [同机位前后对比](comparison.jpg) 左标准、右候选。依次为风扇、模组接口、交流入口。
- [可编辑工程](psu-candidate.blend) · [实时 GLB](psu-candidate.glb)
- [建模](make_psu.py) · [导出](export_psu.py) · [渲染](render_psu.py)

## 结构与边界

基于 V4.2 沿用的 V4.1 电源源件，保留原中心、朝向和 6.35 导出比例。外壳尺寸 140 × 150 × 86 mm。候选用薄壁外壳、风扇开口、同心钢丝格栅、后部排风孔和模组插口凹腔呈现外部结构。线束仍由原独立 `powerCabling` 资源负责。

这是通用模组电源教学外观。插口外形与针位仅作示意，不能据此判断不同电源线能否互换。未建内部高压电路，禁止将外观模型用于指导拆开真实电源。风扇及接口与机箱、线束的实际配合仍需接入后核对。

## 资源记录

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| 字节 | 175564 | 682844 |
| 三角面 | 3416 | 15368 |
| 网格 | 6 | 8 |

候选 SHA-256 `f2062c146463f5c150b176e5698b0f74a3d0342f774a6f75093c6c632ba0f8d0`。格栅与排风孔增加面数，近景绘制成本尚未测量。

标准 `public/models/real-pc-v42-staging/psu.glb` 保留。候选未接入游戏，原 `psu` 装拆路径保持。

## 离线重建

以 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 执行 `make_psu.py`，再打开生成的工程执行 `export_psu.py` 和 `render_psu.py`。Blender 5.2.6 使用 CPU 两线程、12 采样。前后图共用相机与灯光。
