# 双风扇显卡几何精修候选

[风扇面同机位对比](comparison.jpg) · [背面前](back-before.png) / [后](back-after.png) · [Blender 工程](gpu-geometry.blend) · [GLB](gpu-geometry.glb)

重做分段风罩、斜面肩部、风扇叶片与轮毂、鳍片堆叠、挡板框和固定螺丝。保留原 PCB、冷板、背板、供电接口及装配定位。背板沿用原几何，背面变化主要来自材质。

[MSI RTX 4060 VENTUS 2X 官方参考](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC)用于双风扇、散热和外观结构参考。候选为无品牌教学卡，叶型、端口和尺寸细节为近似设计，未使用厂商照片贴图。局部表面磨砂通过内嵌粗糙度图呈现。

| 项目 | 原候选 | 本候选 |
| --- | ---: | ---: |
| GLB 字节 | 563,924 | 1,831,568 |
| 三角面 | 13,944 | 17,290 |
| 材质 | 14 | 16 |

SHA-256 `a8d533bd56d7853f553e0d84d0795277d235533c0bc9012450ef32dbb50d6e87`。保留原部件坐标与导出比例；风罩边缘存在约 0.1 mm 的细节变化。游戏内插接、遮挡和性能尚未验收。

## 重建

Blender 5.2.6 两线程加载 `../gpu-detail-refinement/gpu-detail-candidate.blend` 后执行 `build.py`，再加载生成的 `gpu-geometry.blend` 执行 `export.py`。背面图由 `render_back.py` 生成。复用 `../gpu-pbr-pilot/` 的原创粗糙度图。

GPU v2 现已接入默认关闭的候选入口，失败回退标准显卡。游戏测试、构建、浏览器和 Docker 未运行。
