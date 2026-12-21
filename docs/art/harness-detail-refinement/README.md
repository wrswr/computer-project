# ATX 供电线束写实候选

## 交付

- [同机位对比](comparison.jpg) 左侧为 V4.2 精修线束基线，右侧为候选，依次为全景与 24 针端近景。两侧使用相同灯光、曝光和就位姿态。
- [Blender 工程](harness-candidate.blend) · [GLB](harness-candidate.glb)
- [生成](make_harness.py) · [导出](export_harness.py) · [渲染](render_harness.py)
- 游戏候选 `public/models/real-pc-cabling-candidate/powerCabling.glb`，SHA-256 `6848cb8cd6d3f6078b0a66baab4b50138537729d2c4009c2d9167de2231ccf4d`。

基于 `docs/evidence/atx-v42-refined/atx-cable-refined.blend` 的已有走线与接头位置，增加凹入端子口、塑料导向边、卡扣唇和出线缓冲筋，区分 PVC 与尼龙材质。接头为教学结构，电源端模组接口针序及外形随厂商和型号变化，不能据此混用线材。

## 坐标与资源

沿用原点和导出变换（Blender 旋转 X 90°、缩放 6.35，glTF Y 向上）。从精修基线的六个姿态插值生成当前 `motion-paths.json` 所需的十个阶段，导出九个形变目标，顺序为 0.045、0.09、0.135、0.18、0.4、0.65、0.775、0.82、1。新增细节在各姿态保持顶点对应。插值形态与标准资源的每一帧不保证完全相同。

| 项目 | 标准 V4.2 | 候选 |
| --- | ---: | ---: |
| GLB 字节 | 1,285,588 | 2,667,500 |
| 三角面 | 9,632 | 16,288 |
| 材质图元 | 2 | 7 |
| 形变目标 | 9 | 9 |

资源约增加 1.38 MB、6,656 个三角面。多材质和形变会增加绘制及显存成本，游戏内帧时间与近距离遮挡尚未实测。

## 接入与回退

`modelResource.ts` 将线束作为独立资源加载，候选失败或超时后仅回退标准线束。`ResilientRealPcModel.tsx` 提供独立开关 `VITE_REAL_PC_CABLING_CANDIDATE=true`，默认关闭。已有候选可同时启用，沿用原装拆与释放路径。

工坊已将 `powerCabling` 加入预览选择、默认值和回退状态。默认使用标准资源，候选可在工坊单独切换。

## 重建与限制

Blender 5.2.6，后台 CPU 两线程。以精修工程运行 `make_harness.py`，再以输出的 `harness-candidate.blend` 分别运行 `export_harness.py` 和 `render_harness.py`。渲染使用 Cycles CPU、12 采样及降噪。

线束走向继承精修候选，局部线间距离、连接器实际针型及机箱间隙仍需按实物确认。未执行游戏测试、构建、浏览器或 Docker；实际选取、装拆中间帧与帧时间待后续授权验收。
