# AM5 CPU 与插座近景候选

[同机位对比](comparison.jpg) 左为原版、右为候选，依次为顶面、斜视、底面。[插座斜视](socket-angle.png) · [触点顶视](socket-top.png)

[可编辑工程](cpu-socket.blend) · [CPU GLB](cpu-pbr.glb) · [独立插座 GLB](socket-reference.glb)

沿用原 CPU 原点和 40 mm 教学封装。增加顶盖加工纹 PBR、激光标记与基板边缘焊盘，保留平面底部焊盘。插座单独展示压框、座体与斜向弹片，使用 CPU 局部坐标。插座不能直接叠加到现有主板插座。

参考 [AMD AM5 快速指南](https://www.amd.com/content/dam/amd/en/documents/partner-hub/ryzen/amd-socket-am5-quick-reference-guide.pdf)与 [AMD 产品外观资料](https://www.amd.com/content/dam/amd/en/documents/corporate/events/computex-2024-keynote.pdf)。图案为原创生成。弹片数量、触点排列、压框和加工纹属于教学近似，不能用于针脚定义、机械公差或压力判断。

| 资源 | 字节 | 三角面 |
| --- | ---: | ---: |
| CPU | 4,006,404 | 9,006 |
| 插座参考 | 161,440 | 2,920 |

CPU SHA-256 `85d99890289c838514d16255c0aa6bc63b493f7c92b0078eb158758c932d2669`。插座 SHA-256 `44876f73103d040d6ee5445c4fdfa64747b956666201b88f97b9b99aaa1f2ab7`。CPU 内嵌三张贴图，体积主要来自 1024² 加工纹，后续可降采样。

## 复现

运行 `maps.py` 生成贴图。Blender 5.2.6 两线程加载 `../cpu-detail-refinement/cpu-detail-candidate.blend` 执行 `build.py`，再加载 `cpu-socket.blend` 执行 `export.py` 和 `render_socket.py`。

CPU 导出沿用原 V4.2 的旋转及 6.35 比例。CPU 现已接入默认关闭的候选入口，失败回退标准 CPU。插座仅作独立参考。游戏内贴合、拾取及性能尚未验证，未运行游戏测试、构建、浏览器或 Docker。
