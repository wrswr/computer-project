# PSU 候选接入

设置 `VITE_REAL_PC_PSU_CANDIDATE=true` 后，标准 V4.2 Blender 资源集默认选择 `/models/real-pc-psu-candidate/psu.glb`。默认关闭。工坊预览以共享上下文的 `psu` 选择为准，可与 VRM、GPU、CPU、DIMM、NVMe 同时使用。

候选加载失败或超过 12 秒时，单独回退标准 `/models/real-pc-v42-staging/psu.glb`。其他候选和共享资源继续复用。现有预览状态通过 `variantFallbacks().psu` 上报，需主力在预览上下文的部件列表及默认选择中加入 `psu`。

标准资源等待上限为 25 秒。模型创建异常沿用完整标准 V4.2、V4.1 与手动重试边界。自定义资源目录、V2 和 V4.1 保持原路径。现有画布所有者负责释放资源，`psu` ID、坐标、装拆与点选契约保持原样。

候选 SHA-256 `f2062c146463f5c150b176e5698b0f74a3d0342f774a6f75093c6c632ba0f8d0`，682844 字节。标准 SHA-256 `33a9c496b1513c9cb93510298ffcc38994ac5b55db58db95264c5efe9b0c1d19`，175564 字节。关闭开关即可恢复标准资源。

仅静态接入。格栅绘制成本、线束贴合及回退状态仍待获准后验收。
