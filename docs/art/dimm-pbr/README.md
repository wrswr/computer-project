# DDR5 DIMM 写实候选

[同机位对比](comparison.jpg) 左原版、右候选。[拆散热片后的 PCB](bare-board.png) · [工程](dimm-pbr.blend) · [游戏 GLB](dimm-pbr.glb)

沿用现有两条 DIMM 的局部坐标、PCB 防呆缺口与双面金手指。将旧密集凸筋改为斜向分层嵌件，保留颗粒并增加中央 PMIC 教学封装。内嵌原创金属粗糙度和 PCB 走线图。

参考 [Kingston FURY Beast DDR5](https://www.kingston.com/en/memory/gaming/kingston-fury-beast-ddr5-memory)及[模组结构尺寸图](https://www.kingston.com/datasheets/KF560C30BBEA-16.pdf)。教学散热片为原创外形，颗粒、PMIC 位置与走线经过简化，不能作为具体模组电路图。

| 项目 | 原候选 | 新候选 |
| --- | ---: | ---: |
| GLB 字节 | 705,204 | 707,240 |
| 三角面 | 13,008 | 6,480 |
| 内嵌图像 | 0 | 2 |

SHA-256 `0400f1efd5cfa2aaebf75d5803662e85abe83420cebceb0ed4a6393ffef56f1f`。

## 重建

运行 `maps.py` 生成 512² 贴图。Blender 5.2.6 两线程加载 `../dimm-detail-refinement/dimm-candidate.blend` 后执行 `build.py`，再加载 `dimm-pbr.blend` 执行 `export.py`。导出沿用原旋转、原点和 6.35 比例。

候选现已通过 memory 候选入口接入，默认关闭，失败回退标准内存。游戏内插槽贴合、拾取及性能尚未实测。游戏测试、构建、浏览器和 Docker 未运行。
