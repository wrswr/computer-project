# 硬件目录 V27 显示器补充

V27 加入两款分辨率和刷新率定位不同的 Dell 显示器。

| 目录 ID | 型号 | 目录模式 | 接口与模式限制 |
| --- | --- | --- | --- |
| `monitor-dell-p2422h` | Dell P2422H，23.8 英寸 IPS | 1920 × 1080 @ 60 Hz | HDMI 1.4、DisplayPort 1.2、VGA；当前 MonitorPart 仅列 HDMI / DisplayPort 数字输入 |
| `monitor-dell-g2724d` | Dell G2724D，27 英寸 QHD Fast IPS | 2560 × 1440 @ 165 Hz（产品最高标称模式） | DP 1.4 支持 165 Hz，HDMI 支持 144 Hz；产品支持 Adaptive-Sync、G-SYNC Compatible 与 FreeSync Premium |

规格来源为 Dell [P2422H 用户指南](https://dl.dell.com/manuals/all-products/esuprt_electronics_accessories/esuprt_electronics_accessories_monitor/esuprt_monitor_p_series/dell-p2422h-monitor_User%27s-Guide_en-us.pdf) 和 [G2724D 产品页](https://www.dell.com/en-us/shop/dell-27-gaming-monitor-g2724d/apd/210-bhxc/monitors-monitor-accessories)。P2422H 的官方资料确认 1920 × 1080 @ 60 Hz 与 HDMI 1.4 / DP 1.2 输入。G2724D 的产品资料按 HDMI 144 Hz、DisplayPort 165 Hz 区分 2560 × 1440 模式。核对日期为 2026-12-22。

## 字段边界

- `MonitorPart.refreshHz` 只存产品最高标称模式，所以 G2724D 记录 165 Hz。它不能表达接口各自上限，模式差异保留在型号说明。
- 分辨率和刷新率还依赖 GPU 输出、线材、显示器输入选择与 OSD 设置。面板刷新率只代表可接受的显示更新模式，不是 GPU 渲染帧数或游戏 FPS。
- 现有类型不表达 HDR、Adaptive-Sync/G-SYNC/FreeSync 认证条件或每个接口模式。本次没有新增这些字段或改动确定性规则。
- 新 ID `monitor-dell-p2422h` / `monitor-dell-g2724d` 在目录 V27 前无法解析。`getBuildParts('monitor', ..., catalogVersion)` 同步过滤旧目录选项。默认配置、验分 schema 与 `pcw-build-v19` 不变，API 内置内容版本为 `builtin-build-v27`。

本次只做源码和规格静态核对，没有运行测试、构建、浏览器或 Docker。历史目录读取、视频链路兼容与显示挑战回归仍未动态验收。
