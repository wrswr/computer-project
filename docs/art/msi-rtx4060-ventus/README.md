# MSI RTX 4060 VENTUS 2X 候选

## 依据

- [MSI 产品页与外观](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC)
- [MSI 规格](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)列出 199 × 120 × 41 mm、3 DP + 1 HDMI、1 个 8-pin。
- [官方风扇面参考](https://storage-asset.msi.com/global/picture/image/feature/vga/NVIDIA/RTX-4060-VENTUS-2X-BLACK-8G/images/msi-rtx4060-ventus-2x-black-8g-kv.png) · [背板参考](https://storage-asset.msi.com/global/picture/image/feature/vga/NVIDIA/RTX-4060-VENTUS-2X-BLACK-8G/images/msi-rtx4060-ventus-2x-black-8g-backplate.jpg)
- 参考图未嵌入模型。风罩、扇叶、成对叶尖、鳍片、背板和端口采用原创近似几何。PCB 布局、触点、线束插接与端口细节没有厂商机械图或拆解尺寸支持。不能用作维修针序或机械公差依据。

## 资源

- `ventus-4060.blend` 保留可编辑分件，`build.py` 负责生成与导出。
- `fan.png`、`back.png`、`io.png` 为双线程离线渲染。
- 游戏资源 `public/models/msi-rtx4060-ventus-preview/gpu.glb`，1076480 字节。
- SHA-256 `1265D7A56A2BFE42F826E23DB701DA34AB5E7A60F29D7019E6BF98B2A282401E`。
- 导出按材质合并静态网格。源工程以米建模，沿用 V4.2 GPU 局部坐标、轴向和 6.35 场景比例。外包围与连接器为近似，未按实物公差测量。

## 接入

仅整机预览选中 `gpu-rtx-4060` 时加载此候选。加载失败回退标准显卡并提供重试。其他型号、A380 与原 GPU 候选路径保持原逻辑。沿用现有拾取、装拆与供电线束接口约定。

游戏内插槽、挡板、8-pin 线束净空和性能待实机验证。未运行游戏测试、构建、浏览器或 Docker。
