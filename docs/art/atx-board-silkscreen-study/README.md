# AM5 主板 CPU–DIMM 区域精修候选

## 交付
- motherboard-study.glb：5,024,396 字节，SHA-256 bf91b89db64e684926264cd9f5a72b97dfbc000e3f053871dd8b6fae32d462ee。
- 基于 public/models/real-pc-pbr-candidate/motherboard.glb，4,972,656 字节，SHA-256 bc5f490359c12e21d88cdb914245b3780b6218bbecebd90399b55e227ea4e374。
- 体积增加 51,740 字节，约 1.04%。新增走线、过孔、丝印刻线三组静态网格，原网格、UV、贴图和变换保留。
- [区域位置](location.jpg) · [同机位对比](comparison.jpg)。原始图为 before.png、after.png。
- make_candidate.py 生成资源，render.py 使用 Blender 5.2.6 / Cycles 两线程、720×680、8 samples。overview.py 生成全板视图。

## 参考与限制
参考 [ASUS 产品页](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/) 和 [官方布局手册](https://dlcdnets.asus.com/pub/ASUS/mb/Socket%20AM5/TUF%20GAMING%20B650-PLUS/G21903_TUF_GAMING_B650-PLUS_UM_V3_WEB.pdf) 的 CPU、内存槽相对位置。走线为原创示意，未复制官方图纹或商标，未还原实际 DDR5 网络、阻抗或内层布线。

细节位于现有主板上 CPU 与 DIMM 之间的可见区域。表面走线采用低对比度，接近阻焊覆盖铜线的观感。渲染展示的是局部近景，正常游戏距离的收益可能很小。新增表面网格与原板面间距很小，远距离深度精度、游戏光照和点选表现尚未实测。建议保留为独立候选，暂不替换默认资源。

未修改游戏源码或默认资源，未运行游戏测试、构建、浏览器或 Docker。
