# Mobile Study 14 USB-C 侧口适配候选

为现有 320 × 220 mm 教学底座制作一对替换侧梁。左右各有两个真实贯通的 USB-C 开窗、金属口壳、舌片、双面触点和独立小板；每个端口保留外侧插拔锚点及主板侧转接锚点。侧口样件的形态参考公开的直角 24 触点母座。开窗和支架为项目尺寸。[TE Connectivity 2338792-1](https://www.te.com/en/product-2338792-1.html)

- [Blender 源工程](notebook-usbc-fit.blend) · [侧口近景](notebook-usbc-fit.png)
- [GLB](realtime-candidate/notebook-usbc-fit.glb) · [节点清单](realtime-candidate/manifest.json)
- [现有底座候选](../notebook-base-fit/README.md) · [整机装配合同](../notebook-assembly-contract.md)

## 坐标和安装

米制，沿用底座 C 面中心原点，+Y 朝上、−Z 朝转轴。以单位变换将 mobile_usbc_fit_asset 挂到底座根。仅替换旧 palmrest_bottom_cover_mating_rim 的网格表现，保留 C 面、八处固定件、二十个扣位的逻辑及现有主板。此版侧壁使用连续梁，只给这四个 USB-C 开窗。旧侧梁的其他空段如需用作新部件开孔，须为相应机型另行制作。

| 节点 | 名义锚点或方向 |
| --- | --- |
| usbc_left_rail、usbc_right_rail | 侧壁中心 X = ±156.3 mm，Y = −13.5 mm，沿机身前后方向。 |
| usbc_left/right_port_1/2 | 开窗 10.5 × 4.6 mm，Y = −14.5 mm，Z 分别 −60、−39 mm。GLB 局部 X 指外插方向，左向 −X，右向 +X。 |
| usbc_left/right_external_anchor_1/2 | X = ±157.65 mm，位于各自开口轴心。 |
| usbc_left/right_board_anchor_1/2 | X = ±126.05 mm，Y = −16.4 mm，Z 分别 −60、−39 mm。取自主板翻面和向后 22 mm 后的接口示意位置。 |
| usbc_left/right_module、usbc_left/right_harness_1/2 | 外接小板与四条独立转接线。装配和故障教学可先解除主板端，再松开小板固定件。 |

可为 PC-128 展示接口与主板控制区的对应关系。线束表达机械走向和连接归属，供电协商、数据速率与连通性继续由既有病例规则给出。原板侧接口为示意几何，转接件只有定位关系。板端实际可插接性、卡扣与侧梁干涉、端口公差、底盖转角余量、小板固定及线束弯曲半径仍待集成核对。旧底座可以独立回退。本轮仅制作离线资源及文档。
