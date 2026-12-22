import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { defenseLanes, type DefenseLane } from '../simulation/tower-defense';

const laneColors: Record<DefenseLane, string> = {
  memory: '#5de0c5',
  storage: '#ffd369',
  cpu: '#ff9b61',
  gpu: '#a194ff',
  cooling: '#71dbff',
  psu: '#ff7887',
};
const laneRouteZ: Record<DefenseLane, number> = {
  memory: -0.1,
  storage: 0.05,
  cpu: 0.2,
  gpu: 0.35,
  cooling: 0.5,
  psu: 0.2,
};

type Payload = { slotIndex: number; blocked: boolean; delay: number; ordinal: number; blockedCount: number };

function payloadGeometry(lane: DefenseLane): THREE.BufferGeometry {
  if (lane === 'memory') return new THREE.BoxGeometry(0.11, 0.18, 0.055);
  if (lane === 'storage') return new THREE.CylinderGeometry(0.12, 0.12, 0.052, 12);
  if (lane === 'cpu') return new THREE.TetrahedronGeometry(0.13, 0);
  if (lane === 'gpu') return new THREE.TorusGeometry(0.105, 0.024, 5, 12);
  if (lane === 'cooling') return new THREE.ConeGeometry(0.105, 0.2, 6);
  return new THREE.DodecahedronGeometry(0.12, 0);
}

function PacketLane({ lane, packets, active, reduced }: { lane: DefenseLane; packets: Payload[]; active: boolean; reduced: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => payloadGeometry(lane), [lane]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: laneColors[lane],
    emissiveIntensity: 0.46,
    metalness: 0.3,
    roughness: 0.36,
    toneMapped: false,
  }), [lane]);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const stateColor = useMemo(() => new THREE.Color(laneColors[lane]), [lane]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const instance = mesh.current;
    if (!instance) return;
    instance.count = packets.length;
    instance.visible = active && packets.length > 0;
    packets.forEach((packet, index) => {
      const t = reduced ? Math.min(0.85, 0.2 + packet.delay) : (clock.elapsedTime * 0.55 + packet.delay) % 1;
      const interceptorX = [-4.4, 0, 4.4][packet.slotIndex] ?? 7.05;
      const pathDistance = t * 15.75;
      const interceptAt = (interceptorX + 7.1) / 15.75;
      const intercepted = packet.blocked && t > interceptAt;
      const turn = Math.max(0, (pathDistance - 14.2) / 1.55);
      if (intercepted) {
        // Separate aggregate markers so multiple intercepted units do not
        // occupy the same surface and flicker at the interception point.
        transform.position.set(
          interceptorX + (packet.ordinal - (packet.blockedCount - 1) / 2) * 0.11,
          0.31 + Math.floor(packet.ordinal / 3) * 0.07,
          laneRouteZ[lane] + (packet.ordinal % 2 ? 0.035 : -0.035),
        );
        transform.rotation.set(0, 0, 0);
        transform.scale.setScalar(0.58);
      } else {
        transform.position.set(
          -7.1 + Math.min(pathDistance, 14.2),
          0.25 + Math.sin(t * Math.PI * 8) * 0.07,
          THREE.MathUtils.lerp(laneRouteZ[lane], -1.35, turn),
        );
        transform.rotation.set(t * 4, t * 5, t * 3);
        transform.scale.setScalar(0.82 + Math.min(packets.length, 5) * 0.08);
      }
      transform.updateMatrix();
      instance.setMatrixAt(index, transform.matrix);
      instance.setColorAt(index, stateColor);
    });
    instance.instanceMatrix.needsUpdate = true;
    if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
  });

  // Preserve this lane's shared geometry/material when packet-count changes remount the instance buffer.
  return <instancedMesh key={packets.length} ref={mesh} args={[geometry, material, Math.max(1, packets.length)]} frustumCulled={false} dispose={null} />;
}

export function DefensePackets({ active, nodes, loads, residual, reduced }: {
  active: boolean;
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
  reduced: boolean;
}) {
  const lanePackets = useMemo(() => Object.fromEntries(defenseLanes.map((lane, laneIndex) => {
    const load = Math.max(0, Math.floor(loads[lane] ?? 0));
    const leak = Math.max(0, Math.floor(residual[lane] ?? 0));
    const count = Math.max(load, leak);
    const slotIndex = nodes.findIndex((node) => node?.lane === lane);
    const packets = Array.from({ length: count }, (_, packetIndex) => ({
      slotIndex,
      blocked: slotIndex >= 0 && packetIndex < count - leak,
      delay: laneIndex * 0.12 + packetIndex * 0.055,
      ordinal: packetIndex,
      blockedCount: Math.max(0, count - leak),
    }));
    return [lane, packets];
  })) as Record<DefenseLane, Payload[]>, [loads, nodes, residual]);

  return <group>
    {defenseLanes.map((lane) => lanePackets[lane].length > 0
      ? <PacketLane key={lane} lane={lane} packets={lanePackets[lane]} active={active} reduced={reduced} />
      : null)}
  </group>;
}
