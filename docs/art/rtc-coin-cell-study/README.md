# CR2032 RTC 纽扣电池与可更换电池座样件

## 交付

- `rtc-holder.blend` 可编辑 Blender 工程
- `rtc-holder.glb` 游戏侧可用的静态 GLB，约 346 KB
- `rtc-holder.png` Blender 实渲图
- `build.py` 可重复生成 Blender 工程、渲染图与 GLB
- `mapping.json` 坐标、尺寸、语义节点和 SHA-256

![CR2032 电池与可更换电池座样件](rtc-holder.png)

## 结构与朝向

样件把纽扣电池拆成独立对象 `cr2032-negative-can`、`cr2032-positive-cap` 和 `cr2032-insulating-gasket`。正极大面朝 +Z，负极底面朝 −Z。座体展示底部负极触点、侧边弹片、支撑/限位耳以及一个朝上的正极接触点。图中 PCB 箭头表示将电池从弹片一侧（+X）抬离的教学方向。实际拆换前须确认断电状态和本机手册操作方法，避免金属工具同时接触两极。

坐标为 Blender 米制，板面约 42 × 36 mm，电池名义尺寸 20 × 3.2 mm。模型高度约 6.38 mm。电池尺寸按 CR2032 通用规格设置，非品牌电池外观复刻。

## 可复用节点

| 节点 | 用途 |
| --- | --- |
| `rtc-board-reference` | 独立教学板参考面，不代表某款主板 PCB |
| `holder-base-seat` | 电池座承托底部 |
| `holder-negative-contact` | 下方负极触点，接触电池底面 |
| `holder-positive-contact` | 上方正极接触点 |
| `holder-spring-contact` | 侧向弹片，形成取放边 |
| `holder-release-lip` | 释放/抬起示意片 |
| `cr2032-negative-can` | 独立电池金属罐体 |
| `cr2032-positive-cap` | 电池正极顶面 |
| `cr2032-insulating-gasket` | 顶面与外壳边缘绝缘环示意 |
| `battery-lift-direction_curve` | 抬起方向标记 |

导出 GLB 的静态网格实际统计为 5,620 个三角面、20 个 Blender 网格对象；GLB 内有 24 个 glTF mesh 记录。资源包仅含几何和内嵌材质，没有纹理图像或动画。

## 适用范围和限制

这是三点限位、电池可从一侧抬起的通用教学样件。不同主板可能使用不同座体、夹片、方向、固定方式，或用线束连接的电池包。它没有按 MSI PRO B660M-A DDR4 的实拍尺寸或具体电池座轮廓校准，也没有作为该板的替换件或板载安装位置验证。此资产应独立呈现，不能直接宣称是该主板的真实结构。

正负触点与弹片仅为结构示意。该样件没有模拟电池电化学、RTC 电路、电接触阻抗、弹簧力、寿命或维修工具。模型未表示真实厂商的精确金属厚度、冲压模具、卡扣行程和 PCB 走线。

## 可核查来源

- Energizer CR2032 datasheet 给出标准外形尺寸。直径 20.00 mm、最大高度 3.20 mm，规格表还列明最小尺寸公差。[Energizer CR2032 Product Datasheet](https://energizer.com/wp-content/uploads/2025/01/cr2032.pdf)
- Panasonic CR2032 产品规格同样列出直径 20.0 mm、高度 3.2 mm。[Panasonic CR2032](https://energy.panasonic.com/tw/business/products/lithium/coin-cr-standard/models/CR2032)

电池座整体采用原创通用几何，没有直接照搬厂商电池座照片。厂商规格只能支持电池外形尺寸，不能证明本样件的夹片形状或其适用于某块主板。

## 文件哈希

见 `mapping.json` 的 `sha256` 字段。模型生成器使用本机 Blender 5.2.6，离线完成，线程数限制为 2。此次没有改游戏源码，也未运行游戏测试、项目构建、浏览器或 Docker。

## 资产 QA 记录

使用 `blender-asset-qa` 的 `game` profile 做离线几何检查，传入 `rtc-board-reference`、座体、触点、电池及边缘环对象。结果为 `pass=true`，没有 z-fighting、脱离部件、错误法线、非流形边或退化面错误。低阈值 `eps=0.00002 m` 用于这类小尺寸部件。保留的提示是若干平整圆柱端面为 n-gon（静态硬表面可接受）以及边缘环 UV 重叠告警；本资源没有烘焙纹理，UV 重叠不影响当前无贴图 GLB，但若后续做烘焙需重新展开。另一个隐藏背靠面提示来自 PCB 安装环的意向叠层。镜头人工复核了电池上表面、弹片方向和座体层次。

## 图鉴接入记录

游戏使用副本位于 `public/models/rtc-coin-cell-preview/rtc-holder.glb`，SHA-256 与源 GLB 相同。图鉴新节点 ID 为 `rtc`，搜索词含 RTC、CMOS、电池和 CR2032；旧的笔记本电池档案与原有电池证据台保持独立。3D 近看复用 `AtlasModelViewer`，按需打开模型，支持拖动旋转、缩放及视角按钮。

取放演示需玩家勾选“我已确认本局虚拟设备处于断电状态”。这是安全提醒确认，不读取或验证游戏电源状态，也不操作真实设备。演示切换时仅将 GLB 中 `cr2032-negative-can`、`cr2032-positive-cap`、`cr2032-insulating-gasket` 沿样件局部 +X 抬起偏移，触点和座体留在原位；再次按键将其放回。它是姿态切换，不是物理仿真。模型加载失败时沿用图鉴原有通用电池示意和文字说明，不改变进度、评分或存档。

公共副本路径、取放位移和回退边界已追加到 `mapping.json`。此轮只做静态核对，未运行测试、构建、浏览器或 Docker。
