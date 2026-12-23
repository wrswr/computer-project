# Ryzen 5 5600G AM4 PGA 原创教学样件

本目录包含一版可编辑 Blender CPU 外观样件，展示 AM4 桌面处理器顶盖、基板和底面 PGA 插针。它是基于公开规格制作的外观近似，没有使用或复刻实物照片，不代表 AMD CAD 或精确针脚定义。

## 文件

- `build_scene.py`：从空场景生成模型、材质、顶视/底视/斜视渲染及 GLB。
- `render_bottom.py`：从保存的 Blend 重出底面图，关闭摄影地面并添加柔和底部补光。
- `ryzen-5-5600g-am4-pga.blend`：Blender 5.2.6 LTS 可编辑工程，含摄影灯光、背景、标签和 CPU 结构。
- `ryzen-5-5600g-am4-pga.glb`：CPU 部件模型，排除摄影背景、相机和灯光。
- `5600g-top.png`、`5600g-bottom.png`、`5600g-oblique.png`：顶面、针脚面和斜视离线渲染。

## 坐标、依据与边界

- Blender 源场景使用米制单位，原点在封装中心，顶盖朝 Blender `+Z`。GLB 使用 glTF Y-up，封装平面为 XZ，顶盖法线朝 glTF `+Y`，针脚侧朝 `-Y`。装机接线绕局部 X 轴旋转 `+90°`，把顶盖 `+Y` 映射到 V4.2 主板 `+Z`，再使用既有 6.35 场景缩放。此坐标适配仅供视觉展示。
- [AMD Ryzen 5 5600G 官方产品页](https://www.amd.com/en/products/apu/amd-ryzen-5-5600g)：型号与 AM4 插槽依据。AMD 页面没有提供本型号可下载机械 CAD 或完整封装图。
- [AMD AM4 平台页](https://www.amd.com/en/products/processors/chipsets/am4.html)：平台范围依据。
- [TechPowerUp 的 AM4 PGA 技术报道](https://www.techpowerup.com/221270/more-amd-socket-am4-technical-details-emerge)：作为 AM4 是处理器侧 PGA、平台触点数为 1331 的二手技术参考。该数量不代表本模型复现了实际针位。
- [零售商发布的 5600G 商品资料 PDF](https://5.imimg.com/data5/SELLER/Doc/2023/8/338981372/LX/QI/BI/83984601/amd-ryzen-5-5600g-desktop-processor-with-radeon-graphics-and-3-years-warranty.pdf)：列出约 40 × 40 mm 的商品尺寸信息，属于零售资料而非 AMD 工程图。模型基板据此采用约 40 × 40 mm 教学尺寸。

模型以规则针阵作视觉示意，当前生成 825 根针，留出四角空位。针距、针径、针长、针位分布、实际缺针/防呆图案、顶盖大小/厚度、基板厚度和边角标记都为近似值。顶盖字样是为识别型号原创的示意排字，不声称与量产激光刻字相同。模型不能用于真实 CPU 安装、针脚维修或电气测试。

首轮渲染曾过曝，且底视图被摄影地面挡住。本版已降低棚拍灯光并单独重出底视图。三张图片仅为离线观感预览，未执行 Blender 资产 QA、GLB 重导入验收或游戏内验证。

## 资源记录

- Blender：5.2.6 LTS，离线 CPU 两线程生成。
- GLB：SHA-256 `6AC5DF2CC882DE1BFCB36D4A993C15943C2973C7864F06FA301F83DEE470F632`。
- Blend：SHA-256 `3DF9EDA301C8F36415CAAA2B50FC971ECC842024A416BF9B3115E7ED8279A5A1`。
