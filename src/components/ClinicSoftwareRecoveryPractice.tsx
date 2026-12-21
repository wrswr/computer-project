import { useState } from 'react';
import type { ClinicCaseRecord } from '../game/clinic-record';
import { getRootCauses, type GameCase } from '../game/types';
import './ClinicSoftwareRecoveryPractice.css';

type Scenario = { backup: string; restore: string; tempting: string; correction: string; retest: string };
const scenarios: Record<string, Scenario> = {
  'PC-118': { backup: '保存网络配置与 DNS 查询日志', restore: '恢复经过批准的 DNS 配置', tempting: '重装网卡驱动', correction: '网关与公网 IP 已可达，先处理域名解析路径。', retest: '保持网线不变，再查询同一游戏域名' },
  'PC-119': { backup: '保存更新历史并确认可用还原点', restore: '回滚已定位的单个兼容更新', tempting: '同时改电压和驱动', correction: '同时改动会失去更新回归的对照依据。', retest: '保持画质和负载，复测 CPU 策略上限与帧率' },
  'PC-124': { backup: '保存设备属性、驱动版本与链路日志', restore: '核对链路正常后恢复 DMA 传输', tempting: '直接更换健康的 SATA 线', correction: '链路协商正常，PIO 软件路径限制了吞吐。', retest: '保持同一读取任务，复测 DMA 与吞吐' },
  'PC-153': { backup: '保存启动审计与异常项签名记录', restore: '仅隔离证据确认的异常启动项', tempting: '关闭全部启动项和防护', correction: '保留防护与正常启动项，才能隔离异常服务的影响。', retest: '保持同一游戏负载，复测 CPU 占用和帧率' },
  'PC-154': { backup: '记录分页文件设置和系统盘空间', restore: '恢复系统管理的分页文件', tempting: '同时更换内存与系统盘', correction: '硬件健康；分页文件影响提交上限，不能替代物理内存。', retest: '保持相同启动负载，复测提交上限与加载状态' },
  'PC-147': { backup: '记录当前固件档案和内存训练日志', restore: '先恢复 JEDEC 默认档案', tempting: '直接提高内存电压', correction: '先回到平台默认档验证启动，避免盲目加压。', retest: '保持硬件不变，复测内存训练与启动' },
  'PC-151': { backup: '记录风扇曲线与原负载温度', restore: '恢复已知稳定的风扇曲线', tempting: '同时更换 CPU 并改电压', correction: '先隔离风扇策略变量，保留硬件对照。', retest: '保持相同持续负载，复测温度与降频' },
  'PC-161': { backup: '保存板型、修订号与恢复日志', restore: '验证匹配映像及受支持恢复方式后恢复固件', tempting: '使用名称相近的其他板型映像', correction: '板型和修订号必须匹配，恢复期间保持稳定供电。', retest: '保持硬件配置，复测 POST 与启动状态' },
  'PC-164': { backup: '保存恢复日志、控制器 ID 与驱动版本', restore: '恢复匹配控制器和系统版本的签名驱动', tempting: '先格式化已识别的系统盘', correction: '磁盘已识别且健康，格式化会丢失数据；先修复启动驱动。', retest: '保持启动项不变，复测驱动加载与系统就绪' },
};

// Signatures of the reviewed teaching content. A reused ID alone cannot unlock a scenario.
const reviewedSignatures: Record<string, string> = {
  'PC-118': 'e9fa38523fe497aed6e05740ccde71b09648374897e10a264529e3b3c49de6e7',
  'PC-119': '6fe469ce4338ac996262770b351b70aa6d934ca959ba5b3c4f8cdc9c3f3b4dbd',
  'PC-124': '7cb7f27b25dfbe6188981f075b5db91a881fe54e42d5d8c03a6993f5edd64e31',
  'PC-147': '718d3aa61e48a71cf15f3531ce12be8b195e9cb21cc9f90d59abf4b239c45657',
  'PC-151': 'c189fde50d0598a3a3e54f5556841e387d232f0a7c61527cebaee9f90a6877c8',
  'PC-153': '0b2dfe818421f61fd06cb7c3efb5322886147a3d002c6073f8088527f90ef759',
  'PC-154': '7ac2928dd57ef2b34571e120e745483399dedc66d183f4835bd2498ece43740a',
  'PC-161': '8502bb3cd2da5ff6b138272681c5bd0d3534d50e0fad7b2e0a827202feac7cd7',
  'PC-164': '3635880c080009cbcd2a6b5533290d7728326c69b75c15f16ba58ba6eb41f4fc',
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return '{' + Object.keys(object).sort().map(key => JSON.stringify(key) + ':' + canonical(object[key])).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

async function matchesReviewedCase(gameCase: GameCase, record: ClinicCaseRecord): Promise<boolean> {
  const roots = getRootCauses(gameCase);
  const recordedRoots = record.parts.filter(part => part.condition === 'root');
  if (gameCase.id !== record.caseId || gameCase.seed !== record.seed || roots.length !== recordedRoots.length ||
    !roots.every(id => recordedRoots.some(part => part.id === id && part.role === gameCase.partReadings[id]?.role &&
      part.explanation === (gameCase.rootCauseExplanations?.[id] ?? gameCase.partReadings[id]?.causeExplanation))) ||
    record.repair.title !== gameCase.repair.title || record.repair.detail !== gameCase.repair.detail ||
    record.repair.confirmation !== gameCase.repair.confirmation || canonical(record.causeChain) !== canonical(gameCase.causeChain)) return false;
  const content = { id: gameCase.id, seed: gameCase.seed, rootCause: gameCase.rootCause, rootCauses: gameCase.rootCauses ?? null,
    rootCauseExplanations: gameCase.rootCauseExplanations ?? null, componentConditions: gameCase.componentConditions,
    partReadings: gameCase.partReadings, repair: gameCase.repair, causeChain: gameCase.causeChain };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(content)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') === reviewedSignatures[record.caseId];
}

export function ClinicSoftwareRecoveryPractice({ record }: { record: ClinicCaseRecord }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'hidden'>('idle');
  const version = record.contentVersion;
  if (!version || !scenarios[record.caseId] || !reviewedSignatures[record.caseId] || status === 'hidden') return null;
  async function open() {
    if (!version) return;
    setStatus('loading');
    try {
      const { fetchClinicCaseAtVersion } = await import('../content/clinic-case-catalog');
      const loaded = await fetchClinicCaseAtVersion(record.caseId, version);
      setStatus(loaded?.contentVersion === version && await matchesReviewedCase(loaded.gameCase, record) ? 'ready' : 'hidden');
    } catch {
      setStatus('hidden');
    }
  }
  if (status !== 'ready') return <button type="button" className="secondary-button" disabled={status === 'loading'} onClick={() => void open()}>
    {status === 'loading' ? '正在核对病例版本…' : '核对版本并打开软件恢复演练'}
  </button>;
  return <RecoverySteps caseId={record.caseId} />;
}

function RecoverySteps({ caseId }: { caseId: string }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const scenario = scenarios[caseId];
  if (!scenario) return null;
  const steps = [
    { title: '保存恢复依据', good: scenario.backup, bad: '跳过记录，直接修改配置', why: '先保留原始记录，才能追溯和恢复配置。' },
    { title: '执行模拟回退', good: scenario.restore, bad: scenario.tempting, why: scenario.correction },
    { title: '单变量复测', good: scenario.retest, bad: '改变负载并同时调整其他设置', why: '保持原工况，每次只改变一个变量，才能比较恢复效果。' },
  ];
  const current = steps[step];
  return <details className="clinic-software-practice">
    <summary>软件恢复演练 · 备份、回退与复测</summary>
    <p>本案结案后的独立模拟台。操作不会触及真实系统，也不会改变成绩。</p>
    <ol>{steps.map((item, index) => <li key={item.title} aria-current={step === index ? 'step' : undefined}>{item.title} {index < step ? '✓' : ''}</li>)}</ol>
    {current ? <section><strong>{current.title}</strong><div className="clinic-software-options" role="group" aria-label={current.title}>
      {(step % 2 === 0 ? [current.bad, current.good] : [current.good, current.bad]).map(option => <button type="button" key={option} onClick={() => {
        if (option !== current.good) { setError(current.why); return; }
        setError(''); setStep(value => value + 1);
      }}>{option}</button>)}
    </div>{error && <p role="status">{error}</p>}</section> : <section role="status"><strong>✓ 恢复演练完成</strong><p>已保留依据、执行对应回退并在相同工况复测。</p></section>}
    {step > 0 && <button type="button" onClick={() => { setStep(0); setError(''); }}>重新演练</button>}
  </details>;
}
