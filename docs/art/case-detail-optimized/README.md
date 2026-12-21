# 机架优化候选与接入

保留 `docs/art/case-detail-refinement/` 原候选。优化版将 36 × 18 个圆孔改为四边形贯通孔，每孔保留前后板面与孔壁。方孔轮廓更简洁，近看与原圆孔不同。[同机位对比](optimization-comparison.jpg) 左原候选、右优化版。

| 资源 | 三角面 | 字节 |
| --- | ---: | ---: |
| 标准 V4.2 | 12300 | 622040 |
| 原候选 | 43936 | 1828048 |
| 优化候选 | 28384 | 1237068 |

优化版较原候选减少约 35% 三角面、32% 文件体积。仍高于标准资源，实际绘制成本待测。

设置 `VITE_REAL_PC_CASE_CANDIDATE=true` 后选择 `/models/real-pc-case-candidate/case.glb`，默认关闭。工坊预览由共享上下文的 `case` 选择控制，需主力加入部件列表与默认选择。支持与已有候选组合。

候选失败或超过 12 秒时单独回退标准 `/models/real-pc-v42-staging/case.glb`，通过 `variantFallbacks().case` 上报。标准资源等待上限为 25 秒。模型创建异常沿用现有 V4.2、V4.1 回退和手动重试边界。自定义资源目录、V2 和 V4.1 保持原路径。原坐标、装拆路径、独立面板与资源释放机制保持。

候选 SHA-256 为 `0c6cf2b91fd77b27ec97e175440fe516d179d0066f71fc6c7dba355479633d02`。标准 SHA-256 为 `f71191801f734d2cdadfe87027a81ac859e65bf5ec6c8d6b5c528612f4007ab2`。

[Blender 工程](case-candidate.blend) · [建模](make_case.py) · [导出](export_case.py) · [渲染](render_case.py)

Blender 使用两线程离线生成。游戏内遮挡、点选、组合加载与回退仍待获准后验收。
