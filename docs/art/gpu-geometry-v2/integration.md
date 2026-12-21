# GPU v2 接入记录

现有 GPU 候选选择指向 `/models/real-pc-gpu-v2-candidate/gpu.glb`，对应 `public/models/real-pc-gpu-v2-candidate/gpu.glb`。默认关闭，沿用现有 GPU 候选开关、状态报告及 gpuCandidate 失败后回退标准资源的路径。UI/context 无改动。

SHA-256 `a8d533bd56d7853f553e0d84d0795277d235533c0bc9012450ef32dbb50d6e87`。导出沿用原候选的 X 轴 90° 旋转、6.35 比例和 Y 向上，保留 GPU 局部原点及供电口定位。

原候选保留在 `public/models/real-pc-gpu-candidate/gpu.glb`，SHA-256 `db775c19c1898ae398602424e870b941c12f1894d6c88ed8b13e4fd7e2d7373e`，供人工回退参考。自动回退继续使用标准 V4.2 GPU。

原 PBR 试点、贴图脚本和对比保存在 `../gpu-pbr-pilot/`。v2 工程、生成与导出脚本和对比保存在本目录。仅静态核对路径与导出变换，游戏内装配、显示与性能尚未实测。未运行游戏测试、构建、浏览器或 Docker。
