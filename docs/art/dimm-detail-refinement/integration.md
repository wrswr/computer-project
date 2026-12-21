# DIMM 候选接入

设置 `VITE_REAL_PC_DIMM_CANDIDATE=true` 后，标准 V4.2 Blender 资源集使用 `/models/real-pc-dimm-candidate/memory.glb`。默认关闭，可与 VRM、GPU、CPU 开关同时启用。自定义资源目录、V2 和 V4.1 保持原路径。

候选加载失败或超过 12 秒时，单独回退标准 `/models/real-pc-v42-staging/memory.glb`。其他候选及共享资源继续复用。模型创建异常时沿用完整标准 V4.2、V4.1 与手动重试边界。现有画布所有者负责释放，`memory` 部件 ID、装拆路径与点选保持原契约。

候选 SHA-256 `c5a44e908087a22eec2d421abe01250bc4d7358f796157f663323c9f9ff0904f`，705204 字节。标准 SHA-256 `219694c1d6d44d9c5cf6c97f3f07023d4573b5cf182bf80c906102499c95bf10`，423476 字节。关闭开关即可恢复标准资源。

仅静态接入。实际槽位贴合、点选、组合加载和渲染成本待获准后验收。
