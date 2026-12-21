# 笔记本 DDR5 SO-DIMM 与侧扣插槽

[可编辑 Blender 工程](../sodimm-ddr5.blend) · [斜插近景](../sodimm-ddr5.png) · [实时 GLB](sodimm-ddr5.glb) · [资源清单](manifest.json)

原创无品牌的笔记本内存模块与低矮插槽，包含两面金手指、偏置防呆缺口、内存颗粒、PMIC、SPD 和两侧金属弹性卡扣。PCB 尺寸依据 [Kingston DDR5 SO-DIMM 机械尺寸图](https://www.kingston.com/datasheets/KVR48S40BS8-16.pdf) ；斜插与下压步骤参考 [Dell 笔记本维修手册](https://dl.dell.com/topicspdf/inspiron-14-5405-laptop_Service-Manual_en-us.pdf#page=21)。芯片布局采用原创教学样板。

## 比例与分件

- 模组 PCB 69.6 × 30 mm，共两面 262 个触点；防呆缺口宽 1 mm、深 4 mm，其位置根据参考图设置。GLB 为米制，Y 向上，+X 沿插槽长轴，内存条从插槽向 −Z 延伸。
- `sodimm_socket` 和 `sodimm_socket_contacts` 固定于主板。`sodimm_clip_left`、`sodimm_clip_right` 各自保留侧夹根部枢轴。`sodimm_module` 是可拆内存条，枢轴位于前缘中心。
- 实时模型默认是放平、合扣状态。安装时先将模块沿局部 X 轴向上倾斜约 26°，对准防呆缺口沿 +Z 方向移入槽内，然后下压。拆卸时向外拨开左右卡扣，再抬起并退出。左右卡扣可分别围绕本地 Y 轴示意开合。具体角度按设备说明和游戏模型间隙来定。
- 实时 GLB 采用基础色、金属度和粗糙度表达 PCB、金手指、钢制卡扣、成型塑料和黑色芯片。源工程保留微表面、焊端和细小丝印。

## 游戏接入和回退

可作为现有笔记本 `laptopMemory` 的局部拆装场景，按实际插槽位置对齐后复用同一模型组生成第二个插槽。已焊接的 LPDDR5 不加载可拆条及插槽。既有笔记本资产和游戏规则可继续用于低配模式。桌面内存使用[既有 DIMM 候选](../../dimm-slot/realtime-candidate/README.md)。本资源尚未验证游戏内卡扣与板边间隙、拾取或两槽布局。
