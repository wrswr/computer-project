// Adventure playback advances ten simulation ticks per 100 ms of visible time.
// This clock controls presentation only; replay verification remains deterministic.
export const REPLAY_TICK_MS = 10;

export type ReplayClock = {
  elapsedMs: number;
  lastTime: number | null;
};

export function sampleReplayClock(clock: ReplayClock, now: number, visible: boolean, startTick: number, endTick: number, speed = 1) {
  const duration = Math.max(0, endTick - startTick) * REPLAY_TICK_MS;
  const delta = visible && clock.lastTime !== null ? Math.max(0, now - clock.lastTime) : 0;
  const elapsedMs = Math.min(duration, clock.elapsedMs + delta * speed);
  const tick = Math.min(endTick, startTick + Math.floor(elapsedMs / REPLAY_TICK_MS));
  return { clock: { elapsedMs, lastTime: visible ? now : null }, tick, complete: tick >= endTick };
}
