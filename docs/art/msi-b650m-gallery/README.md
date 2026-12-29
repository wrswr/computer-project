# MSI PRO B650M-A WIFI 正面观察模型

整机挑战 → 桌面真机 → 主板与接线近看。该入口展示独立参考板，不改变玩家实际选件、装拆状态或评分。硬件图鉴内也可以选择同一观察模型。原来的供电和整机参考仍保留为通用示意。

[正面](front.png) · [斜视](angle.png) · [芯片组和 SATA](chipset.png) · [Blender 工程](gallery.blend)

## 资料与范围

依据 [微星官方图集](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Gallery) 的[正面](https://storage-asset.msi.com/global/picture/product/product_1664782103bd0750526bf08cc98f5d01ef1436f9fa.webp)和[斜视](https://storage-asset.msi.com/global/picture/product/product_16647821077718a669e0bfcbb5622a21ef55273621.webp)，结合[规格](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification)和[手册](https://download.msi.com/archive/mnu_exe/mb/PROB650M-AWIFI.pdf)的板型与接口信息。

| 区域 | 可见依据 | 模型边界 |
| --- | --- | --- |
| 供电与散热 | 左上角 8+4 位置、左侧八颗和上方六颗电容、两组散热块 | 高度由斜视估计，未还原散热块下电路 |
| AM5 和内存 | 出厂保护盖、压框、两条固定支架与四条长槽 | 不显示盖下触点，内存弹片为密度示意 |
| 扩展与存储 | 两长一短 PCIe、M.2 护板、芯片组斜面、下缘与侧向接口 | 无真实针位定义，不推断槽位带宽 |
| 小零件 | 在正面图的局部窗口提取 1,741 个小亮区包围框，结合可见封装建模 | 亮点可来自焊锡、丝印或高光，不能当作 BOM 或零件计数 |
| 后置接口和板背 | 仅保留两张图中正面可见的外轮廓 | 背板、反面走线、不可辨标记和遮挡区域不作复原 |

照片用于几何定位，不作为贴图或静态回退图。模型为近似教学资产，不是厂商 CAD。独立渲染不代表 Three.js 运行效果。未执行资产 QA、回导、游戏测试、构建或上线验收。

## 重建

从仓库根目录运行。保留相邻 msi-pro-b650m-a-wifi/build.py 作为网格和摄影棚函数库。surface-points.json 已保存定位数据，只有重新定位时才需用 Pillow 运行 locate.py，并传入原尺寸 1000×800 的官方正面 WebP 文件路径。

~~~powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
& $blender -b --factory-startup -t 8 --python-exit-code 1 -P docs/art/msi-b650m-gallery/build.py
& $blender -b docs/art/msi-b650m-gallery/gallery.blend -t 5 --python-exit-code 1 -P docs/art/msi-b650m-gallery/export.py
Copy-Item docs/art/msi-b650m-gallery/front.png public/models/msi-pro-b650m-a-wifi-preview/gallery-front.png
~~~
