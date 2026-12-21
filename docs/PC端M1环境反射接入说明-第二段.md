# PC 端 M1 环境反射接入（第二段）

冒险地图 Canvas 直接挂载共享 `StudioEnvironment`。环境贴图由当前 WebGL renderer 管理，性能档不启用；卸载时还原场景原环境，并在最后一个引用释放后 dispose PMREM render target。

此改动只加入环境反射，没有新增方向光/点光、调整现有灯光强度、tone mapping、Canvas 配置或帧循环。冒险地图现有按需/活动帧行为保持。该段没有运行视觉或性能验收，也未修改 `StudioEnvironment` 本身。
