# CPU 候选接入

设置 `VITE_REAL_PC_CPU_CANDIDATE=true` 后，标准 V4.2 Blender 资源集使用 `/models/real-pc-cpu-candidate/cpu.glb`。默认关闭。可与 `VITE_REAL_PC_VRM_CANDIDATE`、`VITE_REAL_PC_GPU_CANDIDATE` 同时启用。自定义资源目录、V2 和 V4.1 保持原路径。

CPU 候选加载失败或超过 12 秒时，单独请求标准 CPU。其他候选与共享资源继续复用。标准资源等待上限为 25 秒。模型创建异常时沿用完整标准 V4.2、V4.1 和手动重试边界。资源由现有画布所有者释放。部件 ID、定位、动画和点选保持原契约。

候选 SHA-256 `8ca478e50cf44023a5de8eee860ab4e101e16c63361b8c7dab5ba3cd3fabf6d6`，458400 字节。标准 CPU 位于 `/models/real-pc-v42-staging/cpu.glb`，SHA-256 `ec2d43c9789db14c657535cf775f8dbbec3a51b7a4cbfe79dabc89053956766f`，253672 字节。关闭开关即可回退，标准资产保留。

仅静态接入。插座贴合、运行时回退、点选与渲染成本待获准后验收。
