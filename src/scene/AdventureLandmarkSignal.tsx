export type FeedbackLandmark = 'cooling' | 'psu' | 'case';
export type AdventureLandmarkCue = { world: FeedbackLandmark; phase: 'scan' | 'passed' | 'failed' };

export function isFeedbackLandmark(world: string): world is FeedbackLandmark {
  return world === 'cooling' || world === 'psu' || world === 'case';
}

type Point = readonly [x: number, z: number];
const traces: Record<FeedbackLandmark, readonly (readonly Point[])[]> = {
  cooling: [
    [[-0.22, 0.32], [-0.18, 0.40], [-0.22, 0.48]],
    [[0, 0.32], [0.04, 0.40], [0, 0.48]],
    [[0.22, 0.32], [0.26, 0.40], [0.22, 0.48]],
  ],
  psu: [
    [[-0.29, 0.41], [-0.1, 0.41], [-0.04, 0.34], [0.05, 0.48], [0.13, 0.41], [0.29, 0.41]],
  ],
  case: [
    [[-0.29, 0.35], [0.27, 0.35], [0.19, 0.30]],
    [[-0.29, 0.47], [0.27, 0.47], [0.19, 0.42]],
  ],
};
const scanColors: Record<FeedbackLandmark, string> = { cooling: '#ffbb83', psu: '#f5d571', case: '#86d7ff' };
const ignoreRaycast = () => {};

export function AdventureLandmarkSignal({ cue }: { cue: AdventureLandmarkCue }) {
  const color = cue.phase === 'scan' ? scanColors[cue.world] : cue.phase === 'passed' ? '#8df5c8' : '#ff7e91';
  return <group position={[0, 0.18, 0]}>
    {traces[cue.world].map((path, track) => path.slice(1).map(([endX, endZ], index) => {
      const [startX, startZ] = path[index];
      const dx = endX - startX;
      const dz = endZ - startZ;
      return <mesh key={`${track}:${index}`} raycast={ignoreRaycast}
        position={[(startX + endX) / 2, 0, (startZ + endZ) / 2]} rotation={[0, -Math.atan2(dz, dx), 0]}>
        <boxGeometry args={[Math.hypot(dx, dz) + 0.01, 0.012, 0.021]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>;
    }))}
  </group>;
}
