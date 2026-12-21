# 第二主力 PC 交付记录：启动密室、硬件防线与硬件图鉴

日期：2026-12-14  
状态：MODE-06、MODE-07 和 MODE-09 的指定 PC 专项已通过；**不代表 PC WORLD 全产品已完成**。

## 工作范围

本轮接手启动密室与硬件防线 PC 场景及交互验收。启动密室本轮没有改规则或玩法代码；复验最新工作区后发现并修复了硬件防线终局/复盘 HUD 的血条不同步。未改共享 `GameStages.tsx`、`App.css`、模拟规则、计分、版本发布或全局路线图/需求矩阵。

## 启动密室

命令：`pnpm e2e:boot-escape-routes-pc`  
结果：浏览器脚本输出 `status: passed`，检查结束时没有异常或清理失败。调用包装器没有保留数值 `exit_code` 字段；脚本结构只在断言/浏览器错误/临时 profile 清理错误时非零退出，本轮均无错误，故终态为 0。临时 `pcw-boot-routes-*` profile 已清理；保留目录不是临时 profile。

本轮隔离桌面走查复核了三条发布航线各六步、3D 信标直点、鼠标与 Tab/Enter 切换、诊断反馈和答案解释门控、三次误判熔断、复位后刷新续玩、路线分数/纪录及六步回放。数据为黑潮停电 79/100（故意三次误判后完成）、重打 100/100；静默协议 93/100；回滚救援 100/100。

1440×900 桌面无横向溢出；1366×768 笔记本首屏中 2.5D 机站、六步节点轨、稳定度、证据及三个 50px 高答案均无需滚动即可看到。浏览器运行错误 0。

截图来自本轮隔离运行目录：[密室截图目录](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/)。主要截图：[1440×900 航线板](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/route-board.png)、[1440×900 首步](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/startup-step.png)、[1366×768 笔记本首屏](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/startup-step-notebook-1366x768.png)、[熔断检查点](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/checkpoint-failed.png)、[航线回放](evidence/2026-12-13/boot-escape-pc-2026-12-14T12-02-32-111Z/replay-expanded.png)。本记录链接到实际由本轮命令生成的独立图片目录，不依赖该目录内后续出现的外部 README。

## 硬件防线

### 发现的问题

为保留数值退出码而重跑时，修复前桌面 E2E 以 **exit code 1** 失败：结算标签和无障碍文本都显示 `9%`，但血条 DOM 在等待 20 秒后仍为 `80.34%`（128.547px / 160px）。浏览器无错误。失败断言要求血条实际宽度与展示数值收敛，说明结算与第五波复盘仍在使用战斗中的 CSS 宽度过渡。

### 修复和复验

- 在 `TowerDefense.tsx` 中，战局结束或选择复盘波次时加入 `tower-core-health-settled` 状态。
- 在模块专属 `TowerDefense.css` 中，结算/复盘状态关闭核心条宽度过渡；战斗中保留受击缓动。
- 未放宽 E2E 断言；没有修改积分、胜负判定、命令、回放指纹或存档格式。
- 修复后的命令：`pnpm e2e:defense-resume-browser -- --desktop`。**exit code 0**；JSON `status: passed`，浏览器错误 0。
- 覆盖 1440×900 的场景和服务端赛季榜、确定性部署检查点、刷新恢复、首局失守与整局回放、最终波 3D 首领/资产响应、第一波/第五波复盘显隐、波间四次维护菜单和焦点，以及复仇局 70 分 / 9% 核心完整度。最终血条值与标签同步通过。

截图：[本轮防线桌面验收说明](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/README.md)、[战场](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-scene.png)、[失守结算](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-loss-1440.png)、[第五波首领](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-boss-1440.png)、[第一波复盘](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-review-wave-1-1440.png)、[维护菜单](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-maintenance-menu-1440.png)、[70分/9% 复仇结算](evidence/2026-12-14/hardware-defense-2026-12-14T12-33-53-861Z/hardware-defense-rematch-1440.png)。

## 构建与静态检查

| 命令 | 结果 |
| --- | --- |
| `pnpm e2e:boot-escape-routes-pc` | `status: passed`；最终进程正常结束。数值 exit_code 未被本轮轮询包装器保留，按脚本无异常结束路径为 0；不像硬件防线最终复验那样有单独 `E2E_EXIT_CODE` 行。 |
| 修复前 `pnpm e2e:defense-resume-browser -- --desktop` | `E2E_EXIT_CODE=1`，捕获结算血条不同步。 |
| 修复后 `pnpm e2e:defense-resume-browser -- --desktop` | `E2E_EXIT_CODE=0`，通过。 |
| `pnpm build` | exit code 0。保留已有 Three.js 742.86 KB raw / 187.51 KB gzip 大 chunk 提示。 |
| `pnpm lint` | exit code 0。 |

## 仍未验的 PC 项

- 新手/陌生玩家是否能迁移启动因果和防线策略、是否愿意复玩；需要实际玩家观察，自动化无法替代。
- 低端 PC 的实际帧率、显存与长时间温度；这轮使用桌面开发机与软件渲染浏览器，未覆盖目标低配机。
- 屏幕阅读器、Windows 缩放和不同桌面分辨率的人工辅助技术复核。
- 真实公网赛季榜、生产 TLS、远端服务/故障场景不属于本地桌面 E2E；跟随全局 P0–P10 部署门禁继续验收。
- 手机/触屏已按 PC 首发决策后置；本轮不把旧移动回归算成 PC 完成证据。

临时文件说明：最终通过的 20:33 防线 E2E 已自动删除本次浏览器 profile；两份失败/被停止会话 profile `pcw-defense-resume-neLsW5` 和 `pcw-defense-resume-2J7blh` 没有活动进程，但仍留在系统 Temp。清理尝试被执行策略拒绝，因此未绕过策略；12/05 的旧 profile `pcw-defense-resume-MeICe2` 保留。

本记录此前的启动密室与硬件防线章节只确认所列 PC 自动化范围；全产品目标仍保持进行中。

## MODE-09：可选学习与硬件情报图鉴

日期：2026-12-15（Asia/Shanghai）  
状态：PC 桌面与笔记本视口专项通过；真人理解、迁移学习与留存仍待验证。

### 交付

- `LearningPath.tsx` 保留原有 9 章课程与测验，新增独立的图鉴入口和返回焦点恢复。图鉴是课程中的可选工具，游戏仍可直接从冒险入口开始。
- 新增 `HardwareAtlas.tsx`、`HardwareAtlas.css` 和 `HardwareAtlasData.ts`。16 个节点覆盖 CPU、GPU、RAM、SSD、主板/总线、电源/线束、散热、机箱、BIOS/UEFI、操作系统、驱动、网络、显示链路、笔记本电池/适配器和 USB 外设。
- 情报可按部件、别名、症状与术语查询；硬件节点可以在原创 2.5D 结构图上点选。每条档案显示可能现象、多个可能原因和验证步骤，不锁定当前病例的答案。支持无结果、清空、搜索中的 `Escape`、空搜索退出、课程返回和 Tab/Enter 键盘选择。
- “进入实战”使用既有战役病例解锁与 `onStartCase` 入口。CPU 情报能够进入已开放的 `PC-014`；未改 `App.tsx`、课程/战役解锁规则、存档或计分契约。
- 移除索引行悬停横移，避免笔记本视口出现多余横向滚动条；实战按钮统一为至少 44px 高。

### 验收证据

命令：`$env:PCWORLD_BROWSER_TEST_WEB='http://127.0.0.1:5184'; node scripts/e2e-learning-path-pc-browser.mjs`  
结果：**exit code 0**，浏览器运行时/控制台异常 0，临时浏览器 profile 自动清理。

- 新存档直接进入冒险，课程不成为游戏门槛；课程页仍显示原有 9 章。
- 新存档浏览和退出图鉴前后，课程完成、病例完成、章节、次数、最佳成绩与当前病例字段完全一致；随后仅从图鉴打开 `PC-014`，没有产生通关、课程完成或分数。
- 症状“无信号”可筛选到显示器链路；验证无结果、鼠标清空、搜索 `Escape` 清空、键盘 Tab/Enter 选择电池情报、鼠标直点 USB 场景节点，以及空搜索 `Escape` 返回并恢复焦点。
- 1440×900 桌面与 1366×768 笔记本均无页面或索引横向溢出，文档高度与视口相同；16 个节点全部在结构图范围内，节点约 70–76×46–49px，实战按钮 118×44px。笔记本情报面板底部在 y=728，任务入口底部在 y=710，均在 768px 首屏内。
- 截图和完整布局/检查 JSON：[MODE-09 图鉴证据](evidence/2026-12-15/learning-path-pc-2026-12-15T00-12-22/README.md)、[1440×900](evidence/2026-12-15/learning-path-pc-2026-12-15T00-12-22/hardware-atlas-desktop-1440x900.png)、[1366×768](evidence/2026-12-15/learning-path-pc-2026-12-15T00-12-22/hardware-atlas-laptop-1366x768.png)、[result.json](evidence/2026-12-15/learning-path-pc-2026-12-15T00-12-22/result.json)。

### 静态检查与集成点

- `node --check scripts/e2e-learning-path-pc-browser.mjs` 通过。
- `pnpm exec tsc --noEmit --project tsconfig.app.json` 通过。
- `pnpm exec oxlint src/components/LearningPath.tsx src/components/HardwareAtlas.tsx src/components/HardwareAtlasData.ts` 通过。
- `pnpm exec vite build --outDir C:\Users\Admin123\AppData\Local\Temp\pcworld-learning-atlas-build-20261215 --emptyOutDir` 通过，未写入共享 `dist`；保留项目既有的 Three.js 742.86 KB raw / 187.51 KB gzip chunk 提示。
- 没有增加依赖或修改共享 `App.tsx`、全局 CSS、内容包、发布目录、服务端和共享脚本。
- 主力集成点：复核本交付后，在 `docs/需求追踪矩阵.md` 的 MODE-09 行引用上述证据并登记 PC 桌面验收结果；无需额外修改 App 路由，因为既有“更多玩法 → 硬件图鉴”路由和 `LearningPath` 已能承载图鉴入口。

### 未覆盖范围

- 未让真实新手判断情报是否帮助其独立诊断、是否愿意继续玩；情报准确性也仍需专业内容审校。
- 笔记本为 PC 1366×768 浏览器视口验收，不等于低配显卡、Windows 缩放或真实面板专项测试。移动触控按 PC 首版优先级后置。

MODE-06/07/09 本交付记录只覆盖其列明的专项行为；PC WORLD 完整产品和 P0–P10 目标继续进行中。

## 实机装配舱：原创 ATX 真机模型

日期：2026-12-15（Asia/Shanghai）  
状态：模型已集成进 `BuilderAssemblyPreview` 的标准 ATX 主舞台，并保留独立拆装工坊。本文所列交付是模型资产交接记录，集成和验收更新见文末。PC WORLD 全产品仍在开发中。

### 交付内容

- 新增 `src/scene/realPc/RealPcModel.tsx`，导出具名 R3F 组件 `RealPcModel`，接收 `{ progress, selected, onPick }`。模型内不创建相机、灯光或环境；主场景仍由集成方决定。
- 新增原创无品牌中塔 GLB：`public/models/real-pc/pc-world-atx-tower.glb`。含机架、玻璃侧板、背板、主板、LGA CPU、四槽内存区、M.2、塔式散热器、卧式双风扇显卡、电源和背面线束。GPU 风扇朝下；显卡供电归线束组；拔下 CPU/GPU 会显示空插槽/压框，独立 CPU 焊盘面朝外。
- 新增 `src/scene/realPc/generate-model.mjs`、规格文件和独立预览页 `preview.html` / `preview.tsx` / `preview.css`，用于在不改 Builder 共享文件和 `dist` 的情况下检查开合、连续拆装、背线与各部件。
- 文件约 4.16 MB，50,004 三角面、106,148 顶点、35 个图元、6 种材质、11 个命名组。`node src/scene/realPc/qa-model.mjs` 检查了组名、几何索引、包围盒和 GLB 预算；报告有效，无错误。该面数面向 PC 首发，移动端之后需要 LOD。
- 参考多视角厂商规格后重新制作原创结构，不复制商标或整面照片纹理：[Fractal Design Meshify 2 Compact](https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black/)、[ASUS TUF Gaming B650-PLUS 规格](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/techspec/)、[MSI RTX 4060 Ventus 2X 规格](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)、[Noctua NH-U12S chromax.black 规格](https://www.noctua.at/en/products/nh-u12s-chromax-black/specifications)。模型比例与安装朝向按这些公开规格近似，不宣称 CAD 级制造公差。

### 交接接口

- 坐标系：原点位于机箱中心，Y 向上；玻璃开口朝 +Z，机箱正面 +X、后面 -X、线缆管理侧 -Z。名义机箱约 2.68×3×1.55 场景单位，导出包围盒约 2.845×3.035×1.618。
- 固定组 `case`；活动组为 `sidePanel`、`backPanel`、`motherboard`、`cpu`、`memory`、`storage`、`cooler`、`psu`、`gpu`、`powerCabling`。缺少 progress 时默认安装；0 表示拆离、1 表示就位，中间值走连续 Bézier 安装路径。
- 原交接要求将 Builder 场景接入、部件操作状态和规则留给主力侧。现有标准 ATX 挑战已在共享 R3F `<Canvas>` 内显示模型；独立拆装工坊继续承担逐件/自动装拆、接管、反向操作和存档隔离。主舞台用硬件选择映射已安装状态并保持模拟、计分、存档契约不变，不把视觉插值写入确定性玩法状态。
- 宿主灯光建议采用柔和工作室环境反射与适度曝光。GLB 使用 PBR 材质，过强高光会让深色钣金变成亮灰；截图中的隔离预览采用临时 QA 光照，不是最终产品灯光设定。

### 证据与范围

六种模型状态和结构报告：[证据说明](evidence/2026-12-15/real-pc-model/README.md)、[合盖整机](evidence/2026-12-15/real-pc-model/real-pc-assembled.png)、[打开侧板](evidence/2026-12-15/real-pc-model/real-pc-open.png)、[显卡中途拆卸](evidence/2026-12-15/real-pc-model/real-pc-gpu.png)、[空 PCIe 槽](evidence/2026-12-15/real-pc-model/real-pc-slot-empty.png)、[CPU 插座与压框](evidence/2026-12-15/real-pc-model/real-pc-cpu.png)、[背面理线](evidence/2026-12-15/real-pc-model/real-pc-cables.png)、[结构预算 JSON](evidence/2026-12-15/real-pc-model/model-structure.json)。

已检查模型生成脚本语法、生成结果、GLB 结构预算、组件与独立预览的 TypeScript、组件 lint；隔离预览页面可交互并成功保存六张 1600×900 WebGL 截图。本资产为原创程序几何，不是扫描件或厂商 CAD；模型外观是通用 ATX，真实 SKU 形状差异没有逐件映射。

### Builder 主舞台集成与验收（主力）

- 标准 ATX 装机挑战默认使用通用真机模型；玩家可打开/合上玻璃侧板、直接点选显卡，使用选件器修正配置，并切换示意视图。问题部件以轮廓标记，状态通过真实选件、目录和既有模拟规则给出。迷你机、笔记本、SFX/Mini-ITX 及模型不涵盖的扩展件保留示意视图。
- `pnpm e2e:builder-viewport-browser -- --real-preview` 在隔离 Edge 中通过 1440×900 和 1366×768。两种视口均验证侧板开合、显卡直接命中、选件替换、示意/真机切换、还原配置、浏览器错误为零和战役电脑存档不变。截图和报告见[标准 ATX 主舞台证据](evidence/2026-12-15/builder-real-atx-preview/README.md)。
- `pnpm lint`、`pnpm build`、`pnpm verify:gameplay` 通过；PC 发布自动检查 22 项通过且源码前后指纹一致。独立工坊自动/手动装拆、暂停接管、逆向、3D 直点、刷新与存档隔离见[工坊专项证据](evidence/2026-12-15/real-pc-workshop-2026-12-15T02-09-58.115Z/README.md)。
- 尚未验证真实 GPU 长时间性能、低端硬件帧率及 CAD 级型号尺寸；其他主舞台部件逐项直点也需要后续专项覆盖。PC 首版以桌面和笔记本鼠键为主，移动版后续复用。

### 2026-12-16 主力集成复验

- 按此前空背景笔记本截图的纠偏要求，从刷新后的 1366×768 视口重新打开工坊；等待 GLB 网格完成真实 WebGL 绘制后，直接点击侧板验证 3D 命中，再保存截图。新图显示完整机箱下半部、显卡、电源与落地脚垫；无页面横向溢出。
- 全套隔离 E2E 覆盖自动/逐件双向装拆、错序拦截、断电接线约束、暂停接管反向、刷新存档隔离、原挑战分数不变、镜头操作和笔记本焦点回归，exit code 0；`pnpm build` 通过。见[2026-12-16 当前源码证据](evidence/2026-12-15/real-pc-workshop-2026-12-16T09-43-55.014Z/README.md)。测试发现并修正接近 100% 时过早显示“整机装好”的短暂状态。
- 当前工坊专项已验证；MODE-03 其余内容、低端真机长期性能和玩家迁移仍在完整 P0–P10 范围内。

### 2026-12-18 工坊视角与背线复验

- 修复浏览器探针中背线侧板选择器的嵌套引号。隔离 Edge 专项通过前、后、背线视角，背板直点、断电开合复装、自动和逐件拆装、错序、暂停接管反向、刷新后档案隔离及原挑战分数不变。
- 1440×900 与刷新后的 1366×768 均等待网格实际绘制并验证点选。此次使用运行时模型，第二主力后续近景资产变更需另行复验。[截图与专项记录](evidence/2026-12-15/real-pc-workshop-2026-12-18T03-02-00.600Z/README.md)。

### 2026-12-18 模型 v2 集成

- 第二主力交付背线、插头锁扣、走线孔、内存槽、PCIe、显卡散热和曲面风扇细节。当前 GLB 4,780,820 字节，58,584 三角面，11 个命名组，结构 QA 通过。[集成结构报告](evidence/atx-detail-v2/integrated-model-structure.json)。
- 独立场景的性能数据仅代表其测试环境。完整游戏工坊及主舞台仍须分别验证绘制、点选和存档隔离。
- 主力已完成最终模型的工坊与主舞台桌面、笔记本复验，包含拆装、背线侧板直点、旋转缩放、选件恢复与存档隔离。[工坊证据](evidence/2026-12-15/real-pc-workshop-2026-12-18T06-38-06.847Z/README.md) · [主舞台报告](evidence/2026-12-15/builder-real-atx-preview/report.json)。
- 最终源码 [34 项自动门禁](evidence/pc-release/2026-12-18T06-30-54-233Z/report.json)通过，指纹一致；真实设备与人工签核仍待完成。
