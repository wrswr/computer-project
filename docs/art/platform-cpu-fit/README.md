# CPU 与插座对位示意

| 平台 | 对位数据 | 可编辑场景 | 同机位渲染 |
| --- | --- | --- | --- |
| Ryzen 5 7500F × MSI PRO B650M-A WIFI | [AM5 JSON](am5-transform.json) | [Blender 工程](am5-alignment.blend) | [悬停对位](am5-alignment.png) |
| Core i5‑12400 × MSI PRO B660M-A DDR4 | [LGA1700 JSON](lga1700-transform.json) | [Blender 工程](lga1700-alignment.blend) | [悬停对位](lga1700-alignment.png) |

两套场景导入图鉴使用的主板语义 GLB 与对应 CPU GLB。板和 CPU 各自保留可编辑的网格与材质。第 1 帧展示悬停对中，第 60 帧为本模型的演示终点。两张实渲使用相对于插座中心相同的取景、比例与灯光。

## 图鉴接线

坐标以原始主板 glTF 根节点为原点，单位为米。+Y 朝向板面外侧，-Z 指向板上缘，-X 指向后置 I/O。CPU 以原始 glTF 根节点为原点，坐标与旋转按右手系解释。先应用数据中的 CPU 等比缩放和四元数，再应用位置。顶盖最终都朝 +Y。

主板与 CPU 应放在同一个保持原始板坐标的父组下。图鉴需要居中和缩放时，对两者的共同父组应用一次。源坐标下的姿态数据可直接用于 Three.js。

~~~ts
cpuRoot.scale.setScalar(fit.cpuScale)
cpuRoot.quaternion.fromArray(fit.cpuQuaternionXYZW).normalize()
cpuRoot.position.fromArray(fit.hoverPosition)
// 对位完成时从 hoverPosition 向 demoStopPosition 插值
~~~

`socketContactCenter` 是触点场的平面对中点，Y 为示意触点最高处。它取自源工程的触点场中心与运行时 GLB 的触点范围，范围包含触点偏斜，整体语义节点包围盒还包含拉杆和固定支架。CPU 在 X/Z 上以基板几何中心对中。7500F 的封装导出使用 6.35 倍比例与特殊朝向，经缩放和绕 X 轴旋转 −90° 后，基板约为 40 × 40 mm。i5‑12400 按米制原尺寸导出，绕 Y 轴旋转 +90° 使 45 mm 长边沿主板 Z 轴。标记方向用于观察，模型没有经过 OEM 防呆键和第一针机械对接校验。

`nominalSeatPosition` 记录按 CPU 底面和触点场推算的名义落座点。`demoStopPosition` 才是实际演示终点。`mode` 为 `hover-only` 时，界面应反馈「已对准插座上方」，避免显示压框闭合或安装成功。

## 近似与核对

每组使用运行时主板和 CPU 三角网格，对垂直下移路径做 41 点 BVH 相交检查。该检查提供演示路径的几何证据，仍可能遗漏采样点之间的接触或彼此完全包容的体积。游戏内拾取、动画与真实机械公差尚待验证。

AM5 的名义落座处，CPU 模型最低面比触点场最高处高约 0.12 mm，41 个采样点均未检测到三角面相交。B650M 精细材质版和标准语义版的节点名、节点变换及三角位置也已静态对照，坐标可复用。精细材质版 SHA‑256 为 `f45a4d270b0cfe65f501d6b398bcac9d8861be03ace7bfb475e2124460e049f9`。

LGA1700 源模型的压框开口短边约 35.4 mm，转正后的 CPU 短边为 37.5 mm。通往名义落座点的 41 个采样点中有 4 处发现相交，名义落座点记录到 332 对相交三角面。i5‑12400 的演示因此停在悬空位置，CPU 模型最低处高出压框及支承件最高点约 2 mm，缩短后的 41 个采样点均未检测到相交。

原始 glTF 路径、精确 SHA‑256、对位坐标与相交采样统计保存在各自 JSON。可用 [生成脚本](build.py) 以 Blender 后台两线程运行，脚本参数为 `am5` 或 `lga1700`。

平台与封装规格参考 [AMD Ryzen 5 7500F](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500F.html)、[Intel Core i5‑12400](https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html)、[MSI B650M-A WIFI](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification) 和 [MSI B660M-A DDR4](https://www.msi.com/Motherboard/PRO-B660M-A-DDR4/Specification)。
