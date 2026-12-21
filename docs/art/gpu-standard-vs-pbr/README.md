# GPU 标准版与 PBR 候选对比

[同机位对比](comparison.jpg) · [标准版](standard.png) · [候选](pbr.png)

左侧来自 `public/models/real-pc-v42-staging/gpu.glb`，右侧来自 `public/models/real-pc-gpu-v2-candidate/gpu.glb`。两者通过 Blender 导入，使用同一正交相机、灯光、曝光与背景。候选同时包含几何精修和 PBR，差异不能单独归因于贴图。

## 可见差异

- 候选风罩有分段肩部，叶片有弯曲与轮毂层次，标准版叶片更简化。
- 侧边散热鳍片与挡板细节有所变化。当前角度可看见风扇面与部分边缘。
- 低分辨率下细微粗糙度变化难以辨认。产品摄影灯光使部分金属和塑料偏亮，背面、供电接口与真实装机遮挡未在此图展示。

## 重现与边界

运行 Blender 5.2.6 的 `render.py`，使用 CPU 两线程、640×440、Cycles 8 samples 和降噪。脚本只写本目录的渲染图。游戏内色彩、交互与性能仍待实机确认。未修改默认资源，未运行游戏测试、构建、浏览器或 Docker。
