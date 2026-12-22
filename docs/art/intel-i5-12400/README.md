# Intel Core i5-12400 观察模型

独立原创 Blender 教学候选。源工程 `intel-i5-12400.blend`，生成脚本 `build.py`，导出 `intel-i5-12400.glb`。正面、斜视、底面实渲分别为 `top.png`、`angle.png`、`underside.png`。

观察资源位于 `public/models/intel-i5-12400-preview/cpu.glb`，SHA-256 为 `b54ef45ecf0c51c3eb1e503a28a0acf41ccb2418c054808bd5280b64dcf9c05e`，1,494,340 字节。以米为单位，glTF Y 向上，原点位于封装中心附近。独立观察使用，不接入 AM5 装配。

## 依据与边界

- [Intel i5-12400 官方规格](https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html) 确认 FCLGA1700 与 45.0 × 37.5 mm 封装尺寸。
- [HardwarEsfera 实物评测](https://hardwaresfera.com/en/analisis/procesadores/intel-i5-12400-review/) 和 [The FPS Review](https://www.thefpsreview.com/2022/02/22/intel-core-i5-12400-cpu-performance-review/) 用于外观参考，照片未嵌入资源。
- LGA1700 的长方形封装与 AM5 不同，两者触点均位于主板插座，CPU 底面为焊盘。不能互换插座。
- 顶盖轮廓、定位缺口、激光文字和底面阵列为教学近似，未核实具体批次丝印、真实触点坐标与针序。工程中的程序噪声法线用于渲染，GLB 使用基础 PBR 材质。
- Blender 5.2.6 后台两线程生成。模型未进行游戏内拾取或性能验收。
