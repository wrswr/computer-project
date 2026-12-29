# PC WORLD implementation notes

- Target: a game-first 2.5D PC hardware adventure and strategy game, with the first vertical slice focused on an explorable world and playable mission loop.
- Keep the UI and rendering in React/TypeScript. Keep simulation rules deterministic and independent of React, DOM, and Three.js.
- Use the project Docker Compose entry point from the repository root. Do not make local Blender a prerequisite. No Blender MCP is available in the current environment; build the first stylized low-poly scenes with procedural React Three Fiber geometry and accept GLB assets through a documented pipeline later.
- Treat in-game hardware values as educational approximations. Never label them as real benchmark measurements.
- The game must not access or modify the player's operating system, files, or physical devices.
- Keep content IDs and commands stable. Validate commands before changing the simulated computer state.
- Preserve Chinese UX copy. Make the world map, mission HUD, arena, defense field, and escape-room scenes colorful and inviting; reserve the diagnostic-console look for the clinic and free-lab modes.
- Lead with exploration, objectives, tactical choices, score feedback, and unlock progression. Hardware explanations support the play loop and remain available in optional field-guide/replay surfaces.
- Do not add backend requirements to the single-player slice. The optional backend Compose profile is for later API and PostgreSQL work.

## Docker 资源管理

- Docker Desktop 默认保持关闭。只有当前任务确实需要容器构建、运行或容器验证时才启动。
- PC WORLD 的其他会话先向 CTO 主会话申请 Docker 使用协调，说明用途、所需 Compose profile/服务和预计时长。获准后仅启动必要服务。
- 启动前查看当前容器和已有使用任务。不要中断其他会话仍在使用的已获准任务。多个任务共用 Docker 时由 CTO 统一协调。
- 当前任务结束后立即停止该任务启动的 Compose 服务。确认没有其他已获准使用者后退出 Docker Desktop，并确认相关进程已退出。
- 如果 Docker Desktop 无响应，先确认容器已停止且没有获准任务，再结束残留进程。
- 游戏测试与 QA 维持暂停状态，直到用户明确恢复。

## 真机建模依据

- 用户要求电脑外观及内部零件都以对应型号和修订版的厂商官方产品图为主。包括主板、显卡、内存、磁盘、机箱、电源、风扇、接口、插槽、线束、板上电子元件、丝印与固定件。先记录官方图集和实际使用视角，再建模。官方手册、规格、机械图用于补充。不要自由设计真实型号的部件。
- 图片没有展示的背面、遮挡面、内部结构、接口定义和线路不凭空补全，不用近似型号或镜像正面代替。缺证据就保留空白或标为待补。照片估计的尺寸、密度与材质应明确为近似，不能作针脚、兼容性、维修接线或评分依据。
- 独立参考视图要写清型号和来源。旧通用样机限于结构示意，不得当成所选零件的真实外观。记录参考图链接，不把厂商原图直接打包为游戏贴图。
