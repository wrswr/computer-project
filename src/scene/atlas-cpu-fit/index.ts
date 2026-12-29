import am5 from './am5-transform.json';
import lga1700Retention from './lga1700-retention-transform.json';
import type { BoardGroupId } from '../atlas-board-groups';

// Runtime fit records mirror docs/art/platform-cpu-fit and
// docs/art/lga1700-retention-study. The production image omits docs, so keep
// these fields in sync when either board or CPU asset is re-exported.
export type CpuFitStage = 'selected' | 'parked' | 'lever-open' | 'frame-open' | 'aligned' | 'lowered' | 'resetting';
const fits = [
  { ...am5, workflow: 'simple', socketGroup: 'cpu-socket-am5', cpuName: 'AMD Ryzen 5 7500F', fineBoardPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic-pbr.glb' },
  {
    ...lga1700Retention,
    workflow: 'guided-retention',
    boardId: 'reference-msi-pro-b660m-a-ddr4',
    boardPath: 'models/msi-pro-b660m-a-ddr4-preview/motherboard-retention.glb',
    referenceBoardPath: 'models/msi-pro-b660m-a-ddr4-preview/motherboard-semantic.glb',
    socketGroup: 'cpu-socket-lga1700',
    cpuId: 'cpu-i5-12400',
    cpuName: 'Intel Core i5-12400',
    mode: 'hover-only',
  },
] as const;
export type AtlasCpuFit = typeof fits[number];

export function atlasCpuFitFor(boardId: string, boardPath: string | undefined, group: BoardGroupId | null) {
  return fits.find(fit => fit.space === 'raw-board-gltf-local' && fit.boardId === boardId && fit.socketGroup === group &&
    (fit.boardPath === boardPath || ('referenceBoardPath' in fit && fit.referenceBoardPath === boardPath) ||
      ('fineBoardPath' in fit && Boolean(fit.fineBoardPath && fit.fineBoardPath === boardPath))));
}
