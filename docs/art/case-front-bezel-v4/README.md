# ATX 前部进风结构 V4 候选

[同机位原版/新版艺术图](comparison.jpg) · [整机斜视原版](before-angle.png) · [整机斜视 V4](after-angle.png) · [前脸原版](before-front.png) · [前脸 V4](after-front.png)

## 设计范围

基于 `../case-fan-detail-v3/case-fan-detail-v3.blend` 继续制作。V3 已有贯通六角网孔、三只风扇与安装细节。本候选补充连续折边石墨钢外框、窄机加工金属边、以及位于网片之后、三只风扇之前的三道凹入导流环，使钣金框、网孔和风扇具有可读的前后层次。所有新增物仍属于整体 `case` 教学部件。

没有加入风扇旋转动画、虚构气流数值或装拆规则。边框留在既有机箱前脸的教学包络内。导流环按现有三只风扇中心布置，表示通用风扇/前脸关系，不代表经过气流、声学或热仿真。

## 离线作品图

`comparison.jpg` 中左右两列为原版 V3 与候选 V4，上下两行分别使用原工程 `Angle` 与 `Front` 相机。两版使用同一 Blender 场景、相机、灯光、曝光和 24 Cycles samples。渲染用于视觉讨论，不是资产 QA 或游戏实机截图。

## 工程与导出

- `case-front-bezel-v4.blend` 为可编辑工程。
- `build.py` 从 V3 工程复制完整候选，并生成 V4 钣金框与导流环。
- `export.py` 沿用现有 ATX case 轴向与 `6.35` 缩放，导出 GLB。
- `render_comparison.py` 输出同机位艺术图。
- `compose.py` 将四张图组合为讨论版对照图，需要 Pillow。
- 候选路径为 `/models/real-pc-case-front-bezel-v4/case.glb`。

网格和材质均为项目原创教学资产。没有导入或再分发产品照片、CAD、商标或厂商纹理。Fractal Design [Meshify 2 Compact 官方产品页](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black/)仅作通用网孔进风结构语境参考。本候选不是该产品的精确复刻，也不采用其尺寸。

## 集成边界和未验事项

`ResilientRealPcModel` 的机箱候选入口已指向 V4。用户仍需手动选“前脸 V4”，标准机箱与 PBR V1 选项不变；原失败回退/重试和装拆语义保持。未改默认候选、规则、分数、存档或服务端契约。

运行 GLB 为 3,282,192 字节。当前只确认离线导出完成且目录资源与运行时副本哈希一致。依照暂停要求，没有运行 Blender 几何 QA、游戏构建、浏览器或装机验收。网孔透视、风扇遮挡、前脸间隙、鼠标点选、低画质开销与实体 GPU 性能仍待验收。不要将离线图或导出成功描述为照片级或发布就绪。
