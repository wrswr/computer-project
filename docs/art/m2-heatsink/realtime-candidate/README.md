# M.2 SSD 主板散热片候选

[Blender 源工程](../m2-heatsink.blend) · [装拆结构近景](../m2-heatsink.png) · [实时 GLB](m2-heatsink.glb) · [资源清单](manifest.json)

原创无品牌的 2280 上盖式散热片。高精度场景呈现铝底板、挤压鳍片、灰色导热垫、蓝色保护膜、双端螺丝和独立主板固定柱。参考 [ASUS AM5 主板的双端固定散热片安装图](https://dlcdnets.asus.com/pub/ASUS/mb/SocketAM5/TUF_GAMING_X870E-PLUS_WIFI7/E26142_TUF_GAMING_X870E-PLUS_WIFI7_EM_WEB.pdf#page=41)。

## 安装尺寸与方向

- 散热片主体约 26 × 74.2 mm，两端螺丝中心距 78.8 mm，导热垫厚 0.9 mm，均为游戏样板尺寸。实际厚度及固定位置应以对应主板和 SSD 的结构为准。
- GLB 使用米制坐标，Y 向上，散热片长轴沿 Z，+Y 是抬离主板及卸下螺丝方向。原点位于主板安装面中心，实时默认处于合盖位置。参考 PCB 和 SSD 只展示在写实近景。
- 导热垫与保护膜为散热片的独立子节点，随上盖移动。新件安装教学可显示并移除保护膜，此后隐藏保护膜节点；既有已安装的 SSD 应默认隐藏该节点。
- 螺丝各自以其轴线为枢轴，沿 +Y 提起。安装原则为先固定 SSD、确认导热垫与器件接触，再将上盖及固定螺丝装回对应位置。

## 实时节点和集成

| 名称 | 操作 |
| --- | --- |
| `m2_heatsink` | 上盖，沿 +Y 抬起 |
| `m2_thermal_pad` | 导热垫，随上盖 |
| `m2_protective_film` | 导热垫保护膜，随上盖，可单独隐藏或移动 |
| `m2_mounting_posts` | 固定在主板上 |
| `m2_screw_front`、`m2_screw_tail` | 两个独立螺丝，绕本地 Y 轴旋转 |

实时用标准 GLB PBR 材质表达铝、镀层钢、绝缘硅胶垫、保护膜。源工程内保留程序微表面和螺纹。可先接在 M.2 局部检查视图，与 [M.2 SSD 和插槽候选](../../m2-nvme/realtime-candidate/README.md) 配合使用，再按实际间隙接入整机工坊。低配回退继续使用 [现有 V4.2 主板资源](../../../../public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb) 及 [现有 SSD](../../../../public/models/real-pc-v42-staging/storage.glb)。

散热片高度、导热垫贴合状态、螺丝啮合及游戏交互仍待集成验收。
