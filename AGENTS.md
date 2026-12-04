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
