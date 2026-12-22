import { useState } from 'react';
import { getBuildParts, getHardwarePart, type BuildChallenge, type BuildSelection } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import './BuildPowerCoolingPrediction.css';

const parts = ['cpu', 'gpu', 'psu', 'cooler'] as const;
const labels = { cpu: '处理器', gpu: '显卡', psu: '电源', cooler: '散热器' };
type Prediction = 'meets' | 'short';

function trialParts(selection: BuildSelection) {
  return { cpu: selection.cpu, gpu: selection.gpu, psu: selection.psu, cooler: selection.cooler };
}

export function BuildPowerCoolingPrediction({ challenge, selection }: { challenge: BuildChallenge; selection: BuildSelection }) {
  const [base, setBase] = useState(() => ({ ...selection }));
  const [draft, setDraft] = useState(() => trialParts(selection));
  const [power, setPower] = useState<Prediction | null>(null);
  const [cooling, setCooling] = useState<Prediction | null>(null);
  const [revealed, setRevealed] = useState(false);
  const cpu = getHardwarePart('cpu', draft.cpu);
  const gpu = getHardwarePart('gpu', draft.gpu);
  const psu = getHardwarePart('psu', draft.psu);
  const cooler = getHardwarePart('cooler', draft.cooler);
  const report = revealed ? evaluateBuild({ ...base, ...draft }, challenge) : null;
  const powerRatio = report && psu ? psu.wattageW / Math.max(report.estimatedSystemPowerW, 1) : 0;
  const coolingRatio = cpu && cooler ? cooler.capacityW / Math.max(cpu.tdpW, 1) : 0;
  const powerMeets = powerRatio >= challenge.minimumPowerHeadroomRatio;
  const coolingMeets = coolingRatio >= challenge.minimumCoolingHeadroomRatio;
  const relevant = report?.issues.filter(issue => ['psu-wattage', 'psu-system-overload', 'psu-connector', 'case-psu-size', 'cooler-socket', 'cooler-capacity', 'cooler-clearance'].includes(issue.id)) ?? [];

  function clearPrediction() {
    setPower(null);
    setCooling(null);
    setRevealed(false);
  }
  function change(key: typeof parts[number], value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
    clearPrediction();
  }
  function reset() {
    setBase({ ...selection });
    setDraft(trialParts(selection));
    clearPrediction();
  }

  return <details className="build-power-cooling-prediction">
    <summary>供电与散热 · 先预测再核对</summary>
    <p>在练习台自由试选四件硬件，其余部件以进入本关时的配置或最近一次重置的配置为基础。练习不会替换正式选件。</p>
    <div className="build-power-cooling-prediction__parts">
      {parts.map(key => <label key={key}>{labels[key]}
        <select value={draft[key]} onChange={event => change(key, event.target.value)}>
          {getBuildParts(key, challenge).map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
        </select>
      </label>)}
    </div>
    <button type="button" onClick={reset}>读取当前正式配置并重置练习</button>
    {cpu && gpu && psu && cooler ? <>
      <fieldset disabled={revealed}><legend>电源余量能达到本局比例目标吗？</legend>
        {(['meets', 'short'] as const).map(value => <label key={value}><input type="radio" name={`power-prediction-${challenge.id}`} checked={power === value} onChange={() => setPower(value)} /> {value === 'meets' ? '达到' : '不足'}</label>)}
      </fieldset>
      <fieldset disabled={revealed}><legend>散热能力与 CPU 热设计功耗之比能达标吗？</legend>
        {(['meets', 'short'] as const).map(value => <label key={value}><input type="radio" name={`cooling-prediction-${challenge.id}`} checked={cooling === value} onChange={() => setCooling(value)} /> {value === 'meets' ? '达到' : '不足'}</label>)}
      </fieldset>
      {!revealed && <button type="button" disabled={!power || !cooling} onClick={() => setRevealed(true)}>核对预测</button>}
      {report && <div className="build-power-cooling-prediction__result" role="status">
        <p><strong>供电预测{(power === 'meets') === powerMeets ? '正确' : '有误'}</strong> · {powerMeets ? '达到' : '低于'}比例目标</p>
        <p>电源额定 {psu.wattageW} W，整机教学估算 {report.estimatedSystemPowerW} W，余量 {report.powerHeadroomW} W。比例 {powerRatio.toFixed(2)}×，目标 {challenge.minimumPowerHeadroomRatio.toFixed(2)}×。</p>
        <p>{draft.gpu === 'gpu-integrated'
          ? `CPU ${cpu.tdpW} W（含集显）+ 其他部件固定估算 100 W。集显无需独立显卡辅助供电。`
          : `CPU ${cpu.tdpW} W + GPU ${gpu.tdpW} W + 其他部件固定估算 100 W。显卡建议整机电源 ${gpu.requiredPsuW} W，${gpu.powerConnector === 'none' ? '由 PCIe 插槽供电，无需辅助供电线' : `接口需求 ${gpu.powerConnector}`}。`}</p>
        <p><strong>散热预测{(cooling === 'meets') === coolingMeets ? '正确' : '有误'}</strong> · {coolingMeets ? '达到' : '低于'}比例目标</p>
        <p>散热教学估值 {cooler.capacityW} W ÷ CPU 热设计功耗 {cpu.tdpW} W = {coolingRatio.toFixed(2)}×，目标 {challenge.minimumCoolingHeadroomRatio.toFixed(2)}×。此估值不代表厂商 TDP、实测温度或实际散热能力。扣具支持 {cooler.sockets.join(' / ')}，CPU 插槽 {cpu.socket}。</p>
        {relevant.length > 0 && <ul>{relevant.map(issue => <li key={issue.id}>{issue.title} · {issue.detail}</li>)}</ul>}
        <button type="button" onClick={clearPrediction}>重新预测</button>
      </div>}
    </> : <p>部分选件不在当前目录中，请重新选择后预测。</p>}
    <small>电源额定瓦数与接口取自游戏目录。整机负载和散热教学估值均为简化模型输入，不是厂商给出的 CPU TDP 等级映射或实测数据；比例目标用于本局稳定性评价。实际装机还需核对扣具、机箱空间、内存净空、线材与电源品质。</small>
  </details>;
}
