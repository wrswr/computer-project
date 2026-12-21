# 主板 PBR 游戏压缩候选

[同机位对比](comparison.jpg) 左为 2048 试点，右为压缩贴图近景。[游戏候选 GLB](board-pbr-game.glb)

| 项目 | 原试点 | 压缩版 |
| --- | ---: | ---: |
| 字节 | 16,168,576 | 4,972,656 |
| 色彩图 | 2048² | 1024² |
| 阻焊、金属粗糙度图 | 各 2048² | 各 512² |

压缩版 SHA-256 `bc5f490359c12e21d88cdb914245b3780b6218bbecebd90399b55e227ea4e374`。

通过重采样、粗糙度灰度量化和 PNG 无损编码缩减体积。GLB 的三个图像均内嵌。脚本只替换图像缓冲并重定位 bufferView，保留几何数据、节点变换及 UV。近景可见细纹有所减弱，远景效果仍待游戏内观察。

运行 `compact.py` 可从原试点生成候选。使用 Blender 5.2.6 加载原试点工程执行 `render_compact.py` 可复现对比右图，CPU 两线程。原试点与正式资源保留。未运行游戏测试、构建、浏览器或 Docker。

## 加载接入

已复制到 `public/models/real-pc-pbr-candidate/motherboard.glb`，SHA-256 与上方一致。ResilientRealPcModel 支持主板选择 pbr，保留 standard、candidate。无预览上下文时可通过 VITE_REAL_PC_PBR_CANDIDATE=true 启用，默认关闭。PBR 加载失败复用 boardCandidate 回退至标准主板及现有状态报告。工坊已加入主板 PBR 档位、加载和回退状态。

沿用原 VRM 候选坐标和变换。游戏内显示与性能待授权验收。
