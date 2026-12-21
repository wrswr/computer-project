# CPU 风冷 PBR 候选

[同机位对比](comparison.jpg) 左原候选、右 PBR，依次为整机、鳍片、底座。[Blender 工程](cooler-pbr.blend) · [游戏 GLB](cooler-pbr.glb)

基于现有塔式散热器，保留热管、鳍片、风扇、冷板与扣具定位。增加螺丝槽细节，金属、铜与塑料使用原创粗糙度纹理。沿用原局部坐标与导出比例。

参考 [Noctua NH-U12S chromax.black 规格](https://www.noctua.at/en/products/nh-u12s-chromax-black/specifications)及[结构特点](https://www.noctua.at/en/products/nh-u12s-chromax-black/features)。实物规格提供热管、鳍片与风扇结构参考，教学模型的夹具、管路及接触压力仍为近似。

| 项目 | 原候选 | PBR |
| --- | ---: | ---: |
| GLB 字节 | 427,000 | 1,143,528 |
| 三角面 | 14,240 | 14,256 |
| 内嵌图像 | 0 | 2 |

SHA-256 `96459e5433e3b1615d20b34206520f3cce91ecc8197d542e071c59d975e9554d`。

## 复现与接入

运行 `maps.py`，使用 Blender 5.2.6 两线程加载 `../cooler-detail-refinement/cooler-candidate.blend` 执行 `build.py`，再对生成的工程执行 `export.py`。

现有 cooler 候选入口指向 `/models/real-pc-cooler-pbr-candidate/cooler.glb`，默认关闭，失败回退标准散热器。旧候选保留。游戏内贴合与性能尚未实测，未运行测试、构建、浏览器或 Docker。
