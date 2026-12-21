export type AdventureBusNode =
  | 'cpu'
  | 'gpu'
  | 'memory'
  | 'storage'
  | 'cooling'
  | 'psu'
  | 'motherboard'
  | 'case'
  | 'network'
  | 'firmware'
  | 'operatingSystem'
  | 'driver'
  | 'display';

export type AdventureBusLink = {
  from: AdventureBusNode;
  to: AdventureBusNode;
  color: string;
};

/** Simplified game-world signal, power, boot, and thermal paths. */
export const hardwareBusLinks = [
  { from: 'psu', to: 'motherboard', color: '#ffbd6d' },
  { from: 'psu', to: 'gpu', color: '#ffbd6d' },
  { from: 'motherboard', to: 'cpu', color: '#5bdff2' },
  { from: 'motherboard', to: 'memory', color: '#5bdff2' },
  { from: 'motherboard', to: 'storage', color: '#5bdff2' },
  { from: 'motherboard', to: 'firmware', color: '#5bdff2' },
  { from: 'cpu', to: 'gpu', color: '#5bdff2' },
  { from: 'cpu', to: 'memory', color: '#5bdff2' },
  { from: 'memory', to: 'storage', color: '#5bdff2' },
  { from: 'storage', to: 'operatingSystem', color: '#5bdff2' },
  { from: 'firmware', to: 'storage', color: '#b495ff' },
  { from: 'firmware', to: 'operatingSystem', color: '#b495ff' },
  { from: 'operatingSystem', to: 'driver', color: '#b495ff' },
  { from: 'driver', to: 'network', color: '#b495ff' },
  { from: 'driver', to: 'gpu', color: '#b495ff' },
  { from: 'gpu', to: 'display', color: '#5bdff2' },
  { from: 'case', to: 'cooling', color: '#74cbff' },
  { from: 'cooling', to: 'cpu', color: '#74cbff' },
] as const satisfies readonly AdventureBusLink[];

export function adventureBusEdgeKey(left: AdventureBusNode, right: AdventureBusNode): string {
  return [left, right].sort().join(':');
}

export function getAdventureRouteEdges(route: readonly AdventureBusNode[]): string[] {
  return route.slice(1).map((node, index) => adventureBusEdgeKey(route[index], node));
}

export function getAdventureBusPulsePhase(seconds: number, linkIndex: number, completed: boolean, reducedMotion: boolean): number {
  return reducedMotion ? 0.5 : (seconds * (completed ? 0.26 : 0.4) + linkIndex * 0.13) % 1;
}
