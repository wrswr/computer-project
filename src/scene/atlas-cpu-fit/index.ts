import am5 from './am5-transform.json';
import lga1700 from './lga1700-transform.json';
import type { BoardGroupId } from '../atlas-board-groups';

// Runtime copies of the pose fields in docs/art/platform-cpu-fit. The production
// image omits docs. Keep these copies in sync when either asset is re-exported.
export type CpuFitStage = 'selected' | 'aligned' | 'lowered';
const fits = [
  { ...am5, socketGroup: 'cpu-socket-am5', cpuName: 'AMD Ryzen 5 7500F', fineBoardPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic-pbr.glb' },
  { ...lga1700, socketGroup: 'cpu-socket-lga1700', cpuName: 'Intel Core i5-12400', fineBoardPath: undefined },
] as const;
export type AtlasCpuFit = typeof fits[number];

export function atlasCpuFitFor(boardId: string, boardPath: string | undefined, group: BoardGroupId | null) {
  return fits.find(fit => fit.space === 'raw-board-gltf-local' && fit.boardId === boardId && fit.socketGroup === group &&
    (fit.boardPath === boardPath || Boolean(fit.fineBoardPath && fit.fineBoardPath === boardPath)));
}
