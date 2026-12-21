import { useMemo } from 'react';
import { Pieces, type Piece } from './CoreHardwareLandmarks';

type World = 'case' | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';

export function PlatformLandmarkDetails({ world, highDetail }: { world: World; highDetail: boolean }) {
  const accents = useMemo<Piece[]>(() => {
    if (!highDetail) return [];
    switch (world) {
      case 'case': return Array.from({ length: 4 }, (_, i) => ({ position: [0.34, 0.22 + i * 0.08, -0.04], size: [0.045, 0.035, 0.32] }));
      case 'network': return [-0.27, -0.09, 0.09, 0.27].flatMap(x => Array.from({ length: 3 }, (_, i) => ({ position: [x - 0.035 + i * 0.035, 0.22, 0.29], size: [0.014, 0.045, 0.015] } as Piece)));
      case 'firmware': return [-0.12, 0, 0.12].map(x => ({ position: [x, 0.28, -0.02], size: [0.06, 0.015, 0.1] }));
      case 'operatingSystem': return [0.17, 0.31, 0.45].flatMap((y, i) => Array.from({ length: 3 }, (_, j) => ({ position: [-0.18 + j * 0.14, y + 0.043, 0.12 - i * 0.02], size: [0.07, 0.012, 0.035] } as Piece)));
      case 'driver': return [-0.24, 0.24].flatMap(x => [-0.1, 0, 0.1].map(z => ({ position: [x, 0.345, z - 0.02], size: [0.13, 0.014, 0.025] } as Piece)));
      case 'display': return [-0.2, 0, 0.2].map(x => ({ position: [x, 0.255, 0.054], size: [0.055, 0.018, 0.015] }));
    }
    return [];
  }, [world, highDetail]);
  return highDetail ? <Pieces pieces={accents} color={world === 'network' || world === 'firmware' ? '#d6ad69' : '#86b7b7'} metalness={0.5} /> : null;
}
