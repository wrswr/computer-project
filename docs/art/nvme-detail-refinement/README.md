# M.2 NVMe 细节候选

## 交付

- [同机位对比](comparison.jpg) 左标准、右候选。依次为斜视、顶视、连接端。
- [可编辑 Blender 工程](nvme-candidate.blend) · [实时 GLB](nvme-candidate.glb)
- [可选散热片示意](after-cooling.png)
- [建模](make_nvme.py) · [导出](export_nvme.py) · [渲染](render_nvme.py)

## 尺寸和结构

基于 V4.2 沿用的 V4.1 存储源，保持原点、安装方向和 6.35 导出比例。PCB 为 80 × 22 × 0.8 mm。增加 M-key 开口、双面金手指、末端半圆固定槽、封装倒角与 PCB 扇出线。保留控制器、两块闪存、贴片与固定螺丝。散热片和导热垫仅在工程的独立示意集合中，默认隐藏，GLB 不包含它们。

这是通用 2280 教学布局。触点分配、芯片尺寸、螺丝螺纹、散热垫厚度与实际主板净空仍需按具体产品核对。扇出线仅作视觉示意。

## 资源

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| 字节 | 56340 | 120968 |
| 三角面 | 1012 | 2148 |
| 网格 | 5 | 7 |

候选 SHA-256 `3c0d3ae2fd6ec4ecfa257f6b2f2208c06bc244a32a45b33cea3ff2d29cff86f3`。

标准 `public/models/real-pc-v42-staging/storage.glb` 保留。候选尚未接入，游戏内贴合与点选仍待后续验收。

## 重建

以 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 执行 `make_nvme.py`，再打开生成的工程执行 `export_nvme.py` 与 `render_nvme.py`。Blender 5.2.6 使用 CPU 两线程、12 采样。前后图共用相机、灯光和曝光。
