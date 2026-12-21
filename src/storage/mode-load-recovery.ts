export const APP_MODES = ['academy', 'clinic', 'builder', 'adventure', 'lab', 'arena', 'tower-defense', 'boot-escape', 'multiplayer'] as const;
export type AppMode = typeof APP_MODES[number];

const recoveryKey = 'pc-world.mode-load-recovery.v1';

export function rememberModeForReload(mode: AppMode) {
  try { window.sessionStorage.setItem(recoveryKey, mode); } catch { /* Reload still works without session storage. */ }
}

export function readModeForReload(): AppMode | null {
  try {
    const mode = window.sessionStorage.getItem(recoveryKey);
    return APP_MODES.find((candidate) => candidate === mode) ?? null;
  } catch { return null; }
}

export function clearModeForReload() {
  try { window.sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be unavailable. */ }
}
