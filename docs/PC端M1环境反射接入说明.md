# PC 端 M1 环境反射接入（第一段）

整机预览、拆装工坊及电脑门诊的桌面、迷你机和笔记本场景共用 `StudioEnvironment`。它使用 `RoomEnvironment` 经当前 WebGL renderer 的 `PMREMGenerator` 生成环境贴图，强度固定为 0.65；不替换现有灯光或 tone mapping。性能档不生成环境贴图，失败时继续使用场景原有直接光照。

环境贴图按 renderer 缓存引用计数，组件卸载时恢复场景之前的 environment/intensity；最后一个使用者释放时 dispose PMREM render target。此说明只覆盖这三处接入，未涉及 `GameStages`、冒险场景及其他正式特写；无运行时、视觉或低端显卡实测。
