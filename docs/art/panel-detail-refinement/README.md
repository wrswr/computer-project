# ATX 独立面板候选

## 归档

- [同机位对比](comparison.jpg) 左标准、右候选。上为玻璃侧板，下为背线钢板。
- [玻璃侧板 GLB](sidePanel-candidate.glb) · [背线盖板 GLB](backPanel-candidate.glb)
- [可编辑工程](panels-candidate.blend) · [建模](make_panels.py) · [导出](export_panels.py) · [渲染](render_panels.py)

两件各自保持原局部原点、朝向和装拆范围。玻璃侧板保留烟色透明材质与边缘遮光层，增加隔振垫和滚花螺钉。背线盖板增加浅压筋、折边与内侧卡片。螺纹、玻璃强度和实际卡扣公差未模拟。背线侧内部余量仍需实机型核对。

| 资源 | 标准字节 / 三角面 | 候选字节 / 三角面 |
| --- | ---: | ---: |
| 侧板 | 45108 / 892 | 172460 / 3804 |
| 背线盖板 | 37976 / 648 | 170616 / 3384 |

Blender 5.2.6 离线 CPU 两线程、12 采样。以 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 执行 `make_panels.py`，再打开生成工程执行 `export_panels.py` 和 `render_panels.py`。导出沿用 V4.2 的 6.35 比例与坐标变换。

## 接入与回退

默认关闭。分别设置 `VITE_REAL_PC_SIDE_PANEL_CANDIDATE=true`、`VITE_REAL_PC_BACK_PANEL_CANDIDATE=true`。独立资源位于 `/models/real-pc-side-panel-candidate/sidePanel.glb` 和 `/models/real-pc-back-panel-candidate/backPanel.glb`。候选失败或超过 12 秒时单独回退对应标准面板。工坊预览需主力在上下文加入 `sidePanel`、`backPanel` 选择与状态。

候选 SHA-256
- 侧板 `0c8d5698fc53b96628736ea70efa94eddebf311085c1e96474ef92977411d303`
- 背板 `08500525d6b4192129e9b314b18b7378c6eec654574db76f1a8a9832dc311cd7`

标准资源保留。游戏内透明排序、面板遮挡与装拆贴合待后续获准验收。
