# AM5 主板元件层次候选

## 交付
- motherboard-components.glb，5,206,660 字节，SHA-256 91e1b455860e533c50dc69199d2740371d09d00053a9684d87018bd0f26920d2。
- 基线 public/models/real-pc-pbr-candidate/motherboard.glb，4,972,656 字节。增加 234,004 字节，约 4.71%。
- 新增约 4,108 三角面，按材质合为 7 个静态网格。包含一颗 5×5 mm QFN、15 个 0603 贴片件及一个四位带防呆外壳的示意连接器。
- [全板对比](full-comparison.jpg) · [近景对比](macro-comparison.jpg)。

## 布局与比例
参考 [ASUS 产品照片](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/) 和 [官方布局手册](https://dlcdnets.asus.com/pub/ASUS/mb/Socket%20AM5/TUF%20GAMING%20B650-PLUS/G21903_TUF_GAMING_B650-PLUS_UM_V3_WEB.pdf)。选取现有模型 PCIe 末端与芯片组散热器之间的空白，使用板中心为原点、毫米为单位布置。芯片中心 (38, -56)，连接器中心 (49, -71)，坐标为 glTF XY，正 Z 朝板正面。按现有正面几何投影留出避让范围。

器件是原创教学布局，未复刻华硕电路或声称对应实际板上芯片。新增连接器为外形示意，未模拟电气连接。未验证实际封装焊盘、布线、热设计或制造公差。

## 制作
make_components.py 生成候选，依赖 placement.py 输出的 placement-mask.npz。后者从基线几何生成投影避让图与 placement-map.png。render.py 用 Blender 5.2.6、Cycles CPU 两线程、8 samples 渲染全板及近景，montage.py 拼接对比。

近景可见元件高度与材料层次。全板变化集中于一处。原有零件、变换、贴图及默认资源保留。新增网格作为候选 GLB 内的独立节点，游戏内点选、遮挡与性能尚未验证。未改加载层或游戏源码，未运行游戏测试、构建、浏览器或 Docker。
