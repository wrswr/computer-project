# GPU 板边走线与焊点候选

## 参考
- [PCWorld 拆解文章](https://www.pcworld.com/article/420096/graphics-card-dissection-we-dismembered-a-video-card-to-show-you-how-it-works.html)，裸板图通过 [TechHive 图片地址](https://images.techhive.com/images/article/2016/03/290xteardown-7-of-15-100650536-gallery.jpg) 查看。参考黑色阻焊层、铜走线、密集贴片和金手指的相对关系。
- 拆解图是 Radeon R9 290，仅作为结构参考。模型使用原创布局，不复制图片、商标或实际电路网络。

## 交付
- gpu-pcb-edge.glb，1,910,056 字节，SHA-256 de9b5005ac4947fc6656eda876ce6682382b7fe06c3b077ac4f6bf770edcaf91。
- make_candidate.py 从上一轮 gpu-matte.glb 构造独立候选。原有网格、节点、坐标和材质保留，新增四组批处理几何，覆盖背板边缘实际露出的窄条 PCB。
- before.png、after.png、comparison.jpg 为同机位板边近景。render.py 为 Blender 5.2.6 离线渲染脚本，Cycles CPU 两线程，720×420，8 samples。

## 边界
背板遮挡了大部分 PCB。此处只在一段约 0.8 mm 宽的示意板边增加阻焊下走线、过孔环和少量贴片焊端。比例按约 300 mm 卡长估算。细节是视觉教学示意，未模拟真实网络、层间连接或电气功能。原模型的板边宽度和背板形态限制了可见面积，正常游戏距离下变化可能很小。未覆盖的主板区域仍沿用原模型。未接入默认资源，未验证游戏内显示与性能。
