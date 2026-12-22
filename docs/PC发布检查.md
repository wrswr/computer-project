# PC 发布检查

## 当前状态（2026-12-22）

当前源码已在 2026-12-20 完整门禁之后变更，其中 `68eb92e` 修复了装拆动作中切换部件造成的提示错位，后续还更新了模型与图鉴。当前测试、构建、浏览器验收和 Docker 操作暂停，尚未为该源码建立新指纹或执行新门禁。下方 2026-12-20 报告是历史证据，不能作为当前源码放行结论。六项人工/真实环境签核仍 pending，生产未发布。完整分阶段状态见[当前交付状态](当前交付状态.md)。

## 2026-12-20 历史门禁记录

### 最新完整工作区门禁

当前最新权威报告为[4ac8ce93 当前工作区报告](evidence/pc-release/2026-12-20T09-56-02-969Z/report.json)：`sourceUnchanged=true`，52/52 自动检查 exit 0，`automatedPassed=true`。`releaseReady=false` 仅表示六项人工/真实环境签核仍 pending；未部署生产、未代签。逐项说明见[本次摘要](evidence/pc-release/2026-12-20T09-56-02-969Z/README.md)。

[历史基准报告](evidence/pc-release/2026-12-20T08-21-10-296Z/report.json)指纹为 `43d1c94849ae1c5c2634c72f27a6ec709c4d3eeacc243b2aa1bb2d52112a3b42`，曾有 52/52 自动通过；它现由上方 `4ac8ce93…` 当前工作区报告取代。范围同样含内容归档、冒险、装机/工坊、诊所、擂台、多人/云档、Compose、备份和告警。

账号恢复 schema 断言回归 31 项通过（见[证据](evidence/2026-12-20/account-recovery-schema-v26/README.md)）。当前指纹 `4ac8ce93…` 的 52 项完整工作区门禁现已通过，报告见上方最新状态；复算记录见[指纹文件](evidence/2026-12-20/account-recovery-schema-v26/source-fingerprint.txt)。

### 整机→擂台诊断修复

`e2e-builder-arena-entry-browser.mjs` 仅将同源、`canceled=true`、`ERR_ABORTED` 且路径精确为 `/api/content/latest` 或版本化 campaign world 文档的请求视作预期取消。修复后工作区常规流程、故障注入流程、冻结候选 `5e6f9d…` 的新临时 profile 流程和 `43d1` 全门禁均通过。候选入口 SHA-256 `0c46500d5ff3de1fbf7590c6304873af09f8dfab15af1673cb25407027856089`，详情见[冻结候选说明](evidence/pc-release/archive-release-5e6f9d-2026-12-20/README.md)与[候选复测报告](evidence/2026-12-20/builder-arena-entry-followup.md)。这属于主力自动化证据，不是独立 QA 签核。

主力已通过自动 E2E 和 Ego 手工 UI 完成候选整机→擂台往返、锁定预测与刷新恢复，见[手工证据](evidence/2026-12-20/ego-candidate-builder-arena/README.md)；独立 QA 尚未对该流程签核。六项人工工作按[人工验收工作表](PC首版人工验收工作表.md)办理：线上/多人独立回归、低端实体 PC、真人试玩与迁移、辅助技术、生产域名/邮件/告警/恢复、发布及回滚责任人。自动化和主力自测不能替代这些签核。

本机开发 Compose API 发布 `campaign-1.5.97`，117/117 文档 API 回读通过；试玩入口 `http://127.0.0.1:5174/`，API `http://127.0.0.1:3000`。见[开发 API 发布记录](evidence/2026-12-20/campaign-1.5.97-local-dev-release.md)。Windows 原生选择器已手工选目录并核对 117 战区/哈希通过；自动化原生窗口控制仍待稳定，见[原生选择器实测](evidence/2026-12-20/content-studio-native-picker/README.md)。

此前指纹 `5e6f9d…` 的 52/52 门禁保留为[历史报告](evidence/pc-release/2026-12-20T04-41-32-894Z/report.json)，不替代上面的最新工作区报告。
## 外部签核

六项现场操作与证据记录见[PC 首版人工验收工作表](PC首版人工验收工作表.md)。

PC 端到端与在线回归、真实低端 PC、真人延迟迁移、辅助技术、生产域名与邮件/告警/恢复，以及发布与回滚负责人需要实际证据。模板位于 `docs/pc-release-signoff.example.json`，复制为 `docs/pc-release-signoff.json` 后，由负责验收的人填写报告中的源码指纹、批准人、带时区的批准时间、`docs/evidence/` 下的脱敏证据文件路径和 `evidenceSha256`。未完成的项目保持未批准。

批准人核对证据后，可用 `Get-FileHash -Algorithm SHA256 -LiteralPath <证据文件>` 获取哈希。门禁检查证据文件非空、实际路径位于证据目录内、哈希与批准记录一致、批准时间不在未来，以及源码指纹匹配。证据变更后须重新审阅并签核。

运行 `pnpm verify:pc-release -- --require-signoff` 会在自动检查通过但签核不齐时返回退出码 2。签核文件变化不改变源码指纹。源码变化后应重新核对受影响证据并签核。脚本校验证据完整性，证据真实性与审批权限仍需由发布负责人确认。

此命令不会部署、修改生产数据库或代替人工发布审批。生产部署、隔离恢复和回滚步骤见[生产部署与灾备](生产部署与灾备.md)。

## 最近一次自动门禁

2026-12-15 对 `campaign-1.5.96` 的 23 项本地检查全部通过，运行前后源码指纹一致。最新报告见[PC 发布门禁](evidence/pc-release/2026-12-15T11-04-47-704Z/report.json)。严格模式返回 2，六项人工或真实环境签核仍待完成。此检查没有部署生产。

玩法、模拟命令和回放预算的离线验证使用内存构建加载 TypeScript，避免 Windows 上 Vite 开发服务器的 SSR 传输偶发超时。回放 P95 阈值保持不变。

## 2026-12-15 当前源码复验

[最新门禁报告](evidence/pc-release/2026-12-15T12-18-16-405Z/report.json)的 23 项自动检查全部通过，运行前后源码指纹一致。严格模式返回 2，六项人工或真实环境签核仍待完成。未执行生产部署。

本轮另通过[启动密室三航线](evidence/2026-12-15/boot-escape-pc-2026-12-15T12-01-29-040Z/README.md)、[战役启动隔离](evidence/2026-12-15/boot-campaign-isolation/README.md)、[排位隔离](evidence/2026-12-15/ranked-campaign-isolation/README.md)及[模拟命令矩阵](evidence/2026-12-15/simulation-command-matrix/README.md)。

## 2026-12-15 最新源码门禁

[最新报告](evidence/pc-release/2026-12-15T13-22-56-946Z/report.json)的 23 项自动检查全部通过，源码指纹一致。严格模式返回 2，六项外部签核仍待完成。未部署生产。

本轮另验证[自由实验室自然键盘流程](evidence/2026-12-15/free-lab-keyboard/README.md)和[云档跨版本保护](evidence/2026-12-15/cloud-version-isolated/README.md)。

另以当前源码通过[多人浏览器隔离回归](evidence/2026-12-15/multiplayer-e2e/browser-current-source.md)，覆盖 16 项流程。此项不代替发布负责人签核。

多人回归脚本更新后的 [最新门禁](evidence/pc-release/2026-12-15T13-28-05-649Z/report.json) 23/23 通过，源码指纹一致。严格模式仍返回 2。

## 全量历史云档修复后

[最新门禁](evidence/pc-release/2026-12-15T13-49-09-971Z/report.json) 24/24 自动检查通过，源码指纹一致。新增满额混合历史容量检查，六项外部签核仍待完成。

## 2026-12-16 当前源码门禁

[当前报告](evidence/pc-release/2026-12-16T06-27-08-888Z/report.json)的 24 项自动检查全部通过，源码指纹前后一致。严格模式返回 2，因为六项人工或真实环境签核仍待完成。本轮未部署生产。

内容工作台草稿迁移、独立 A/B 运行时及发布验收见[本轮证据目录](evidence/2026-12-16/studio-portable/README.md)。Build、Lint、草稿验证和运行时测试均退出成功。构建包大小及 lint 提示收录在证据目录的说明中。

## 2026-12-16 当前源码严格门禁

在门诊 E2E 选案行为修正后，重新执行 `node --max-old-space-size=2048 scripts/verify-pc-release.mjs --content=campaign-1.5.96 --require-signoff`。24/24 自动检查通过，运行前后源码指纹一致（`1d6f06a0ab2aeb68b5ec321271aa4c979e224a5ef849182affa532707a964aac`）。完整报告：[2026-12-16 09:36 UTC](evidence/pc-release/2026-12-16T09-36-27-918Z/report.json)。

严格模式仍因六项真实环境或责任人签核待完成而返回 2：PC 全端到端/在线回归、实体低端 PC、真人试玩与延迟迁移、辅助技术、生产域名/邮件/告警/恢复、发布与回滚负责人。没有部署生产。此前一次门禁受 Oxlint 原生内存分配失败影响；独立 Lint 随后退出码 0，完整重跑恢复为 24/24。

## 2026-12-16 当前源码严格门禁复验

执行 `node --max-old-space-size=2048 scripts/verify-pc-release.mjs --content=campaign-1.5.96 --require-signoff`：24/24 自动检查全部退出码 0，源码前后指纹一致（`8ae6077aa8f3f4b8563db9693c676a95a4aeb456350b981f79be29155a03e21a`）。[完整报告与单项日志](evidence/pc-release/2026-12-16T15-46-14-159Z/report.json)。

严格发布仍未就绪；六项待签核为 PC 全端到端/在线回归负责人、实体低端 PC、真人试玩与延迟迁移、辅助技术、正式域名/邮件/告警/恢复、发布与回滚负责人。该命令未部署生产。先前 IndexedDB 检查因 Edge 兼容层重启导致检测到旧进程正常退出；已给隔离 Edge 加 `--edge-skip-compat-layer-relaunch`，单项复验和本次全门禁均通过。
