import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, type Group, type Mesh, type Object3D } from 'three';

// Corner marks leave the component surface and its connectors visible.
function makeCorners() {
  const vertices: number[] = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
    const corner = [x, y, z];
    for (let axis = 0; axis < 3; axis++) {
      const end = [...corner];
      end[axis] -= Math.sign(end[axis]) * 0.28;
      vertices.push(...corner, ...end);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  return geometry;
}

/** Follows the actual part wrapper, including its animated rotation and tray path. */
export function AssemblyPartMarker({ partId, conflict = false, moving = false }: {
  partId: string | null;
  conflict?: boolean;
  moving?: boolean;
}) {
  const anchor = useRef<Group>(null);
  const corners = useRef<import('three').LineSegments>(null);
  const target = useRef<Object3D | null>(null);
  const scene = useThree(state => state.scene);
  const invalidate = useThree(state => state.invalidate);
  const geometry = useMemo(makeCorners, []);
  const scratch = useMemo(() => ({
    inverse: new Matrix4(), relative: new Matrix4(), bounds: new Box3(), meshBounds: new Box3(),
    center: new Vector3(), size: new Vector3(),
  }), []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    target.current = null;
    if (anchor.current) anchor.current.visible = false;
    invalidate();
  }, [partId, invalidate]);

  useFrame(() => {
    const group = anchor.current;
    const marker = corners.current;
    if (!group || !marker) return;
    // A harness spans multiple routes and its bounds include the entire morph path.
    // The model's existing material highlight identifies its individual wires instead.
    if (!partId || partId === 'powerCabling') { group.visible = false; return; }
    let object = target.current;
    let ancestor = object;
    while (ancestor && ancestor !== scene) ancestor = ancestor.parent;
    if (!ancestor) object = null;
    if (!object) {
      object = scene.getObjectByName(partId === 'case' ? 'case' : `assembly-part-${partId}`) ?? null;
      target.current = object;
      if (!object) { group.visible = false; return; }
      object.updateWorldMatrix(true, true);
      scratch.inverse.copy(object.matrixWorld).invert();
      scratch.bounds.makeEmpty();
      object.traverseVisible(node => {
        const mesh = node as Mesh;
        if (!mesh.isMesh) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (!mesh.geometry.boundingBox) return;
        scratch.relative.multiplyMatrices(scratch.inverse, mesh.matrixWorld);
        scratch.meshBounds.copy(mesh.geometry.boundingBox).applyMatrix4(scratch.relative);
        scratch.bounds.union(scratch.meshBounds);
      });
      if (scratch.bounds.isEmpty()) { group.visible = false; target.current = null; return; }
      scratch.bounds.getCenter(scratch.center);
      scratch.bounds.getSize(scratch.size).addScalar(0.055);
      marker.position.copy(scratch.center);
      marker.scale.copy(scratch.size);
    }
    object.updateWorldMatrix(true, false);
    if (group.parent) {
      group.parent.updateWorldMatrix(true, false);
      scratch.inverse.copy(group.parent.matrixWorld).invert();
      group.matrix.multiplyMatrices(scratch.inverse, object.matrixWorld);
    } else group.matrix.copy(object.matrixWorld);
    group.matrixWorldNeedsUpdate = true;
    group.visible = true;
  });

  return <group ref={anchor} matrixAutoUpdate={false} visible={false}>
    <lineSegments ref={corners} geometry={geometry} raycast={() => undefined}>
      <lineBasicMaterial color={conflict ? '#ff8069' : moving ? '#ffe08a' : '#70f4cf'} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
    </lineSegments>
  </group>;
}
