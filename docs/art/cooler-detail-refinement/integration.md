# 散热器候选接入

设置 `VITE_REAL_PC_COOLER_CANDIDATE=true` 后，标准 V4.2 Blender 资源集使用 `/models/real-pc-cooler-candidate/cooler.glb`。默认关闭。工坊预览由共享上下文的 `cooler` 选择控制，需主力加入部件列表与默认选择。

候选加载失败或超过 12 秒时，单独回退标准 `/models/real-pc-v42-staging/cooler.glb`。其他候选继续复用。现有预览状态通过 `variantFallbacks().cooler` 上报。标准资源等待上限为 25 秒，模型创建异常沿用完整标准 V4.2、V4.1 和手动重试边界。

候选 SHA-256 `3fed68053de20f884b19b50b7cc83bb654002d072932778489d01d7268fbce34`，427000 字节。标准 SHA-256 `cd5d850074b7356b377f2ffc89071cc1d175265fb421dda54fecd133a24365ea`，295088 字节。

自定义资源目录、V2 和 V4.1 保持原路径。现有画布所有者负责释放，`cooler` ID、坐标、装拆路径和点选保持原契约。关闭开关恢复标准资源。

仅静态接入。冷板贴合、风扇方向、组合加载与渲染成本待获准后验收。
