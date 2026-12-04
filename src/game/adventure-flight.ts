import { droneStepSize } from './adventure-rules.ts';

type Position = [number, number];
const directions = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const;

export function droneMovePosition(position: Readonly<Position>, dx: number, dz: number): Position {
  const x = position[0] + dx * droneStepSize;
  const z = position[1] + dz * droneStepSize;
  const scale = Math.min(1, 0.63 / Math.hypot(x, z));
  return [x * scale, z * scale];
}

export function nextDronePosition(position: Readonly<Position>, target: Readonly<Position>): Position | null {
  let best: Position | null = null;
  let distance = Math.hypot(position[0] - target[0], position[1] - target[1]);
  for (const [dx, dz] of directions) {
    const candidate = droneMovePosition(position, dx, dz);
    const candidateDistance = Math.hypot(candidate[0] - target[0], candidate[1] - target[1]);
    if (candidateDistance < distance - 0.000001) {
      best = candidate;
      distance = candidateDistance;
    }
  }
  return best;
}
