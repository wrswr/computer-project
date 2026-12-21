# ATX 电源外观 PBR 候选

[同机位对比](comparison.jpg) · [铭牌近景](label.png) · [Blender 工程](psu-pbr.blend) · [游戏 GLB](psu-pbr.glb)

沿用原电源外壳坐标、格栅与模组接口。增加格栅后的固定展示风扇、侧面铭牌和原创粉末涂层粗糙度。电源内部不作为可拆部件。

参考 [Corsair RM850x 官方资料](https://www.corsair.com/ww/en/p/psu/cp-9020200-ww/rmx-series-rm850x-850-watt-80-plus-gold-fully-modular-atx-psu-ww-cp-9020200-ww)的风扇、外壳与模组结构。教学外观为通用设计，接口针序不能用于判断线材互换。铭牌无真实额定参数。

| 项目 | 原候选 | PBR |
| --- | ---: | ---: |
| GLB 字节 | 682,844 | 1,616,884 |
| 三角面 | 15,368 | 18,138 |
| 内嵌图像 | 0 | 2 |

SHA-256 `6ce026d814ec6a8f98352a8ce201fa734586ba2f25ce227dc7aff62f46686537`。

运行 `maps.py`，用 Blender 5.2.6 两线程加载 `../psu-detail-refinement/psu-candidate.blend` 执行 `build.py`，再加载生成的工程执行 `export.py`。

现有 PSU 候选入口指向 `/models/real-pc-psu-pbr-candidate/psu.glb`，默认关闭，失败回退标准电源。原候选保留。游戏内贴合和性能尚未实测，未运行测试、构建、浏览器或 Docker。
