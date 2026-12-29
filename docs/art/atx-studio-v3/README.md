# PC WORLD 主板与可见供电线束 V3

Blender 5.3，Cycles，CPU 12 线程。打开对应工程后按 F12 可重渲染。板面按原 V4.2 场景坐标定位，几何为原创教学示意。

| 工程 | 画面 | 重点 |
| --- | --- | --- |
| [board.blend](board.blend) | [全板](board.png) | 阻焊层、信号线示意、过孔、M.2、扣具、纽扣电池 |
| [vrm.blend](vrm.blend) | [近景](vrm.png) | 供电电感、电容端面、微型贴片、焊点与散热器 |
| [wired.blend](wired.blend) | [开侧板](wired.png) | ATX 主供电、CPU EPS 和显卡 PCIe 供电插头与线束，另设 CPU 风扇 PWM 线 |

按集合管理几何。V3_PowerStages 包含供电区、螺钉和金属散热片。V3_SurfaceMount 包含贴片和封装标记。V3_SignalRouting 使用曲线表现板面线路。V3_SleevedPower 仅在装机版出现，原 powerCabling 隐藏。线束按可见段建模，背面理线区到电源端未建。表面纹理由程序噪波驱动凹凸，未使用照片贴图。

## 复现

在仓库根目录运行下列命令。依赖同级 atx-studio-v2 中的 tower.blend 与 studio.py。脚本逐个保存并渲染三个工程，重跑会覆盖同名输出。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b docs/art/atx-studio-v2/tower.blend -t 12 --python-exit-code 1 -P docs/art/atx-studio-v3/build.py
```

本版供离线美术评审。元件数值、丝印、信号路径、引脚和安装位置为近似示意，不可用作实际维修或接线依据。未做资产 QA、碰撞检查或游戏端运行验证。原游戏模型、装配规则及评分保持不变。

## 游戏接入

整机挑战的桌面真机视图中选择“主板与接线近看”，或从硬件图鉴的主板型号列表选择“主板 · 供电与插槽”和“开侧板整机 · 供电走线”。支持滚轮缩放、右键平移和供电区域特写。性能档与模型加载失败时显示离线渲染图。两个视图独立于本局配置，切换不写入计分或装配数据。

用 Blender 后台打开 board.blend 或 wired.blend 后运行同目录 export.py，分别输出 public/models/atx-studio-v3 下的 GLB。网页资源按部件合并，曲线和文字转网格，简化倒角，保留基础 PBR 参数，离线程序凹凸未烘焙。运行时灯光和 Blender 有差别。两张 PNG 回退图来自上述同名渲染。未验收浏览器性能或交互。
