# AMD Radeon RX 6800 XT 照片参考样件

状态：独立教学/观察候选。未接入游戏。未运行 Blender 资产 QA、GLB 重导入检查、游戏测试、构建或浏览器。

## 交付

- `rx6800xt-photo-reference.blend` 可编辑 Blender 工程
- `rx6800xt-photo-reference.glb` 两面均使用照片纹理的 GLB，1,345,516 bytes，SHA-256 `E9FF04EF197C29E577FCFFC66B38E033429C5B28F103204BADFDBAC45A6FAACF`
- `build_scene.py` Blender 场景建模、材质和导出脚本
- `prepare_and_build.py` 原照裁切并调用 Blender 生成工程、渲染和 GLB 的脚本
- `render-front.png`、`render-back.png`、`render-three_quarter.png` 三张参考渲染
- `rx6800xt-front.jpg`、`rx6800xt-back.jpg` 来源原图副本，及 `texture-front.jpg`、`texture-back.jpg` 裁切纹理

Blender 版本为本机 Blender 5.2.6 LTS。渲染仅用于展示照片映射与体块近似，不构成资产验收。

## 照片来源和许可

摄影者：**Vitaly Zdanevich**。两张来源图片均标示 **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**。

- 正面：[AMD Radeon RX 6800 XT 公版正面照片](https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-front.jpg)，1280 × 612 px
- 背面：[AMD Radeon RX 6800 XT 公版背面照片](https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-back.jpg)，1280 × 963 px
- 许可：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

照片已从原图裁去周围背景，再分别映射到样件的正反平面。模型、含照片的 GLB、工程文件和渲染图均按 CC BY-SA 4.0 提供，后续分发应保留摄影者署名、来源链接、许可链接和改动说明，并遵循相同方式共享条款。Blender 工程内也附有 `PHOTO_LICENSE_AND_ATTRIBUTION` 文本块。

## 结构与适用边界

样件准确标为 **AMD Radeon RX 6800 XT 公版参考**，不代表 RX 6600/6600 XT 或 AIB 厂商 SKU。照片正面可见三风扇，背面可见背板、支撑结构及标签区域。模型用两张照片表达卡体两面，另以简单几何近似卡体厚度、风扇外缘、PCIe 接触条、后挡板接口凹位和上缘散热鳍片。风扇叶片和背板细节主要来自照片纹理。

代码使用约 **267 × 120 × 50 mm** 的教学代理尺寸，属于建模比例假设，未以官方机械图校验。挡板开口、PCIe 接触片数量和位置、散热器内部、PCB/供电接口及所有内部电气结构均未按精确 CAD 重建。不得用于装配兼容、针脚/线序、性能、维修病因或评分判定。面片映射存在拍摄透视和透视裁切差异，近看可见照片与近似几何之间的接缝。

## 静态文件记录

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| `rx6800xt-photo-reference.glb` | 1,345,516 B | `E9FF04EF197C29E577FCFFC66B38E033429C5B28F103204BADFDBAC45A6FAACF` |
| `rx6800xt-photo-reference.blend` | 609,119 B | `2236EEA666EBD79DA2313D8CD2C1483CCEC50276C5EF0F2395C136B58EE86DF9` |
| `build_scene.py` | 11,475 B | `1D77E72344F85E4ECD36C702B93A9296EB1524AC2780D050DFC63DD08128907B` |
| `prepare_and_build.py` | 1,021 B | `C2433200735C497B95FD37D48502563E13BB5C8D770FF9A8F7085A026997FE95` |

这里只核对了文件存在、大小和哈希。按要求未运行资产 QA，也未做 GLB 重导入、游戏内外观/性能、真实机身尺度或许可衍生品法律审查。
