# NVMe PBR 候选

[同机位对比](comparison.jpg) · [散热参考](cooling-reference.png) · [Blender 工程](nvme-pbr.blend) · [游戏 GLB](nvme-pbr.glb)

基于原 2280 教学模型，保留 PCB 外形、M-key、固定端与安装坐标。增加原创阻焊走线贴图、封装粗糙度及主控/NAND 激光标记。散热片保留在独立示意集合，不包含在游戏 GLB。

参考 [Samsung 990 PRO 规格](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_Datasheet_Rev.1.0_10129514049640.pdf)与[带散热片规格](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_with_Heatsink_Datasheet_Rev.1.0_10119997004918.pdf)。芯片布局、走线与标记为教学近似，未使用产品照片。

| 项目 | 原候选 | PBR |
| --- | ---: | ---: |
| 字节 | 120,968 | 466,572 |
| 三角面 | 2,148 | 2,510 |
| 内嵌图像 | 0 | 2 |

SHA-256 `8fe0276c54b1946f47a4a6637d1199606ba5818329b708c1ac1e28fb70ee16ec`。

运行 `maps.py` 后，用 Blender 5.2.6 两线程加载 `../nvme-detail-refinement/nvme-candidate.blend` 执行 `build.py`，再对生成的工程执行 `export.py` 和 `render_cooling.py`。

## 接入

现有 storage 候选入口指向 `/models/real-pc-nvme-pbr-candidate/storage.glb`。默认关闭，失败回退标准 storage。旧候选与标准资源保留。导出沿用原点、X 轴旋转及 6.35 比例。

游戏内贴合、拾取和性能尚未实测。未改 UI、规则，未运行测试、构建、浏览器或 Docker。
