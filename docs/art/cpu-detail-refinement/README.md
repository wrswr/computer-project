# AM5 风格 CPU 封装候选

## 交付

- [可编辑工程](cpu-detail-candidate.blend) · [实时 GLB](cpu-detail-candidate.glb)
- [同机位对比](comparison.jpg) 左侧原版，右侧候选。依次为顶视、斜视、底面。
- [顶面](after-top.png) · [斜视](after-angle.png) · [底面](after-underside.png)
- [建模](make_cpu.py) · [导出](export_cpu.py) · [渲染](render_cpu.py)

## 尺寸与适用范围

V4.2 的 CPU 文件沿用 V4.1，因此以其可编辑源的 `cpu` 集合作为对照。候选采用 40 × 40 mm 教学封装，沿用包中心原点。基板厚 1.2 mm，顶盖顶面距原点 3.9 mm，底部为平面 LGA 焊盘。AM5 插座触点位于主板，CPU 底面不建突出针脚。顶盖轮廓、定位缺口及焊盘阵列为教学近似，未按某款 CPU 的完整机械图或电气引脚表制造。

[华硕 B650-PLUS 用户手册](https://dlcdnets.asus.com/pub/ASUS/mb/Socket%20AM5/TUF%20GAMING%20B650-PLUS/E21903_TUF_GAMING_B650-PLUS_UM_V3_WEB.pdf)供 AM5 插座安装方向参考。现有主板插座与冷板为通用模型，实际接触压力、压框间隙及顶盖尺寸公差仍需实物资料确认。

## 资源与回退

标准 `public/models/real-pc-v42-staging/cpu.glb` 保留。候选独立存放，未接入游戏。导出沿用 V4.2 的 X 轴旋转及 6.35 比例，保留 `cpu` 部件原定位、拾取和拆装路径的接入意图。回退使用标准文件。

| 资源 | 字节 | 三角面 | 网格 |
| --- | ---: | ---: | ---: |
| 标准 | 253672 | 4644 | 5 |
| 候选 | 458400 | 8350 | 7 |

候选 SHA-256 为 `8ca478e50cf44023a5de8eee860ab4e101e16c63361b8c7dab5ba3cd3fabf6d6`。标准 SHA-256 为 `ec2d43c9789db14c657535cf775f8dbbec3a51b7a4cbfe79dabc89053956766f`。

Blender 5.2.6 离线制作，CPU 两线程，12 采样。渲染使用同一相机、灯光与曝光。实际游戏插座贴合、点选与帧耗尚待接入后验收。

## 重建

先用 `make_cpu.py` 打开 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 生成工程，再对生成的工程执行 `export_cpu.py` 和 `render_cpu.py`。脚本均将产物写入本目录。
