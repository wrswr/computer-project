# PC 供电接口对照观察样件

## 交付文件

- `power-connectors-study.blend` 是可编辑的组合场景和离线灯光预览。
- `power-connectors.png` 是同一机位的离线渲染。
- `build.py` 从现有本地低面数连接器资产重新组合并导出游戏 GLB。
- 游戏模型为 `public/models/power-connector-study/power-connectors.glb`，四组接口均保留为单独命名节点族。
- `manifest.json` 记录来源、节点、面数、体积和哈希。

![四类供电接口对照预览](power-connectors.png)

## 观察分组

| UI 名称 | 语义前缀 | 复用资产 | 教学用途 |
| --- | --- | --- | --- |
| 主板 ATX 24-pin | `power-atx24-` | `docs/art/board-power/realtime-candidate/atx24.glb` | 主板主供电插座、插头和锁扣外形 |
| CPU/EPS 4+4 / 8-pin | `power-eps8-` | `docs/art/board-power/realtime-candidate/eps8.glb` | CPU 供电区域的两半 4-pin 插头和对应插座 |
| 显卡 PCIe 6+2-pin | `power-pcie6plus2-` | `docs/art/gpu-power/realtime-candidate/gpu-pcie-6plus2.glb` | 6-pin 主体与 2-pin 副头、卡扣及线束末端 |
| 显卡 12V-2×6 | `power-12v2x6-` | `docs/art/gpu-power/realtime-candidate/gpu-12v-2x6.glb` | 16-pin 端子外形和侧带触点示意 |

点选任一组会框出该组整体。UI 按钮提供相同选择入口，可键盘操作。当前预览仅观察外形和用途，未实现端子级拆装或通断判定。资源请求沿用图鉴现有按需加载；载入失败时复用原有通用电源结构回退和重试入口。

## 接口资料与安全边界

- Intel ATX12VO 设计指南说明 CPU 供电插座可采用 2×4 或 2×2 配置，并明确 CPU 与 PCIe 连接器的针位、机械键位不同，不能直接互换。该文件用于用途/安全概念说明，不代表每款 PSU 的线束针序均相同。[Intel ATX12VO Desktop Power Supply Design Guide](https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=17)
- Intel 桌面 PSU 指南列出 ATX 主供电 24-pin 布局。[Intel Power Supply Design Guide](https://www.intel.com/content/dam/www/public/us/en/documents/design-guides/resellers-power-supply-design-guide-changes.pdf#page=33)
- 12V-2×6 的外形参考 Intel 设计指南相关线束图。[Intel 12V-2×6 Cable Assembly](https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=62)
- ATX/EPS 既有候选中的通用双排壳体参考 Molex 5557 系列。[Molex 5557 Series](https://www.molex.com/en-us/products/series-chart/5557)

不同厂商或不同 PSU 型号的模组线缆可能具有不同的 PSU 端接线定义。插头外形相近不能证明电缆可互换。该样件不展示或推断电气针序、额定电流、认证、PSU 端口或任何型号组合兼容性。实际装配需按主板、显卡和电源厂商说明核对并使用该 PSU 认可的线束。它也不替代断电安全步骤。

几何由已有程序化教学资产组合，未复刻某一整机、厂商 PCB 或真实线束全长。两类 GPU 接头展示互斥的接口形态，不暗示所有显卡均同时具备两种接口。EPS 名称表示教学常用称呼，实际端口应看主板标注与手册。

## 资源统计与静态验收

- GLB 为 987,440 bytes，22 个 glTF mesh，20 种材质，18,868 个三角面，无贴图。
- 四个语义根节点分别为 `power-atx24-selection-root`、`power-eps8-selection-root`、`power-pcie6plus2-selection-root` 与 `power-12v2x6-selection-root`；其所有可点选子节点共享对应前缀。
- 源 GLB 导入后执行 Blender game profile QA。无非流形边、退化面、零长度边或不一致法线。QA 因源资产大量没有 UV，以及部分导线管/封装面使用重叠 UV 而报告 UV 项；没有贴图，也不使用 UV 烘焙。QA 还将连接器插头与插座的预期贴合面、复制触点标为局部共面/反向贴合。组合保持原几何，未以自动偏移破坏插入关系。
- 只做了 Blender 资产制作、离线渲染与静态 GLB/源码核对。游戏测试、项目构建、浏览器中的命中体验、性能与运行时失败回退均未验收。
