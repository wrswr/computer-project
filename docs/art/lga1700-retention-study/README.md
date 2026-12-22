# MSI B660M-A DDR4 开盖对位候选

[主板 GLB](b660m-retention.glb) · [可编辑 Blender 工程](b660m-retention.blend) · [开盖实渲](open-retention.png) · [变换 JSON](retention-transform.json) · [生成脚本](build.py)

沿用图鉴 B660M 主板与 i5‑12400 的坐标和比例。插座底座和触点保留在 `msi-b660m-cpu-socket-lga1700` 分组。原有合并钢件拆成固定支撑、金属压框和释放拉杆。压框沿用原工程外形，拉杆和铰链作了教学简化，四个示意固定件沿板面各向外移 0.5 mm。

## 前端变换

GLB 初始姿态为空插座、压框与拉杆闭合。CPU 使用 JSON 中引用的已有独立资源。节点原点、位置和角度均以原始主板 glTF 坐标表示，单位为米。+Y 朝板面外，-Z 朝主板上边。两转轴沿各节点本地 +X，初始旋转为零。

| 枢轴节点 | 主板局部原点 XYZ | 开启角 |
| --- | --- | ---: |
| `msi-b660m-ilm-release-lever-pivot` | `[0.022, 0.00425, -0.070]` | −110° |
| `msi-b660m-ilm-load-plate-pivot` | `[0, 0.00425, -0.070]` | −95° |

先将 CPU 放在 `cpuParkPosition`，保持 CPU 在压框扫掠范围上方。依次抬拉杆、开压框，再沿 +Y 轴反方向把 CPU 从 `cpuParkPosition` 移至 `cpuHoverPosition` 和 `cpuDemoStopPosition`。复位时先沿原路抬走 CPU，再依次关闭压框和拉杆。Blender 的第 1、24、48、60、72 帧对应这些位置。GLB 提供可转动节点，关键帧保存在 Blender 工程内。

## 碰撞边界

| 姿态 | Blender 三角网格采样结果 |
| --- | --- |
| 开盖后，CPU 原点 Y 从 65 mm 下移至 25 mm | 21 个采样点均未发现相交 |
| 开盖后，CPU 原点 Y 从 25 mm 下移至演示终点 5.4585 mm | 41 个采样点均未发现相交 |
| 开盖后，继续下移至名义落座 Y = 4.43 mm | CPU 底部示意贴片与插座示意触点出现 130 对相交三角面 |
| 在演示终点闭合机构 | 检出 164 对相交三角面 |
| 在名义落座点闭合机构 | 检出 332 对相交三角面，其中 202 对涉及压框 |

CPU 使用 `cpuDemoStopPosition` 作为可见下移终点，比名义落座高约 **1.03 mm**。该候选适合开盖对位展示，CPU 在位时的闭盖机械适配仍未解决。采样仅覆盖列出的直线下移和闭合终点，开启角、压紧行程、锁扣弹性与真实机械公差均为教学边界。

GLB 为 4,825,180 字节，89,801 三角面、29 网格、16 材质、78 个 primitive。SHA‑256 为 `031f0aacd5a9238e2db5a25d5e11f54b80faca157d942b0634a8a067a38d49f3`。

真实机构的操作顺序见 [MSI B660M-A DDR4 官方手册的 CPU Socket 章节](https://download-2.msi.com/archive/mnu_exe/mb/PROB660M-AWIFIDDR4_PROB660M-ADDR4.pdf#page=12)。CPU 封装尺寸参考 [Intel Core i5‑12400 官方规格](https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html)。现有资源的原始变换记录见 [LGA1700 对位说明](../platform-cpu-fit/README.md)。
