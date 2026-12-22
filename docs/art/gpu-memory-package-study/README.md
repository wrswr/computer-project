# GPU 核心与板载显存观察样件

## 交付

- `gpu-memory-study.blend` 可编辑源场景
- `gpu-memory-study.glb` 已按选择区合并的低面数游戏模型
- `gpu-memory-study.png` 同条件离线渲染预览
- `build.py` 从空场景生成源工程、渲染与初始 GLB
- `export_optimized.py` 从源工程生成最终 3 个选择节点的 GLB
- `manifest.json` 尺寸、面数、节点、来源和文件 SHA-256

![GPU 核心和显存示意近景](gpu-memory-study.png)

游戏资源副本位于 `public/models/gpu-memory-package-preview/gpu-memory.glb`，约 1.1 MB，SHA-256 与本目录最终 GLB 相同。

## 玩家可见内容

硬件图鉴的 GPU 型号下拉菜单新增「GPU 核心与显存剖面样件」。打开 3D 近看后，可拖动旋转和缩放。玩家可点核心或任一显存封装，也可用按钮选择，当前区域会显示青色包围框并出现说明。GPU 核心说明聚焦图形计算，板载显存说明聚焦显卡本地内存池。原有 `GraphicsMemoryLab` 的容量预测玩法继续保留，样件负责空间辨认，不重复取代原练习。

样件包含一块 PCB 观察截面、中央 GPU 封装/硅片示意、四个独立 GDDR 外观封装及少量周边元件。模型为通用原创近景样件，不是 MSI RTX 4060 的 PCB 复刻，也不是从整卡模型中推断出来的内部布局。四个封装只用于视觉示意，不能据此推算 RTX 4060 或任何型号的颗粒数量与容量。装饰线条不表示真实走线、总线拓扑或网表。

## 语义节点和资源预算

| GLB 节点 | 可选内容 |
| --- | --- |
| `gpu-core-selection` | GPU 基板、裸片与核心周边示意触点 |
| `gpu-vram-selection` | 四个教学显存封装和外观细节，作为同一可选区域 |
| `gpu-board-detail` | PCB 与其他观察装饰，不参与核心/显存选择 |

最终 GLB 为 3 个 glTF mesh、9 种材质、15,456 个三角面，尺寸约 96.2 × 76.2 × 5.15 mm。未嵌入纹理。源 Blender 工程保留约 155 个独立制作网格以便编辑；游戏导出将同一选择区按材质合并，减少对象/绘制管理成本。

## 来源与教学边界

- MSI 产品规格列出 VENTUS 2X BLACK 8G OC 使用 8 GB GDDR6。该 8 GB 是整张显卡的板载显存规格，不从本示意样件的颗粒数量推算。[MSI 官方规格](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)
- Intel 对集成与独立图形的说明指出，集显使用与 CPU 共享的系统内存，独显有自己的专用显存。[Intel 图形内存说明](https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html)

UI 只用这两项资料区分显存类型，不由模型外观推断容量。产品级的封装数量、布置、间距、供电网络、电气针脚和散热接触没有在样件中复原。集显实体仍在处理器中，也不会出现在此独显板载显存样件里。

## 静态接入检查

3D 场景节点名称已从 GLB JSON 核对为 `gpu-board-detail`、`gpu-core-selection` 和 `gpu-vram-selection`。离线 Blender 资产 QA 使用 game profile、`eps=0.00002 m`，结果通过，无错误。保留少量静态结构提示，包括测试点圆柱端面 n-gon、核心/显存表层的预期贴合面和源工程中心原点低于零点。无贴图材质不依赖 UV 烘焙。

只做了资产与源码静态核对，没有运行游戏测试、项目构建、浏览器或 Docker。GPU 显存/帧时间成本及真实 GPU 设备验收未覆盖。
