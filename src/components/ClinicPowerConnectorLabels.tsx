const connectorLabels = [
  { id: 'eps8', label: 'CPU / EPS', shape: '4 + 4 针', destination: '主板 CPU 辅助供电' },
  { id: 'gpu-pcie-6plus2', label: 'PCI-E / VGA', shape: '6 + 2 针', destination: '显卡辅助供电' },
  { id: 'atx24', label: 'ATX / MB', shape: '24 针', destination: '主板主供电' },
] as const;

export function ClinicPowerConnectorLabels({ current }: { current: string }) {
  if (!connectorLabels.some(({ id }) => id === current)) return null;
  return <div className="clinic-connector-labels" aria-label="供电线束辨认参照">
    {connectorLabels.map(({ id, label, shape, destination }) => (
      <div key={id} className={id === current ? 'clinic-connector-label-current' : undefined}>
        <strong>{label}</strong>
        <span>{shape} · {destination}</span>
        {id === current && <small>当前观察样件</small>}
      </div>
    ))}
    <p>标签为常见标识示意。实际接线应核对设备手册、插头用途和配对键位。</p>
  </div>;
}
