# AMD Ryzen 5 8600G

## 来源

- [AMD 官方规格](https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html)确认 AM5、Radeon 760M、8 个图形核心、65 W 默认 TDP。集显是封装内部功能，无法从顶盖外形判断。
- [GamesRadar 实物照片](https://www.gamesradar.com/hardware/desktop-pc/amd-ryzen-5-8600g-review/) · [顶盖照片](https://cdn.mos.cms.futurecdn.net/3HmEGSkm64cHiNrt5bU3dh.jpg) · [底面照片](https://cdn.mos.cms.futurecdn.net/FCH85CiodwiEQgK4Zs4rug.jpg)用于观察标记、顶盖凹口和焊盘。
- [AMD AM5 平台指南](https://www.amd.com/content/dam/amd/en/documents/partner-hub/ryzen/amd-socket-am5-quick-reference-guide.pdf)提供平台参考。

## 文件

- `ryzen-8600g.blend` 可编辑分件，`build.py` 生成、导出与渲染，`nickel-roughness.png` 为原创粗糙度图。
- `top.png`、`angle.png`、`underside.png` 为双线程离线渲染。
- `public/models/ryzen-8600g-preview/cpu.glb` 为游戏资源，1,177,164 字节，8 个材质网格，15,159 个三角面，内嵌 1 张粗糙度图。
- SHA-256 `824D65C7E5727F6C9B24D122AF00972BCA6225953E9C68B78E3AA9C02F920EBA`。

## 接入与限制

仅选中 `cpu-r5-8600g` 时按现有 AM5 预览路径加载，失败回退标准 CPU。整机入口现有逻辑仅在 AM5 主板下传入 CPU 型号。沿用 7500F 的局部坐标、6.35 比例、拾取和装拆路径。标准资源保留。

顶盖、40 mm 封装、边缘缺口、贴片及焊盘为教学近似。焊盘场不是电气针序图；AM5 弹性触点在主板插座内。标记采用简化字体并标明教学样品。照片未打包，内部芯片未外露。实际插座间隙、游戏内拾取与性能仍待授权后验证。

仅离线建模与静态接线，未运行游戏测试、构建、浏览器或 Docker。
