# PC 首版验收索引

## 2026-12-19 当前验收基线

[严格门禁报告](evidence/pc-release/2026-12-19T01-21-53-117Z/report.json)47/47 自动通过，源码指纹一致，六项人工签核待完成。ATX 模型见[冻结交付](evidence/atx-parts-blender-v4.1/README.md)与[工坊集成实测](evidence/2026-12-15/real-pc-workshop-2026-12-18T22-29-01.242Z/README.md)。运维见[隔离复验](evidence/2026-12-18/ops-current-recheck/README.md)。


## 2026-12-18 历史验收

[最新自动门禁](evidence/pc-release/2026-12-18T19-23-24-053Z/report.json) 42/42 通过，源码指纹一致。[擂台 PC 全流程](evidence/pc-release/2026-12-18T19-23-24-053Z/34-e2e-precision-arena-resume-browser.log)覆盖点选、结算、重开与隔离。[玩法加载恢复](evidence/pc-release/2026-12-18T14-33-50-525Z/26-e2e-first-load-lazy-clinic-browser.log)覆盖模块失败后的导航与存档。另见[装机试装比较](evidence/2026-12-18/builder-part-trial/README.md)和[工坊复验](evidence/2026-12-15/real-pc-workshop-2026-12-18T12-04-59.361Z/README.md)。六项人工或真实环境签核仍待完成，尚未部署生产。

本索引汇总已有证据。各证据的内容版本、设备与验收范围以对应报告为准。正式发布需要核对当前源码指纹，并完成[发布签核](PC发布检查.md)。

## 游戏与内容

| 范围 | 已有证据 | 边界 |
| --- | --- | --- |
| 冒险主线 | [13 岛失败、复仇、维修、刷新与回放](evidence/2026-12-15/adventure-keyboard-campaign/README.md) | CPU 单关和全战役键盘记录分别见报告。 |
| 门诊 | [campaign-1.5.96 的 72 案 PC 闭环](evidence/2026-12-14/clinic-full-matrix-96-pc/README.md) | 使用隔离浏览器与合成操作。 |
| 装机 | [PC 键盘任务](evidence/2026-12-15/builder-keyboard-pc/README.md)、[桌面与笔记本视口](evidence/2026-12-15/builder-viewport-pc/README.md)、[可旋转缩放且支持遮挡区定位点选的 ATX 真机主舞台](evidence/2026-12-15/builder-real-atx-preview/README.md) | 额外部件、更多型号与规则方案分布见对应报告及[覆盖报告](evidence/2026-12-15/builder-strategy-coverage/README.md)。 |
| 真机装配工坊 | [自动与逐件拆装、旋转、刷新隔离、2×→1× DPR 恢复](evidence/2026-12-15/real-pc-workshop-2026-12-15T08-03-54.572Z/README.md)、[60Hz 连续输入 GPU 采样](evidence/2026-12-15/pc-render-benchmark/README.md) | 本机 headless GPU 路径约 59 FPS；可见窗口、低端 PC 与长时性能仍待验。 |
| 自由实验 | [CPU 缓存挑战](evidence/2026-12-14/free-lab-cache-pc-2026-12-14T07-06-27-682Z/README.md)、[自然键盘流程](evidence/2026-12-15/free-lab-keyboard/README.md) | 同工况 A/B 与恢复。 |
| 防线与擂台 | [防线首领与复盘](evidence/2026-12-14/hardware-defense-2026-12-14T05-29-43-331Z/README.md)、[竞技排位](evidence/2026-12-14/precision-arena-ranked-pc/README.md) | 成绩与回放按各自报告记录的版本验证。 |
| 启动密室 | [三条航线 PC 复验](evidence/2026-12-15/boot-escape-pc-2026-12-15T12-01-29-040Z/README.md)、[战役隔离](evidence/2026-12-15/boot-campaign-isolation/README.md) | 分支、检查点和键盘测试范围以记录为准。 |

## 在线与工程

- [隔离多人服务回归](evidence/2026-12-15/multiplayer-e2e/api-isolated-current-source-20261215-162600.md)使用当前工作区源码和独立 PostgreSQL 复验重启恢复、并发、回放与篡改拒绝。
- [多人浏览器回归](evidence/2026-12-15/multiplayer-e2e/browser-isolated-20261215-162001.md)于 2026-12-15 16:20 重新通过，覆盖四个会话的匹配、观战、六轮、刷新重连和存档隔离。此轮关闭 WebGL；3D 绘制另有专项证据。
- [并发与限流基准](evidence/2026-12-15/multiplayer-load/README.md)覆盖本机回环突发与 30 秒持续段。目标部署规格和公网长时负载仍待测。
- 运行 `pnpm verify:pc-release -- --require-signoff` 获取当前源码指纹、自动检查结果及待签核项。历史证据需由验收负责人核对版本差异。
- 当前代码最近一次严格发布门禁为 24/24 自动检查通过，源码指纹一致；报告见[2026-12-16 PC 发布门禁](evidence/pc-release/2026-12-16T09-36-27-918Z/report.json)。`releaseReady` 仍为 false，六项人工与生产环境签核待完成，详见[发布检查](PC发布检查.md)。

## 2026-12-16 内容工作台与当前源码

- [内容工作台草稿恢复、旧键迁移和发布复验](evidence/2026-12-16/studio-portable/README.md)：22 项隔离 UI 检查与 18 项草稿校验通过，独立运行时 A/B 灰度回滚通过。
- [A/B 发布运行时报告与截图](evidence/2026-12-16/content-runtime-versions/report.json)：六类模式读取不同版本，回滚后旧比赛按冻结版本复算。
- [PC 发布门禁](evidence/pc-release/2026-12-16T06-27-08-888Z/report.json)：24/24 自动检查通过、指纹一致。六项真实环境或负责人签核待完成，发布状态仍待验。
- [2026-12-16 当前源码严格门禁](evidence/pc-release/2026-12-16T15-46-14-159Z/report.json)：24/24 自动检查通过，`campaign-1.5.96` 指纹前后一致；严格发布状态仍待六项人工/真实环境签核。
- [冒险 CPU 单关自然键盘复验](evidence/2026-12-16/adventure-cpu-tab/README.md)：36 次 Tab/Shift+Tab、13 次 Enter，阶段焦点可见且未丢失，刷新回放通过。
- [门诊 `.96` 当前源码分段复核](evidence/2026-12-16/clinic-full-matrix-96-pc-recheck/README.md)：72 个当前病例 ID 均有分段覆盖，其中 42 案完成标准流程的整批刷新比较；没有把分段复核称为一次新的连续 72/72 运行。
- [ATX 拆装工坊当前源码复验](evidence/2026-12-15/real-pc-workshop-2026-12-16T09-43-55.014Z/README.md)：自动/逐件双向装拆、3D 直点、错序/断电约束、刷新隔离通过；桌面和刷新后的笔记本均验证实际模型绘制。
- [多人隔离服务端回归](evidence/2026-12-16/multiplayer-isolated-current/README.md)及[四会话在线 UI 回归](evidence/2026-12-16/multiplayer-browser-current/README.md)：当前源码六回合服务端复算、断线/重启/篡改与删号匿名回放通过；UI 端覆盖匹配、观战、刷新和结算。

## 发布前待办

- 在目标低端 PC 和笔记本上验证帧率、显存、长时运行与窗口缩放。
- 完成真实辅助技术验收。按[试玩与延迟迁移协议](PC试玩与延迟迁移验收.md)开展自愿试玩。
- 在正式目标环境验证域名、TLS、邮件、告警、异地恢复与成本预算。
- 确认发布与回滚负责人，按[生产部署与灾备](生产部署与灾备.md)演练。由负责人核对证据后签核。

当前未完成以上人工与生产签核，发布状态保持待验。

- 2026-12-15 最新自动门禁 23/23 通过，源码指纹一致，见[报告](evidence/pc-release/2026-12-15T10-46-24-544Z/report.json)。内容工作台完整浏览器回归与四类排位跨内容回滚复算已通过，见[运行时版本证据](evidence/2026-12-15/content-runtime-versions/README.md)。六项人工或生产签核仍待完成。

- 冒险排位隔离修复后，PC 自动门禁 23/23 通过，源码指纹一致。见[最新报告](evidence/pc-release/2026-12-15T11-04-47-704Z/report.json)。严格模式仍因六项人工及生产签核待完成而返回 2。

- 当前源码的 [PC 发布门禁]( evidence/pc-release/2026-12-15T12-18-16-405Z/report.json) 已通过 23/23 自动检查，指纹一致。严格模式返回 2，六项签核仍待完成。模拟命令扩展证据见[命令矩阵](evidence/2026-12-15/simulation-command-matrix/README.md)。

- [云档跨版本保护]( evidence/2026-12-15/cloud-version-isolated/README.md)覆盖隔离 API、未来版本提示和双端冲突选择。实体双机网络仍待验收。

- 最新 [PC 发布门禁](evidence/pc-release/2026-12-15T13-22-56-946Z/report.json) 23/23 自动检查通过，源码指纹一致。严格模式返回 2，六项外部签核仍待完成。

- [当前源码多人浏览器隔离回归](evidence/2026-12-15/multiplayer-e2e/browser-current-source.md) 16 项通过，使用独立数据库。WebGL 与真实网络验收另计。

- 多人回归脚本更新后的 [PC 最新门禁](evidence/pc-release/2026-12-15T13-28-05-649Z/report.json) 23/23 通过，源码指纹一致。六项签核仍待完成。

- [门诊与启动历史云档](evidence/2026-12-15/clinic-cloud-capacity/README.md)已验证全案与满额混合历史的双端恢复、超限保护及重试。

- [最新 PC 门禁](evidence/pc-release/2026-12-15T13-49-09-971Z/report.json) 24/24 自动检查通过，源码指纹一致。严格模式返回 2，六项签核待完成。
