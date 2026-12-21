# CPU 塔式散热器候选

## 交付

- [同机位对比](comparison.jpg) 左标准、右候选。依次为整体、鳍片侧面、冷板底面。
- [可编辑工程](cooler-candidate.blend) · [实时 GLB](cooler-candidate.glb)
- [建模](make_cooler.py) · [导出](export_cooler.py) · [渲染](render_cooler.py)

## 结构与范围

基于 V4.2 沿用的 V4.1 塔式散热器，保持冷板中心原点及 6.35 导出比例。原件包络约 72 × 126 × 160 mm，轴向按 Blender X/Y/Z。候选采用带折边轮廓的 44 层鳍片、五根六毫米热管、扭转风扇叶片、角部螺钉座和弹簧扣。热管下端收向冷板，补充安装桥连接。

这是通用塔式散热器教学样件。鳍片与热管接触采用几何近似，未模拟焊接孔、公差、压紧力或热阻。冷板与 CPU 顶盖、扣具与主板的实际间隙仍需具体型号资料确认。

## 资源记录

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| 字节 | 295088 | 427000 |
| 三角面 | 10876 | 14240 |
| 网格 | 5 | 10 |

候选 SHA-256 `3fed68053de20f884b19b50b7cc83bb654002d072932778489d01d7268fbce34`。

标准 `public/models/real-pc-v42-staging/cooler.glb` 保留。候选尚未接入，游戏内贴合、点选和帧耗待后续验收。

## 重建

以 `public/models/real-pc/blender-parts/v4.1/pc-world-atx-parts-v4.1.blend` 执行 `make_cooler.py`，再对生成的工程执行 `export_cooler.py` 与 `render_cooler.py`。Blender 5.2.6 使用 CPU 两线程、12 采样。前后图使用相同相机、灯光和曝光。
