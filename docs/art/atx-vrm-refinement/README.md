# ATX 供电区域精修候选

独立候选基于 `docs/art/atx-vrm-refinement/source-board.blend`。保留其 PCB、CPU、内存、PCIe 与 M.2 坐标，替换 VRM 散热块、功率级、电感、电容及 ATX/EPS 插座。正式 GLB 和游戏源码均未改动。

## 交付

- [可编辑工程](atx-vrm-candidate.blend) · [完整主板 GLB](motherboard-vrm-candidate.glb)
- [同机位对比](comparison.jpg) 左列为精修前，右列为精修后，依次为 VRM、24 针、EPS。
- 原图 [VRM 前](before-vrm.png) / [后](after-vrm.png)，[ATX 前](before-connectors.png) / [后](after-connectors.png)，[EPS 前](before-eps.png) / [后](after-eps.png)。
- [建模](make_vrm_candidate.py) · [导出](export_candidate.py) · [渲染](render_comparison.py)。

VRM 散热块采用分段倒角、安装螺钉与导热垫，功率级增加端子，电感与电容使用不同粗糙度。供电插座增加凹入孔腔、倒角、弹片、底座和锁扣导轨。孔型为教学示意，不能用于电气针脚定义。

## 依据与范围

- [华硕 B650-PLUS 产品页](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/)给出 12+2+2 功率级和散热设计参考。
- [官方规格](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/techspec/)及[用户手册](https://dlcdnets.asus.com/pub/ASUS/mb/Socket%20AM5/TUF%20GAMING%20B650-PLUS/E21903_TUF_GAMING_B650-PLUS_UM_V3_WEB.pdf)用于核对 ATX、供电接口和布局。
- [本地官方正面参考](../../evidence/atx-motherboard-blender/reference/asus-front.jpg)。板坐标沿用教学样板，散热器内部布局和触点键位按可见结构估算，未取得厂商机械 CAD。没有使用照片贴图。
- Blender 坐标单位为米，板面 XY、正面 +Z。GLB 使用 glTF Y 向上，与现有主板导出一致。供电插头和线束仍使用原有独立资源。

## 接入与回退

候选 GLB 是完整主板，包含精修基线的 PCIe、DIMM 和 M.2 修正。主力可在隔离资源目录中映射 `motherboard.glb` 指向本候选，并沿用现有主板变换。若主线仍使用原始 V4.2，请先确认这些基线差异。无需更改部件 ID、动作或评分契约。回退时恢复原主板资源地址即可。

GLB 为材质合批，约 3.48 MB，精修基线约 2.55 MB。候选 SHA-256 为 `1eb6e5f82879e4a0ff388d38a139f027c0e7ef189f37db2a0af0acc3ace78341`。新增材质可能增加绘制调用，真实游戏帧耗与插头贴合尚未验收。

## 离线复现

使用 Blender 5.2.6，按顺序执行三个脚本。每次只运行一个 Blender 进程，限制为两线程。生成过程与渲染分开，降低峰值内存。渲染关闭降噪，使用 CPU 和 20 采样。

```powershell
$env:SSLKEYLOGFILE = $null
$env:OPENBLAS_NUM_THREADS = '2'
$env:OMP_NUM_THREADS = '2'
$blender = 'E:/Apps/Blender-PCWORLD/blender-5.2.6-windows-x64/blender.exe'
$dir = 'docs/art/atx-vrm-refinement'
& $blender -b docs/art/atx-vrm-refinement/source-board.blend -t 2 --python-exit-code 1 -P "$dir/make_vrm_candidate.py"
& $blender -b "$dir/atx-vrm-candidate.blend" -t 2 --python-exit-code 1 -P "$dir/export_candidate.py"
& $blender -b "$dir/atx-vrm-candidate.blend" -t 2 --python-exit-code 1 -P "$dir/render_comparison.py"
```

首次降噪渲染遇到内存不足，已关闭降噪并完成离线出图。近景有少量采样噪点。未运行游戏测试、构建、浏览器或 Docker。
