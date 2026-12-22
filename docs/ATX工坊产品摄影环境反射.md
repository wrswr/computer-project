# ATX 工坊产品摄影环境反射

## 设计

只有 `RealAssemblyWorkshop` 将 `<StudioEnvironment variant="workshop-product" />` 用于自身 Canvas。它使用共享环境组件提供的 PMREM 生命周期，但生成独立的产品摄影环境。程序场景包含中性暗色包围面、宽顶柔光面、竖向主反射条、冷色侧缘条和正面柔和补光面。PMREM 生成完成后，临时场景及其几何/材质即时释放。灯面只提供静态环境反射与环境照明，不新增逐帧灯光、shadow pass 或网络资源。

缓存为 `WeakMap<WebGLRenderer, Map<environmentType:size, CachedEnvironment>>`。每个 renderer/type/尺寸独立引用计数，Balanced 使用 64、Cinematic 使用 128。最后一个消费者卸载时释放 WebGLRenderTarget 并删除缓存条目。环境生成失败时工作台再获取原 `RoomEnvironment` 作为回退。

Performance 档不生成或绑定任何环境贴图，继续由原主光、填充光、轮廓光与低档渲染设置工作。三个档位仅通过环境反射强度区分。其他调用 `<StudioEnvironment />` 的场景仍使用原 RoomEnvironment 和原强度。

## 离线与实时边界

Blender 整机讨论图使用真实 Area Light，拥有可见软箱投影和机内补光。Three.js 版本只将同类反射形状烘焙到 PMREM，现有方向光负责直射高光与阴影。两者的 BRDF、色彩管理、透明排序和曝光不同，离线图不是实时画面的准确预览。

## 待验收

当前仅源码完成，未运行构建、游戏测试、浏览器、资产 QA 或 Docker。测试恢复后需复核 Balanced/Cinematic 资源创建与 PMREM 释放、失败时 RoomEnvironment 回退、Performance 不创建环境、React StrictMode 挂载/卸载、切档和关闭工坊后的引用计数，以及玻璃、阳极金属、网孔在实际显示器上的色彩与拾取。不能由源码静态判断视觉强度或真实 GPU 开销。
