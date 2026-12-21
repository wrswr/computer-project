import type { Mesh } from 'three';

// Only mutate cloned meshes. The renderer disables shadow passes in performance mode.
export function configurePartShadows(mesh: Mesh) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const opaque = materials.every((material) => !material.transparent && material.opacity >= 1);
  mesh.castShadow = opaque;
  mesh.receiveShadow = opaque;
}
