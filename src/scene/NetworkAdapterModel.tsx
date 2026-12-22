/** Generic teaching reference, not a representation of a specific NIC SKU. */
export function NetworkAdapterModel() {
  const bracket = [
    [[-0.355, 0.3725, 0.015], [0.045, 0.275, 0.3]],
    [[-0.355, 0.6775, 0.015], [0.045, 0.015, 0.3]],
    [[-0.355, 0.59, -0.1075], [0.045, 0.16, 0.055]],
    [[-0.355, 0.59, 0.1375], [0.045, 0.16, 0.055]],
  ];
  const shell = [
    [[-0.28, 0.49, 0.015], [0.17, 0.02, 0.23]],
    [[-0.28, 0.69, 0.015], [0.17, 0.02, 0.23]],
    [[-0.28, 0.59, -0.0925], [0.17, 0.18, 0.015]],
    [[-0.28, 0.59, 0.1225], [0.17, 0.18, 0.015]],
  ];
  return <group rotation={[0, -0.12, 0]}>
    <mesh position={[0, 0.43, -0.015]} castShadow>
      <boxGeometry args={[0.68, 0.075, 0.34]} />
      <meshStandardMaterial color="#244d43" metalness={0.22} roughness={0.68} />
    </mesh>
    {bracket.map(([position, size], index) => <mesh key={index} position={position as [number, number, number]} castShadow>
      <boxGeometry args={size as [number, number, number]} />
      <meshStandardMaterial color="#899594" metalness={0.82} roughness={0.3} />
    </mesh>)}
    {/* Open RJ45 shell faces the bracket at -X. */}
    {shell.map(([position, size], index) => <mesh key={index} position={position as [number, number, number]} castShadow>
      <boxGeometry args={size as [number, number, number]} />
      <meshStandardMaterial color="#a9b1a8" metalness={0.8} roughness={0.3} />
    </mesh>)}
    <mesh position={[-0.195, 0.59, 0.015]}>
      <boxGeometry args={[0.012, 0.18, 0.2]} />
      <meshStandardMaterial color="#17252a" metalness={0.15} roughness={0.55} />
    </mesh>
    {Array.from({ length: 8 }, (_, index) => <mesh key={index} position={[-0.225, 0.667, -0.055 + index * 0.02]}>
      <boxGeometry args={[0.045, 0.012, 0.007]} />
      <meshStandardMaterial color="#d6c184" metalness={0.7} roughness={0.32} />
    </mesh>)}
    <mesh position={[0.04, 0.49, -0.015]}>
      <boxGeometry args={[0.15, 0.035, 0.14]} />
      <meshStandardMaterial color="#29363a" metalness={0.52} roughness={0.38} />
    </mesh>
    <mesh position={[0.04, 0.511, -0.015]}>
      <boxGeometry args={[0.085, 0.012, 0.078]} />
      <meshStandardMaterial color="#d3b972" metalness={0.76} roughness={0.27} />
    </mesh>
    {[-0.13, 0.13].map((z) => <mesh key={z} position={[0.23, 0.49, z]}>
      <boxGeometry args={[0.07, 0.025, 0.055]} />
      <meshStandardMaterial color="#b5c1ad" metalness={0.45} roughness={0.4} />
    </mesh>)}
    <mesh position={[0.03, 0.385, 0.195]}>
      <boxGeometry args={[0.42, 0.024, 0.045]} />
      <meshStandardMaterial color="#d4b96f" metalness={0.76} roughness={0.27} />
    </mesh>
    {Array.from({ length: 7 }, (_, index) => <mesh key={index} position={[-0.15 + index * 0.06, 0.383, 0.221]}>
      <boxGeometry args={[0.012, 0.018, 0.008]} />
      <meshStandardMaterial color="#f0d99b" metalness={0.82} roughness={0.24} />
    </mesh>)}
    <mesh position={[0.28, 0.455, 0.18]}>
      <sphereGeometry args={[0.025, 8, 6]} />
      <meshBasicMaterial color="#75e0c5" toneMapped={false} />
    </mesh>
  </group>;
}