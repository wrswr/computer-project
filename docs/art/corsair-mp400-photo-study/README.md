# Corsair MP400 4 TB photo-texture study

独立的 Corsair MP400 实拍纹理观察样件。照片所示具体样品为 4 TB MP400，不能套用于其他容量或修订版本。

## 交付文件

- `corsair-mp400-photo-study.blend` — 可编辑的 low-poly M.2 2280 样件场景。
- `corsair-mp400-photo-study.glb` — 两面照片纹理嵌入的独立 GLB。
- `prepare_textures.py` — 图像缩放及卡边透明蒙版生成。
- `build_asset.py` — Blender 建模、正反/斜视渲染、GLB 导出和静态网格统计。
- `corsair-front.png`、`corsair-back.png`、`corsair-angle.png` — Blender 实渲。
- `source/` — Commons 1280px 原始预览图。`textures/` — 模型用处理图。

## 图片来源与许可

两张图片均由 **PantheraLeo1359531** 上传至 Wikimedia Commons，文件页标记为 **CC BY 4.0**。该许可允许分享与改编，要求适当署名、提供许可链接，并说明所做修改。

- [Corsair MP400 20211221 01.png](https://commons.wikimedia.org/wiki/File:Corsair_MP400_20211221_01.png) — Commons 说明为 M.2 SSD Corsair MP400 正面照片。
- [Corsair MP400 20211221 02.png](https://commons.wikimedia.org/wiki/File:Corsair_MP400_20211221_02.png) — 图片元数据标题标注为背面照片。
- [CC BY 4.0 许可文本](https://creativecommons.org/licenses/by/4.0/)。

建议署名为：“Corsair MP400 正反面照片，PantheraLeo1359531 摄，Wikimedia Commons，CC BY 4.0。为本独立观察样件进行了缩放，并将卡边区域改为透明，以显示单独建模的 M.2 接点。此资产改编自照片，未暗示摄影者背书。”

## 图片处理和模型边界

使用 Commons 的 1280px 预览图，不下载 7,000px 级原图。`prepare_textures.py` 将两图缩放至 1024 × 292 px，并把右端约 3.5 mm 的接点区域设为透明，便于独立呈现实体金色接点和贯穿板体的 M-key 缺口。贴图包括 Corsair 品牌标志、产品名称和芯片外观，授权与署名随本目录保留。

Commons 文件说明给出 M.2 2280、80 × 22 × 3 mm 以及 4 TB 样品信息。模型按此创建近似尺寸，使用独立的板体、M-key 缺口、正反面接点几何，照片承担大部分可见表面细节。接点数量/电气布局、缺口公差、芯片内部和热结构没有按制造图验证，不能作为针脚图或维修尺寸图。

## 静态 QA

Blender 5.2.6 LTS，CPU 两线程，Cycles 16 samples，无降噪。模型包含 5 个网格对象、820 个三角面，静态统计为 0 条非流形边、0 个退化面，名义尺寸 80 × 22 × 3 mm。GLB 容量 1,039,432 字节，包含两张内嵌 PNG 图片与两个纹理。SHA-256 为 `d73b84de917df2bfe12a5b8efd77d94a3af53e72d2d46c3e0a23e22866fded78`。正面、背面、斜视图已目视检查，照片纹理和卡边接点位置可读。未运行游戏构建、测试、浏览器或 Docker，亦未接入业务目录。

图鉴的存储观察菜单提供独立样件入口，并展示照片署名和许可。公开资源位于 `public/models/corsair-mp400-photo-study/storage.glb`。此入口不参与装机兼容与评分，游戏内加载与画面仍待验收。

当前是照片表面映射试点，并非完整微观实体复刻。斜视中能看到平面贴图特征，照片细节会受 1024px 纹理分辨率影响。
