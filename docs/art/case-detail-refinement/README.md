# ATX 机架独立候选

## 交付

- [同机位对比](comparison.jpg) 左标准、右候选。依次为整体、主板托盘、前进风口。
- [可编辑工程](case-candidate.blend) · [实时 GLB](case-candidate.glb)
- [建模](make_case.py) · [导出](export_case.py) · [渲染](render_case.py)

## 结构与范围

基于 V4.2 沿用的 V4.1 机架，重现机架相关的 V4.2 修订。主体包络约 420 × 472 × 240 mm，按 Blender X/Y/Z 轴。候选增加折边、托盘背面加强筋、走线口翻边、面板固定座和真实贯通的前进风孔，保留风扇与机架支撑。

侧板和背线盖板仍由独立资源负责。主板铜柱、显卡挡板位和电源仓保持原定位意图。前网孔阵列经过简化，实际板厚、螺纹、冲压公差与装配间隙需按具体机箱确认。

## 资源记录

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| 字节 | 622040 | 1828048 |
| 三角面 | 12300 | 43936 |
| 网格 | 6 | 8 |

候选 SHA-256 `73599c3e0bb7cda5599bfa8589ac0b3bb73eb60b1ab6af0b019cdd08c8108db5`。开孔几何使资源与面数增加，实际绘制成本尚未测量。

标准 `public/models/real-pc-v42-staging/case.glb` 保留。候选尚未接入，原装拆路径与独立面板资源保持。游戏内遮挡、点选与装配间隙待后续验收。

## 重建

以 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 执行 `make_case.py`，再对生成的工程执行 `export_case.py` 与 `render_case.py`。Blender 5.2.6 使用 CPU 两线程、12 采样。前后图共用相机、灯光和曝光。导出沿用 6.35 比例和坐标变换。
