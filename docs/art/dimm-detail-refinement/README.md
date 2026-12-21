# 桌面 DDR5 DIMM 细节候选

## 文件

- [同机位前后对比](comparison.jpg) 左侧标准，右侧候选。依次为斜视、边缘、顶视。
- [去散热片视图](after-pcb.png) 展示颗粒与贴片。
- [可编辑工程](dimm-candidate.blend) · [实时 GLB](dimm-candidate.glb)
- [建模](make_dimm.py) · [导出](export_dimm.py) · [渲染](render_dimm.py)

## 结构与边界

以 V4.2 沿用的 V4.1 内存资源为基线，复用 V4.2 的 PCB 缺口与散热片调整。每条 PCB 长 133.35 mm、高 26 mm、厚 1.3 mm。资源包含两条内存，维持原中心和槽位间距。候选增加双面分立金手指、黑色颗粒、贴片与焊点，散热片保留分层和筋条，内侧留出颗粒空间。

这是通用带散热片的 DDR5 教学样件。触点数量、缺口、颗粒排列和导热界面经过简化，不能用于电气引脚识别或特定型号兼容性判断。源工程的散热片含微表面凹凸，GLB 保留基础 PBR 材质值，程序凹凸未烘焙导出。

## 资源记录

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| 字节 | 423476 | 705204 |
| 三角面 | 7760 | 13008 |
| 网格 | 5 | 8 |

候选 SHA-256 为 `c5a44e908087a22eec2d421abe01250bc4d7358f796157f663323c9f9ff0904f`。标准 SHA-256 为 `219694c1d6d44d9c5cf6c97f3f07023d4573b5cf182bf80c906102499c95bf10`。

标准 `public/models/real-pc-v42-staging/memory.glb` 保留。候选尚未接入。导出使用原 V4.2 坐标变换和 6.35 比例，实际槽位贴合、渲染成本与点选待后续接入时核对。

## 离线重建

用 `make_dimm.py` 打开 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 生成工程，再对生成的工程执行 `export_dimm.py` 和 `render_dimm.py`。Blender 5.2.6 使用 CPU 两线程、12 采样。前后图使用相同相机、灯光与曝光。
