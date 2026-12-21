# 独立显卡细节候选

## 文件

- [可编辑 Blender 工程](gpu-detail-candidate.blend)
- [实时 GLB](gpu-detail-candidate.glb)
- [同机位对比](comparison.jpg) 左侧为原版，右侧为候选。
- [拆去风罩的鳍片对比](fin-comparison.jpg)
- 原图 [风扇前](before-fan.png) / [后](after-fan.png)，[鳍片前](before-fin.png) / [后](after-fin.png)，[金手指前](before-edge.png) / [后](after-edge.png)，[供电前](before-power.png) / [后](after-power.png)。
- [建模](make_gpu.py) · [导出](export_gpu.py) · [渲染](render_gpu.py)

## 结构与范围

基于 `docs/art/gpu-detail-refinement/source-gpu.blend` 的显卡集合。保留 PCB、挡板、背板、冷板与原装配坐标。风扇使用有厚度、径向扭转的叶片、轮毂和支撑。鳍片增加折阶、冷板避让与铜热管。PCIe 触点分布在板两侧，保留定位缺口。8 针供电口增加孔腔、端子和锁扣。

[MSI RTX 4060 VENTUS 2X OC 官方规格](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)提供双风扇、199 × 120 × 41 mm、单 8 针供电和 PCIe 4.0 x8 参考。候选沿用现有通用教学卡的外形与连接器尺寸。金手指排列、热管布局及孔型属于示意，不能据此推断特定卡的电气针脚或实际散热性能。

## 接入与回退

导出使用现有 V4.2 的坐标变换和 6.35 比例，按材质合批。候选为完整显卡，可在独立资源集用它替换 `gpu.glb`，沿用原 `gpu` 部件 ID、变换、拾取与线束路径。供电口沿用原局部 +Y 配合方向。回退时恢复原 `gpu.glb`。游戏内插头贴合与遮挡仍需后续验收。

静态 GLB 元数据为 563,924 字节、13,944 三角面、14 个材质节点。现有 V4.2 为 373,120 字节、7,504 三角面、9 个材质节点。候选资源增加约 51%，实际帧耗尚未测量。SHA-256 为 `db775c19c1898ae398602424e870b941c12f1894d6c88ed8b13e4fd7e2d7373e`。

## 离线制作

Blender 5.2.6 使用 CPU 渲染，限定两线程。建模、导出与渲染分开执行。渲染使用 16 采样，关闭降噪。

```powershell
$env:SSLKEYLOGFILE = $null
$env:OPENBLAS_NUM_THREADS = '2'
$env:OMP_NUM_THREADS = '2'
$blender = 'E:/Apps/Blender-PCWORLD/blender-5.2.6-windows-x64/blender.exe'
$dir = 'docs/art/gpu-detail-refinement'
& $blender -b docs/art/gpu-detail-refinement/source-gpu.blend -t 2 --python-exit-code 1 -P "$dir/make_gpu.py"
& $blender -b "$dir/gpu-detail-candidate.blend" -t 2 --python-exit-code 1 -P "$dir/export_gpu.py"
& $blender -b "$dir/gpu-detail-candidate.blend" -t 2 --python-exit-code 1 -P "$dir/render_gpu.py"
```

未运行游戏测试、构建、浏览器或 Docker。精修保留了原风罩和挡板的简化造型，后续可单独改善其表面结构。
