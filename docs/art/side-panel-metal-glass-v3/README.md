# ATX 侧板金属—玻璃细节 V3

本里程碑在原有 V2 可编辑工程上增加一圈低矮的阳极氧化铝压边和 EPDM 风格隔振衬条，强化玻璃边缘的层次与受力结构辨识。烟色玻璃、抛光边缘、上置释放扣、上沿卡指和下方定位片都沿用 V2；不是新机箱 SKU 的精确复刻。

## 文件

- `side-panel-metal-glass-v3.blend` 是从 `../side-panel-toplatch-v2/side-panel-toplatch-v2.blend` 继续编辑的工程。
- `build.py` 从 V2 工程生成两侧与上下沿的包边及衬条，并保存此工程。
- `export.py` 沿用 V2 的局部轴向与 6.35 场景缩放，生成此目录和运行时目录里的 `sidePanel.glb`。
- 运行时资源为 `/models/real-pc-side-panel-metal-glass-v3/sidePanel.glb`。

## 参考和归属

模型网格、材质与细节为 PC WORLD 原创教学资产，没有导入或重分发产品照片、厂商 CAD、商标或参考图贴图。Fractal Design [Meshify 2 Compact Dark TG 产品页](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black-dark-tg/)仅作为深色钢化玻璃及上置卡扣概念参考。模型保留 PC WORLD 机箱局部尺寸与变换，不代表该产品或其真实内部尺寸。

## 集成和边界

`ResilientRealPcModel` 的侧板候选改用 V3 路径。工作台现有侧板候选入口仍按需加载，标准侧板、PBR V1、失败回退与重试保持原路径。候选仍为玩家主动选择，未改全局默认、模型选择状态、装拆、计分、存档或服务端规则。

新条位于 V2 侧板包络内，局部坐标不变。包边和衬条没有被单独定义为可拆部件，GLB 仍是一个 `sidePanel` 语义部件。

本次没有运行模型质量/几何 QA、游戏构建、浏览器或整机装配验收。GLB 是从工程导出的待验收候选。透明排序、边缘亮度、侧板与机架间隙、点选范围、目标硬件帧时和实际游戏画面都尚未验证，不宣称达到照片级或发布就绪。
