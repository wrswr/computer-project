# PC WORLD

[项目启动、运行与功能报告](docs/项目启动运行与功能.md)

PC WORLD 是一款以 2.5D 冒险、策略关卡和竞技挑战为核心的电脑硬件题材游戏。玩家从主板群岛接取任务、处理虚拟电脑故障、突破区域并解锁后续挑战；硬件知识通过行动反馈和战后复盘呈现。硬件学院与电脑门诊是辅助玩法，不是产品主身份。完整目标包括冒险世界、装机挑战、性能擂台、自由实验、硬件防线、启动密室、账号云存档、排行榜和真人竞技。当前项目仍在开发，单机原型与在线底座都不代表完整交付。

## 一键启动

后端和稳定试玩使用 Docker Desktop 的 Linux 容器。首次拉取镜像和依赖需要网络；依赖锁文件不变时，容器会复用卷内安装结果。使用 `./dev.ps1 up` 构建并启动全部 Docker 服务。

```powershell
./dev.ps1 up
```

稳定试玩构建版运行 `./dev.ps1 preview` 后打开 [http://localhost:5175](http://localhost:5175)。源文件热更新运行 `./dev.ps1 host-dev`：前端使用宿主机已有的 Node/pnpm 环境并打开 [http://localhost:5176](http://localhost:5176)，API、实时房间和 PostgreSQL 继续由 Docker 管理。默认单机页面可在后端未启动时运行；账号/云存档/多人需要 Docker API 服务可用。网页端口只绑定到本机回环地址。查看容器状态：

```powershell
docker compose ps
docker compose logs -f web api realtime db
```

首次试玩可以直接运行 `./dev.ps1 preview`。命令从当前源码构建试玩版并等到页面可用，成功返回后打开 [http://localhost:5175](http://localhost:5175)。若启动失败，可运行 `docker compose --profile preview logs preview` 查看构建和启动日志。源文件热更新使用 `./dev.ps1 host-dev`（按 Ctrl+C 停止前端）。管理脚本还支持 `status`、`logs`、`restart`、`rebuild` 和 `down`。

Docker 镜像按服务保留最新构建：up/rebuild 和正式部署清理已被替代且未被容器引用的 PC WORLD 镜像；隔离验收在退出时只清理自己的临时镜像，不执行全局清理，也不删除共享基础镜像。

本机首次需要进入内容/运营后台时，运行 ./dev.ps1 admin-init。它只在 git 忽略的 .env 中生成或复用随机 owner 凭证，重建 API 并检查权限接口；不会把令牌打印到控制台。随后打开 http://localhost:5174/admin/operations 或 /admin/content，从 .env 复制 ADMIN_API_TOKEN 粘贴登录。

本地需要真实体验注册验证、验证邮件重发或密码找回时，运行 `./dev.ps1 email-test`。该命令启动 Compose 的 Mailpit 邮箱沙箱并启用验证门禁，浏览器打开 [http://localhost:8025](http://localhost:8025) 收取邮件；它只捕获邮件，不会发送到外部地址。验证完后运行 `./dev.ps1 email-test-off` 恢复默认 API 邮件配置并停止邮箱沙箱。生产环境使用 Resend，配置真实 HTTPS 地址、已验证发件人和密钥。

运行隔离开发栈验收（使用独立临时端口、Compose 项目和数据库卷，不会停止当前开发栈）：

```powershell
pnpm verify:dev-compose
```

运行隔离数据库上的服务端多人验收（创建独立 Compose 项目和临时数据库，不停止或共享当前 Realtime 权威锁；临时账号、容器、网络及数据库卷会自动清理）：

```powershell
pnpm e2e:multiplayer-isolated
```

`pnpm e2e:multiplayer` 适用于当前没有其他 Realtime 实例持有同一 PostgreSQL 权威锁的隔离环境；开发 Compose 已启动 Realtime 时请使用上述隔离入口。

运行账号邮件、验证/重发、密码找回与账号恢复验收（会短暂重建本地 API，并在 Mailpit 里读取测试邮件）：

```powershell
pnpm e2e:account-recovery
```

运行本机 IndexedDB 迁移和损坏存档恢复验收（使用临时 Edge 档案，不读写日常玩家档）：

```powershell
pnpm verify:indexeddb
pnpm e2e:save-recovery-browser
```

停止容器但保留数据库存档：

```powershell
docker compose down
```

本地开发数据库默认密码 `pcworld-dev-only`，仅供本机使用。部署或团队共享环境须设置独立的 `POSTGRES_PASSWORD`，并配置 HTTPS、备份和生产会话策略。数据库数据保存在 Compose 命名卷中。

## 当前实现

- React、TypeScript、Vite 与 React Three Fiber；主入口为 2.5D 主板群岛，低多边形浮岛按区域生成，场景画质支持性能分档。
- 冒险地图有 13 个硬件/系统区域、4 章叙事、战术扫描、限时决策、修复/快修分支、失败重部署、区域评分和确定性回放；每区可关联相关玩法路线。
- 电脑门诊有 14 个病例、根因/并发症/正常三态检查、真实拆装状态、兼容阻断、复测和结案档案。
- 装机挑战有练习、VRAM 进阶和毕业挑战；覆盖部件兼容、功耗/散热、性能/稳定/能效评分。本机个人最佳按内容、目录和评分规则版本区分，正式榜单由服务器重新验分并保存回放。
- 精准竞技包含 13 种情境、3 档目标、78 条规则路线；自由实验包含固定基线、变量对照与确定性复算；硬件防线有五波战斗、战损、有限维修和战局回放；启动密室有六阶段启动链挑战。
- 真人竞技由独立 WebSocket 服务进行房间、六轮换边、答案隐藏、观众投票、断线宽限和最终结算；对局命令与回放入库并可由服务器复算。
- 本机 IndexedDB 数据库 v3、游戏档 schema v19；损坏档先隔离原始副本并尝试恢复，Fastify API/PostgreSQL 18 支持账号、邮箱令牌 API、CAS 云档、离线同步检查点、账号上下文隔离、排行榜和版本化内容发布。
- `/admin/content` 与 `/admin/operations` 支持内容发布、审核/灰度/回滚和赛季/运营管理。
- Docker Compose 开发栈冷启动验收 `pnpm verify:dev-compose` 通过：首页/API/realtime/数据库健康、16 条迁移完成；生产加密备份恢复、错误密钥与坏归档拒绝也有隔离容器演练。

玩法规则和在线 API 有自动验证，但这仍是开发中的产品，不代表公开发行。具体完成证据、待验收项和当前阶段见 [需求追踪矩阵](docs/需求追踪矩阵.md) 与 [完整产品开发计划](docs/开发计划.md)。

## 首次公开发布前仍需完成

- 完成账号云档的浏览器实机流程：断网/重开后续传、跨设备双副本选择、并发 CAS 连续冲突；用真实邮件服务验证注册与密码找回链路。
- 完成桌面、平板、窄屏和低端设备全模式走查，检查触控、滚动、辅助技术、帧率/内存和 R3F 首屏资源；修复或拆分当前约 918 KB 的 R3F 构建块。
- 让新玩家参与短局可玩性与学习效果测试，并做 7 日陌生任务迁移复测；据此调节关卡难度、失败代价、奖励和追分目标。
- 补充可复用的正式 3D 网格/音效资产及来源 QA，并继续校准冒险失败/抢时分支、竞技分数分布和多人重连/服务重启边界。
- 真正部署公网前配置域名/TLS、邮件凭证、告警接收端、生产密钥轮换和外部安全审查；建立异机加密备份保管、迁移回退方案及实测 RPO/RTO。

玩家可以从冒险地图直接开始。陌生用途终局整机挑战由全部 13 个区域突破和基础装机任务解锁；课程完成度不作为主游戏进度门槛。病例维修与硬件学院是辅助玩法，服务于挑战和复盘。

所有硬件读数都是教学模拟。游戏不访问真实电脑部件、文件、操作系统或网络。产品范围不包含配件价格、货币、交易、预算或商业经营玩法。

## 文档

- [项目交接指南](docs/项目交接指南.md) · 启动、代码导航与验收

- [游戏定位与玩法方向](docs/游戏定位与玩法方向.md)
- [完整产品开发计划](docs/开发计划.md)
- [技术方案](docs/技术方案.md)
