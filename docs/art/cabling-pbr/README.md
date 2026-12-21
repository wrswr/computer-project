# 供电线束 PBR 试制

## 结论

保留独立试制，不替换现有候选。整体和插头视角的改善很小，放大后法线呈现较宽的斜纹，尚不足以表达可信的编织纤维。按本轮要求停止继续微调。现有标准、原候选及回退机制均未改变。若后续需要接入，须先取得可辨识的编织效果，再决定是否更新候选路径。

## 资源与对比

- `cabling-pbr.blend` 为可编辑工程，`cabling-pbr.glb` 为独立导出。贴图已内嵌，源图与生成脚本保留在本目录。
- `comparison.jpg` 为同机位整体、连接器和线束近景，左为原候选，右为试制。原图为 `before-*.png` 和 `after-*.png`。
- 基于 `docs/art/harness-detail-refinement/harness-candidate.blend`。保留原几何、连接器端子与卡扣、局部坐标、九个形变目标和原装拆范围。线束表面增加沿线 UV 与基础色、粗糙度、法线贴图。插头仍为原结构，没有重新定义针序。
- 试制 GLB 3,059,520 字节，16,288 三角面，3 张内嵌图片，9 个形变目标。原候选 2,667,500 字节，增加 392,020 字节。SHA-256 为 `35e39a24b0b57fc32f0f35af60b51aede4014d17a97451cd9eb8be6633c00379`。
- 使用 Blender 5.2.6，两线程离线建模、导出与渲染。 `maps.py` 生成贴图，`build.py` 从上述源工程制作候选，`export.py` 导出 GLB，`render.py` 与 `render_braid.py` 生成同机位图。

## 参考与适用范围

[Corsair Type 4 individually sleeved cable kit](https://www.corsair.com/us/en/p/pc-components-accessories/cp-8920377/elite-premium-individually-sleeved-type-4-psu-cables-pro-kit-black-cp-8920377) 用作独立包覆线与理线梳的外观参考。该产品的电源端定义具有型号适用范围，不能据此推断其他电源的针序或互换性。试制纹理为原创程序图案，未使用产品照片。连接器与端子是教学近似，未建立厂商级线序、压接或材料认证。

## 集成边界

现有独立候选仍为 `/models/real-pc-cabling-candidate/powerCabling.glb`，加载层保留标准资源失败回退。试制未复制到 public，未改加载层。没有运行游戏、测试、构建、浏览器或 Docker。游戏内可读性和性能尚未实测。
