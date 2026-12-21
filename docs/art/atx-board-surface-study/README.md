# AM5 主板整板表面候选

## 交付
- motherboard-surface.glb，5,013,280 字节，SHA-256 49425dfe0b04cc533b7678460876dd48dc313dfe1a5cb0bdc085ee8b5beea4c8。
- 基线 public/models/real-pc-pbr-candidate/motherboard.glb，4,972,656 字节，SHA-256 bc5f490359c12e21d88cdb914245b3780b6218bbecebd90399b55e227ea4e374。
- 增加 40,624 字节，约 0.82%。色彩贴图 1024²、粗糙度贴图 512²，均内嵌。几何、节点、UV、零件变换和其他贴图保留。
- [全板同机位对比](comparison.jpg) · before.png / after.png。make_surface.py 生成原创贴图和 GLB，render.py 使用 Blender 5.2.6 / Cycles 两线程、720×820、8 samples。

## 方法与边界
现有 UV 为板面平面投影。按正面零件轮廓留出间距，在裸露区域布置 26 组低对比示意走线，并叠加轻微阻焊色差与粗糙度变化。保留原有丝印几何及贴图来源。布局参考 [ASUS 产品页](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/) 和 [官方布局手册](https://dlcdnets.asus.com/pub/ASUS/mb/Socket%20AM5/TUF%20GAMING%20B650-PLUS/G21903_TUF_GAMING_B650-PLUS_UM_V3_WEB.pdf)。

走线为原创视觉示意，未还原实际电气网络或多层布线。全板对比变化较轻，正常观看距离的收益有限。建议保留独立候选，暂不替换默认资源，停止继续堆叠微细节。游戏光照、贴图过滤及实际性能尚未验证。

未修改游戏源码或默认资源，未运行游戏测试、构建、浏览器或 Docker。
