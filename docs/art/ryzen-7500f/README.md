# Ryzen 5 7500F 封装候选

## 来源与范围

- [AMD Ryzen 5 7500F 官方规格](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500F.html)确认 Raphael、AM5、6 核 12 线程和需要独立显卡。托盘产品 ID 为 100-000000597。
- [AMD AM5 快速指南](https://www.amd.com/content/dam/amd/en/documents/partner-hub/ryzen/amd-socket-am5-quick-reference-guide.pdf)提供平台参考。
- [7500F 实物外观参考](https://api.gunes.net/Content/UrunResimleri/d1d9b7d4-8e8a-4aae-a604-d711a875cc6d.jpg)用于观察顶盖凹口和印字布局。照片未打包。
- 40 mm 方形封装、顶盖厚度、凹口、贴片元件与底面焊盘采用教学近似。焊盘排列不是针脚定义，印字含教学样品标记。AM5 弹性触点位于主板插座，处理器底部为平面焊盘。

## 资源与集成

- `ryzen-7500f.blend` 为可编辑分件源，`build.py` 为生成导出脚本，`nickel-roughness.png` 为原创加工纹粗糙度图。
- `angle.png`、`top.png`、`underside.png` 为双线程离线渲染。
- 游戏资源 `public/models/ryzen-7500f-preview/cpu.glb`，1138476 字节，SHA-256 `91FA9553B01A41A6C00F5D56BF240BAB68B296600E8642839AADF3D192231CB2`。
- 仅目录 ID `cpu-r5-7500f` 且选中 AM5 主板时使用。导出沿用 V4.2 CPU 局部坐标与 6.35 比例，失败回退标准 CPU。其他型号与旧资源路径保持原样。
- 继续使用现有 CPU 拾取与装拆路径。顶盖与插座的实际间隙、装配画面和性能待游戏内验证。本轮未运行游戏测试、构建、浏览器或 Docker。
