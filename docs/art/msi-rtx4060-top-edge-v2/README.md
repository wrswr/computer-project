# RTX 4060 VENTUS 上沿阻焊材质候选 V2

[同机位对比图](comparison.jpg) · [可编辑 Blender 工程](ventus-top-edge-v2.blend) · [制作脚本](build.py) · [GLB 导出脚本](export.py) · [游戏资源](../../../public/models/msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb)

## 处理的差距

复核现有 VENTUS 2X 候选后，双风扇、七叶成对叶尖、鳍片、背板通风开孔、8-pin 接口和 3 DP + 1 HDMI 挡板已有结构覆盖，本轮没有重做这些部件。明显影响产品观感的是顶部可见的青绿色 PCB 边缘，它和该型号黑色外壳风格不协调。

V2 只把 `Black solder mask` 材质替换为中性黑色阻焊 PBR，底色为深冷黑，粗糙度 0.72，金属度 0.03。模型几何、UV 以外的数据、原点、局部轴和装配包围完全沿用已有 VENTUS 候选。没有新增品牌图案或照片贴图。

## 官方参考

- [MSI RTX 4060 VENTUS 2X BLACK 8G OC 产品页](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC)确认该型号外观语境为黑色双风扇产品，并描述 TORX FAN 4.0 与背板气流开口。已有候选已包含这些主要结构，本轮只处理 PCB 边缘颜色。
- [MSI 官方规格页](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)给出 199 × 120 × 41 mm、3 个 DisplayPort、1 个 HDMI、单个 8-pin 供电等规格。当前版本没有改变外形范围或接口。

候选是对现有无品牌教学模型外观的材质调整，不是 MSI 实物扫描或完整厂商 PBR。真实 PCB 颜色会因具体板件和涂层变化，不能从产品外观图推断维修或电气信息。

## 资源与静态验收

Blender 5.2.6 LTS，CPU 离线渲染，固定两线程。源 GLB 与运行时 GLB 均为 1,076,516 字节、14 个网格节点、23,638 个三角面、14 个材质、无内嵌图像。与已接入 VENTUS 资源几何数量和包围范围一致，运行时尺寸边界也一致。新资源 SHA-256 为 `884c8cd48f98c557ae81222f39605b1a7ba0089ea304c72b38c94601efbd873a`。

Blender 资产 QA 对候选 PCB 网格运行 `render` 轮廓检查，通过且没有错误。UV 检查关闭，因为本轮没有改 UV 或引入贴图。剩余世界原点提示是显卡道具未放在地面上，符合其作为装配零件的用法。前后渲染使用同一产品相机和同一上沿近景相机，已检查到青绿色边缘转为更中性的黑色。

## 接入、回退与限制

运行时资源位于 `/models/msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb`。`ResilientRealPcModel` 的 RTX 4060 型号专属候选路径改为 V2。其他 GPU 型号和通用候选不变，模型加载失败仍使用 V4.2 标准显卡并显示既有恢复提示。旧版 `msi-rtx4060-ventus-preview/gpu.glb` 保留。静态回退路径是把 `ventusGpu` 常量恢复为旧路径。

未运行游戏测试、构建、浏览器、性能基准或 Docker。游戏内外观、材质光照响应、拾取、装拆、显存/供电表现和真实设备兼容性尚未验收。此轮改动仅是局部材质修正，不能据此宣称整卡达到照片级复刻。
