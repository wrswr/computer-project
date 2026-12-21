# GPU 材质候选

基于 public/models/real-pc-gpu-v2-candidate/gpu.glb。只修改 glTF 材质参数，保留二进制几何、节点、变换、UV 和装配坐标。候选未接入游戏，默认资源未变。

## 文件
- gpu-matte.glb：独立候选，1,831,068 字节，SHA-256 2d2cbc3a0bee96c9fc6681ef65ce6addc0978f0d479e03721531cf5972668fa4。
- 原资源：1,831,568 字节，SHA-256 a8d533bd56d7853f553e0d84d0795277d235533c0bc9012450ef32dbb50d6e87。
- before.png、after.png、comparison.jpg：同相机、同灯光与曝光的离线对比。
- make_candidate.py：材质改写；render.py：Blender 渲染；montage.py：拼图。

## 调整与边界
PCB 调为低反射黑绿；风罩提高粗糙度并降低金属度；扇叶采用较哑的聚合物参数，橡胶感仅为外观近似，真实风扇通常使用工程塑料。鳍片保留金属反射，深色鳍片与饰件分别调节粗糙度和金属度。参数为 glTF 线性颜色与 PBR 因子，未添加照片贴图。

Blender 5.2.6，Cycles CPU 两线程，640×440，8 samples，AgX，曝光 -1.5。该图用于观察材质差异，灯光并非游戏现场。无新微表面纹理、PCB 走线或几何改造；现有模型的平面与风罩轮廓限制仍在。游戏内光照、透明度与性能尚未实测。未运行游戏测试、构建、浏览器或 Docker。
