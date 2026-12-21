# NVMe 候选接入

设置 `VITE_REAL_PC_NVME_CANDIDATE=true` 后，标准 V4.2 Blender 资源集使用 `/models/real-pc-nvme-candidate/storage.glb`。默认关闭。支持与 VRM、GPU、CPU、DIMM 候选同时启用。自定义资源目录、V2 和 V4.1 保持原路径。

候选加载失败或超过 12 秒时，单独回退标准 `/models/real-pc-v42-staging/storage.glb`，其他候选与共享资源继续复用。标准资源等待上限为 25 秒。模型创建异常沿用完整标准 V4.2、V4.1 与手动重试边界。现有画布所有者管理资源释放，`storage` 的 ID、坐标、装拆路径和点选契约保持原样。

候选 SHA-256 `3c0d3ae2fd6ec4ecfa257f6b2f2208c06bc244a32a45b33cea3ff2d29cff86f3`，120968 字节。标准资源 SHA-256 `c406c079d973cb56b66462104d10028c6c0d39bc7a69fc87081ae4a03d789a24`，56340 字节。关闭开关即可恢复标准资源。

仅静态接入。实际插槽贴合、组合加载、点选与渲染成本待获准后验收。
