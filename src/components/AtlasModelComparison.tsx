import { useState } from 'react';
import { hardwareCatalog, laptopHardwareCatalog, type LaptopBatteryPart } from '../content/hardware';
import './AtlasModelComparison.css';

type Category = 'cpu' | 'gpu' | 'memory' | 'storage' | 'motherboard' | 'psu' | 'cooler' | 'battery';
type Row = [string, string];
type ComparisonPart = { id: string; name: string; specSourceUrl?: string; specCheckedAt?: string };
type Detail = { part: ComparisonPart; rows: Row[]; teaching?: Row[] };
const labels: Record<Category, string> = {
  cpu: '处理器', gpu: '显卡', memory: '内存', storage: '存储',
  motherboard: '主板', psu: '电源', cooler: '散热器', battery: '笔记本电池',
};
const categories: Category[] = ['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'psu', 'cooler', 'battery'];
const batteries = laptopHardwareCatalog.battery.filter((p): p is LaptopBatteryPart => p.category === 'battery');
const lessons: Record<Category, string> = {
  cpu: '处理器是否带核显应看型号规格。核显使用系统内存，内存通道与带宽会影响可用图形吞吐；是否能输出画面还要看主板视频接口、固件和平台支持。',
  gpu: '独显带自己的板载显存，核显通常从系统内存共享分配。共享量会随系统与负载变化，不能当成固定显存容量，也不能据此编造带宽。',
  memory: '容量影响多任务空间，代际决定插槽适配。条数不能单独证明已启用双通道。',
  storage: '接口与容量影响安装和空间。顺序读取不能直接换算为游戏帧率或随机访问速度。',
  motherboard: '插槽、内存代际和板型决定基础适配。M.2 与 SATA 可能共享通道，具体以主板手册为准。',
  psu: '额定功率、接口和机箱尺寸需同时核对。模块化线材按具体电源型号匹配，接口外形相同也不能混用。',
  cooler: '先核对扣具与 CPU 插槽，再核对散热器高度与机箱限高。标注散热能力不能保证实际温度。',
  battery: 'Wh 表示储能，最大放电功率影响持续供电。健康度与 BMS 当前放电许可需要分别核对，电池家族不可随意互换。',
};

function partsFor(category: Category): ComparisonPart[] {
  return category === 'battery' ? batteries : hardwareCatalog[category];
}

function describe(id: string, category: Category): Detail | undefined {
  if (category === 'battery') {
    const p = batteries.find(p => p.id === id);
    return p && { part: p, rows: [['电池家族', p.family], ['标称容量', `${p.capacityWh} Wh`]],
      teaching: [['健康度', `${p.healthPercent}%`], ['最大放电功率', `${p.maxDischargeW} W`], ['循环次数', String(p.cycleCount)]] };
  }
  if (category === 'motherboard') {
    const p = hardwareCatalog.motherboard.find(p => p.id === id);
    return p && { part: p, rows: [
      ['CPU 插槽', p.socket], ['板型', p.formFactor], ['内存代际', p.memoryGeneration],
      ['内存通道', String(p.memoryChannels)], ['内存插槽', String(p.memorySlots)],
      ['容量上限', `${p.maxMemoryGb} GB`], ['M.2 / SATA', `${p.m2Slots} / ${p.sataPorts}`],
    ], teaching: [
      ['VRM 热管理', p.vrmCoolingEfficiencyPercent === undefined ? '未知' : `${p.vrmCoolingEfficiencyPercent}%`],
      ['次级 PCIe 通道', p.secondaryPcieSlotLanes === undefined ? '未知' : `×${p.secondaryPcieSlotLanes}`],
      ['扩展卡占用后 GPU', p.gpuPcieLanesWithCaptureCard === undefined ? '未知' : `×${p.gpuPcieLanesWithCaptureCard}`],
      ['M.2_2 影响的 SATA', p.m2Slot2DisablesSataPorts === undefined ? '未知' : p.m2Slot2DisablesSataPorts.map(n => `SATA_${n}`).join('、') || '无'],
    ] };
  }
  if (category === 'psu') {
    const p = hardwareCatalog.psu.find(p => p.id === id);
    return p && { part: p, rows: [
      ['额定功率', `${p.wattageW} W`], ['外形规格', p.formFactor ?? '未知'],
      ['显卡供电接口', p.connectors.join(' / ') || '未知'], ['线材形式', p.modular ? '模块化' : '固定线材'],
    ], teaching: [['线材家族', p.cableFamily]] };
  }
  if (category === 'cooler') {
    const p = hardwareCatalog.cooler.find(p => p.id === id);
    return p && { part: p, rows: [['支持插槽', p.sockets.join(' / ') || '未知'], ['高度', `${p.heightMm} mm`]],
      teaching: [['散热能力参数', `${p.capacityW} W`]] };
  }
  if (category === 'cpu') {
    const p = hardwareCatalog.cpu.find(p => p.id === id);
    const igpu = p?.integratedGraphics;
    const igpuRows: Row[] = igpu === undefined
      ? [['核显状态', '目录未核实']]
      : igpu === null
        ? [['核显状态', '已确认无核显']]
        : [
            ['核显型号', igpu.name],
            ['执行单元', igpu.unitCount === undefined ? '未知' : `${igpu.unitCount} ${igpu.unitType ?? '单元'}`],
            ['核显内存', '共享系统内存，容量随系统配置与负载变化'],
            ['显示输出条件', '需主板具备可用视频输出，并由固件/平台支持'],
          ];
    return p && { part: p, rows: [['平台插槽', p.socket], ['内存支持', p.memoryGenerations.join(' / ')], ['核心数', String(p.cores)], ['目录功耗字段', `${p.tdpW} W`]],
      teaching: [...igpuRows, ['游戏相对等级', String(p.tier)]] };
  }
  if (category === 'gpu') {
    const p = hardwareCatalog.gpu.find(p => p.id === id);
    if (p?.id === 'gpu-integrated') return { part: p, rows: [['图形方案', '通用核显选项，不代表具体 CPU 型号'], ['图形内存', '共享系统内存，分配量会变化'], ['供电', '随 CPU 平台供电']], teaching: [['内存影响', '容量、频率与通道配置会影响核显可用带宽'], ['显示输出', '还需主板视频接口与固件/平台支持']] };
    return p && { part: p, rows: [['图形类型', '独立显卡'], ['专用显存', `${p.vramGb} GB`], ['长度', `${p.lengthMm} mm`], ['目录功耗字段', `${p.tdpW} W`], ['供电接口', p.powerConnector === 'none' ? 'PCIe 插槽供电' : p.powerConnector]],
      teaching: [['游戏相对等级', String(p.tier)]] };
  }
  if (category === 'memory') {
    const p = hardwareCatalog.memory.find(p => p.id === id);
    return p && { part: p, rows: [['代际', p.generation], ['容量', `${p.capacityGb} GB`], ['条数', String(p.sticks)]] };
  }
  const p = hardwareCatalog.storage.find(p => p.id === id);
  return p && { part: p, rows: [['接口', p.interface], ['容量', `${p.capacityGb} GB`], ['目录顺序读取', `${p.readSpeedMb} MB/s`]] };
}

export function AtlasModelComparison() {
  const [category, setCategory] = useState<Category>('cpu');
  const [left, setLeft] = useState(partsFor('cpu')[0]?.id ?? '');
  const [right, setRight] = useState(partsFor('cpu')[1]?.id ?? '');
  function changeCategory(next: Category) {
    if (next === category) return;
    const parts = partsFor(next);
    setCategory(next);
    setLeft(parts[0]?.id ?? '');
    setRight(parts[1]?.id ?? '');
  }
  return <details className="atlas-model-compare">
    <summary>型号对照台 · 自选两个目录部件</summary>
    <p>目录字段供选型学习，游戏等级、热管理及健康度等参数用于教学模拟。来源链接供核对规格，目录值未必全部来自该链接。对照不会改变装机或战局。</p>
    <div className="atlas-model-categories" role="group" aria-label="对照类别">
      {categories.map(c => <button type="button" key={c} aria-pressed={category === c} onClick={() => changeCategory(c)}>{labels[c]}</button>)}
    </div>
    <div className="atlas-model-pair">
      {([['A', left, setLeft], ['B', right, setRight]] as const).map(([label, id, setId]) => {
        const detail = describe(id, category);
        return <section key={label}>
          <label>型号 {label}<select value={id} onChange={e => setId(e.target.value)}>
            <option value="">选择型号</option>
            {partsFor(category).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          {detail && <>
            <strong>{detail.part.name}</strong>
            <small>目录字段 · {detail.part.specSourceUrl ? '附规格来源' : '未附厂商规格来源'}</small>
            <dl>{detail.rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            {detail.teaching && <div className="atlas-model-teaching">
              <small>教学参数 · 不代表实测</small>
              <dl>{detail.teaching.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            </div>}
            {detail.part.specSourceUrl && <a href={detail.part.specSourceUrl} target="_blank" rel="noreferrer">
              查看目录所附规格来源 ↗{detail.part.specCheckedAt ? ` · 目录核对日期 ${detail.part.specCheckedAt}` : ''}
            </a>}
          </>}
        </section>;
      })}
    </div>
    <p className="atlas-model-lesson">{lessons[category]}</p>
  </details>;
}
