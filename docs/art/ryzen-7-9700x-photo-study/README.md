# AMD Ryzen 7 9700X 外观教学样件

## 交付文件

- `build_scene.py`：可复现的 Blender 生成、保存、GLB 导出和渲染脚本。
- `ryzen-9700x.blend`：可编辑分件源工程。
- `ryzen-9700x.glb`：脚本按既有 PC WORLD AM5 CPU 局部坐标及 6.35 转换生成。后续已接入独立图鉴与整机挑战的同型号近似展示。
- `top.png`、`angle.png`、`underside.png`：顶视、斜视和底面渲染。
- `nickel-roughness.png`：原创程序生成的顶盖粗糙度纹理，已嵌入 Blender 工程及 GLB。
- `build.log`：Blender 5.2.6 LTS 离线生成日志。

![Ryzen 7 9700X 斜视图](angle.png)

## 规格来源与尺寸边界

- [AMD Ryzen 7 9700X 官方规格页](https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html)确认型号、Granite Ridge AM5、Zen 5、8 核 16 线程、产品 ID `100-000001404` 和其他处理器规格。该公开页没有列出封装外廓尺寸或顶盖厚度。
- [AMD Socket AM5 快速指南](https://www.amd.com/content/dam/amd/en/documents/partner-hub/ryzen/amd-socket-am5-quick-reference-guide.pdf)用于确认 AM5 平台及 1718-pin LGA 类型，不能据此推断精确封装外形。
- AM5 约 40 × 40 mm 的封装尺寸参考 [WikiChip AM5 页面](https://chipswiki.org/Amd/packages/am5)，属于二手规格汇总，不是 AMD 官方尺寸图。本模型将其作为封装外缘比例依据。顶盖厚度、板厚、凹口尺寸、焊盘节距及贴片元件均为近似教学尺寸，未按 AMD 机械图核准。
- [Wikimedia Commons 的 AMD Ryzen 7 9700X 分类](https://commons.wikimedia.org/wiki/Category:AMD_Ryzen_7_9700X)含准确型号的公开视频截帧。所见文件页将一张截帧标为 CC BY 3.0，但同时显示 `License review needed`。该图未下载、未嵌入、未纹理映射，也未作为模型衍生素材使用，仅作为“存在准确型号影像”的来源线索。模型表面、加工纹理和印字均为原创程序生成近似。

## 近似与教学限制

这是按 AM5 外形比例制作的通用 Ryzen 9000 风格外壳样件，不是 AMD 官方 CAD、实物扫描或经 AMD 认可的模型。9700X 产品标记为教学刻字近似，不保证零售批次字体、排版、颜色和激光工艺一致。底部为平面 LGA 焊盘示意，未表达真实 1718 焊盘的准确针脚/电气定义。AM5 弹性触点位于主板插座，处理器本体为平面焊盘。集显、CCD/I/O Die 等内部结构不从外壳臆造。

本轮仅制作离线资产与三张渲染，没有运行 blender-asset-qa、GLB 重导入验证、游戏测试、项目构建、浏览器走查或 Docker。实际封装尺寸、文字外观、材质、底面焊盘布局、模型在游戏里的位置与视觉效果仍待独立验证。

## 文件摘要

Blender：5.2.6 LTS，CPU 渲染固定 2 线程，800 × 650，Cycles 16 samples。工程和 GLB 的精确字节数与 SHA-256 见下表。

| 文件 | 字节数 | SHA-256 |
|---|---:|---|
| `ryzen-9700x.blend` | 346138 | `8E67DFF50C7D020E0A059A94A67D5E7B666B6E33EA7FA5D257B137D301EE98CB` |
| `ryzen-9700x.glb` | 1131068 | `62D3BA6DA8BE4F5481346CAA6D20B322CD3F4C8FB68A972A36475D730F542658` |
| `build_scene.py` | 9659 | `A1C8853A3B3BF2BDD4903EF06AECF02778240FAF5A2CD9780F394FA625813219` |
| `top.png` | 597299 | `4141E509528078C4D7D7871A2E2EF1FE3DAF2351689931BBEADBF5583308096B` |
| `angle.png` | 535833 | `795169564F7FBB176640B42AB3ABCFC7E45094C4A6AB124F9A4C72E74502DB8C` |
| `underside.png` | 710771 | `2AC17810EAC73332993CC88CBE618A2781571F65FC1069F1ED38A29F5A4BB418` |
| `nickel-roughness.png` | 135707 | `6F107E0B1F1A6747A960ABDCDC28C7A45B08179AF5A2B1D633B7BE4F8A2AC637` |

## 图鉴参考接入（静态）

独立副本登记于 `src/components/atlas-model-catalog.ts` 的 `reference-ryzen-7-9700x-photo-study`，并由 `src/components/AtlasModelViewer.tsx` 的 CPU「观察型号」列表提供。运行资源为 `public/models/ryzen-9700x-photo-study/cpu.glb`。整机挑战选中已有的 `cpu-r7-9700x` 时也会尝试使用该外观，失败时回退标准 CPU 示意。默认选件、兼容、模拟和评分保持原样。入口列出 AMD 官方规格/AM5 指南，并说明准确型号 Commons 截帧带许可复核提示、未用于纹理。副本 SHA-256 与本目录 GLB 一致，见 `public/models/ryzen-9700x-photo-study/ATTRIBUTION.md`。

本接入只做静态源码与文件核对，未运行构建、测试、浏览器或资产 QA。
