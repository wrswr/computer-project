# PC WORLD · 散热结构 V5

从整机挑战的桌面真机视图打开“主板与接线近看”，选择“开侧板整机 · 供电与散热”。也可从硬件图鉴的主板列表进入。保留三个供电视角，新增 CPU 风扇与显卡散热两个局部视角。

[整机](wired.png) · [塔式散热器](rotor.png) · [显卡散热](radiator.png) · [编辑工程](wired.blend)

- 风扇用九片曲面叶片替换原件，包含轮毂、轴心、角部固定件与减振垫。风扇保持静止，方便观察。
- 显卡侧面增加双铜管、35 片鳍片和带方向纹理的金属外壳。芯片周边增加焊端几何。
- 沿用 V4 可见线束和 V3 主板。整机观察与计分装配分开，未修改玩家的部件选择。设计为原创近似结构，不能据图判断真实尺寸、散热性能或安装间隙。

## 重建

在仓库根目录使用 Blender 5.3 运行以下命令。先保留 V2、V3、V4 的脚本和 V4 工程。导出依赖 V3 网格合并脚本。第二条命令只导出整机。图片是离线渲染，尚未完成游戏内验收。

```powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
& $blender -b docs/art/atx-studio-v4/wired.blend -t 12 --python-exit-code 1 -P docs/art/atx-studio-v5/refine.py
& $blender -b docs/art/atx-studio-v5/wired.blend -t 12 --python-exit-code 1 -P docs/art/atx-studio-v5/export.py
Copy-Item docs/art/atx-studio-v5/wired.png public/models/atx-studio-v3/wired-v5.png
```
