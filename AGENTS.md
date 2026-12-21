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
