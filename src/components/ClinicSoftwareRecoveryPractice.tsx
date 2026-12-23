import { useEffect, useRef, useState } from 'react';
import type { ClinicCaseRecord } from '../game/clinic-record';
import type { SimulationMetrics } from '../simulation/engine';
import { getRootCauses, type GameCase } from '../game/types';
import './ClinicSoftwareRecoveryPractice.css';

type Scenario = { backup: string; restore: string; tempting: string; correction: string; retest: string; alternativeFeedback?: string };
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
  'PC-106': { backup: '保存驱动版本、渲染超时事件和复测基线', restore: '回滚到已知稳定版 55.2.1 并重建图形配置', tempting: '重新安装预览版 56.0-beta', correction: 'GPU 温度与供电正常；预览驱动再次触发兼容渲染回退。', retest: '保留原显卡和画质，运行同一 seed 游戏负载，复测硬件加速与帧率', alternativeFeedback: '该预览版已经与渲染超时时间吻合。重复安装会保留同一故障路径；先回滚到已知稳定驱动，显卡硬件保持不变。' },
  'PC-107': { backup: '保存系统卷标、BCD 启动项和当前 UEFI 启动顺序', restore: '在虚拟恢复环境核对系统卷后重建 BCD 启动配置', tempting: '重置 UEFI 并更换 NVMe 系统盘', correction: 'POST 已通过且固件能识别健康系统盘；故障是系统引导项引用了不存在的卷标。', retest: '保留原系统盘与启动顺序，复测同一启动链是否进入系统', alternativeFeedback: '重置已正常的 UEFI 或更换健康磁盘不会修正 BCD 卷标引用。先保留基线，在虚拟恢复环境核对卷标并重建启动项。' },
  'PC-109': { backup: '先保存教学存档并记录卷挂载状态、空间和设备健康读数', restore: '在虚拟恢复环境检查并修复文件系统元数据，再恢复读写挂载', tempting: '只删除文件腾出更多空间', correction: '卷仍有 120 GB 空余；元数据异常触发只读保护，清理空间无法恢复写入。', retest: '保持同一游戏与存档写入任务，复测写入状态及存储活动', alternativeFeedback: '空间充足，问题来自文件系统元数据不一致。单纯删文件不能解除只读挂载；先备份教学存档，再按恢复日志检查和修复。' },
  'PC-162': { backup: '保存 USB 驱动签名/版本、DPC 队列、链路状态和帧率基线', restore: '回退到签名稳定版 3.8.4 并重建设备过滤器', tempting: '拆机更换正常的 USB 线缆', correction: '设备链路稳定且无重枚举，异常来自更新后的驱动处理队列。', retest: '保留采集设备与线缆，运行相同外设和游戏负载，复测 DPC 队列与帧率', alternativeFeedback: 'USB 链路与重试率正常，换线会扩大维修范围，却不会改变驱动 DPC 延迟。保留线缆，回退签名稳定版后再复测。' },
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
  'PC-106': 'c3a373e9b53f162c41eed58da6b1822bdb014e1e26b6713da5cfb8e1de93da3d',
  'PC-107': '0a74efc9c3e4fb73eaa686ee1cf22610e483a18f890ca1fab52e917b3d93e568',
  'PC-109': 'c8caa035927e7dff361deb56b54b40bf8329ff858b047885158634a07de78c0b',
  'PC-162': '9c69f3ddfcf38aae058ea128fa202ec934565d9ff07b71a158369fbfb90e3def',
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
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'hidden' | 'retryable-error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [verifiedRecordKey, setVerifiedRecordKey] = useState<string | null>(null);
  const requestId = useRef(0);
  const version = record.contentVersion;
  const recordKey = JSON.stringify(record);
  const activeRecordKey = useRef(recordKey);
  activeRecordKey.current = recordKey;
  useEffect(() => {
    requestId.current += 1;
    setStatus('idle');
    setStatusMessage('');
    setVerifiedRecordKey(null);
    return () => { requestId.current += 1; };
  }, [recordKey]);
  if (!version || !scenarios[record.caseId] || !reviewedSignatures[record.caseId]) return null;
  async function open() {
    if (!version) return;
    const currentRequest = ++requestId.current;
    const requestedRecordKey = recordKey;
    setStatus('loading');
    setStatusMessage('');
    let loaded: Awaited<ReturnType<typeof import('../content/clinic-case-catalog').fetchClinicCaseAtVersion>>;
    try {
      const { fetchClinicCaseAtVersion } = await import('../content/clinic-case-catalog');
      loaded = await fetchClinicCaseAtVersion(record.caseId, version);
    } catch {
      if (requestId.current === currentRequest && activeRecordKey.current === requestedRecordKey) {
        setStatus('retryable-error');
        setStatusMessage('病例版本暂时无法读取。检查连接后可重试，当前记录不会改变。');
      }
      return;
    }
    if (requestId.current !== currentRequest || activeRecordKey.current !== requestedRecordKey) return;
    if (!loaded || loaded.contentVersion !== version) {
      setVerifiedRecordKey(null);
      setStatus('hidden');
      setStatusMessage('病例版本与本条记录不一致，演练保持关闭。');
      return;
    }
    try {
      const matches = await matchesReviewedCase(loaded.gameCase, record);
      if (requestId.current !== currentRequest || activeRecordKey.current !== requestedRecordKey) return;
      if (matches) {
        setVerifiedRecordKey(requestedRecordKey);
        setStatus('ready');
      } else {
        setVerifiedRecordKey(null);
        setStatus('hidden');
        setStatusMessage('病例签名或关键依据不匹配，演练保持关闭。');
      }
    } catch {
      if (requestId.current === currentRequest && activeRecordKey.current === requestedRecordKey) {
        setVerifiedRecordKey(null);
        setStatus('retryable-error');
        setStatusMessage('暂时无法完成病例签名核对。可重试，签名确认前演练不会开放。');
      }
    }
  }
  if (status !== 'ready' || verifiedRecordKey !== recordKey) return <div className="clinic-software-recovery-gate">
    {status === 'hidden'
      ? <p role="status">{statusMessage || '版本或病例签名未匹配，软件恢复演练不可用。'}</p>
      : <>
        {statusMessage && <p role="status">{statusMessage}</p>}
        <button type="button" className="secondary-button" disabled={status === 'loading' || (status === 'ready' && verifiedRecordKey !== recordKey)} onClick={() => void open()}>
          {status === 'loading' ? '正在核对病例版本…' : status === 'retryable-error' ? '重试版本核对' : status === 'ready' ? '正在切换病例核对…' : '核对版本并打开软件恢复演练'}
        </button>
      </>}
  </div>;
  return <RecoveryWorkstation record={record} />;
}

type ReadingKey = 'dnsResolutionMs' | 'osCpuPerformanceLimitPercent' | 'storageDriverReadCapacityMbps' |
  'bootStatus' | 'cpuTemperature' | 'cpuThrottle' | 'cpuUtilization' | 'fps' | 'memoryCommitLimitGb' |
  'gpuUtilization' | 'storageActivity' | 'processSchedulerQueueDelayMs';
const readingKeys: Record<string, Array<{ key: ReadingKey; label: string; unit?: string }>> = {
  'PC-118': [{ key: 'dnsResolutionMs', label: '域名解析耗时', unit: 'ms' }],
  'PC-119': [{ key: 'osCpuPerformanceLimitPercent', label: 'CPU 策略上限', unit: '%' }, { key: 'fps', label: '帧率', unit: 'FPS' }],
  'PC-124': [{ key: 'storageDriverReadCapacityMbps', label: '驱动读取上限', unit: 'MB/s' }],
  'PC-147': [{ key: 'bootStatus', label: '启动状态' }],
  'PC-151': [{ key: 'cpuTemperature', label: 'CPU 温度', unit: '°C' }, { key: 'cpuThrottle', label: 'CPU 降频', unit: '%' }],
  'PC-153': [{ key: 'cpuUtilization', label: 'CPU 占用', unit: '%' }, { key: 'fps', label: '帧率', unit: 'FPS' }],
  'PC-154': [{ key: 'memoryCommitLimitGb', label: '提交上限', unit: 'GB' }],
  'PC-161': [{ key: 'bootStatus', label: '启动状态' }],
  'PC-164': [{ key: 'bootStatus', label: '启动状态' }],
  'PC-106': [{ key: 'fps', label: '游戏帧率', unit: 'FPS' }, { key: 'gpuUtilization', label: 'GPU 占用', unit: '%' }],
  'PC-107': [{ key: 'bootStatus', label: '启动状态' }],
  'PC-109': [{ key: 'storageActivity', label: '存储活动', unit: '%' }],
  'PC-162': [{ key: 'fps', label: '游戏帧率', unit: 'FPS' }, { key: 'processSchedulerQueueDelayMs', label: '驱动/任务队列延迟', unit: 'ms' }],
};

function readingValue(metrics: SimulationMetrics, key: ReadingKey, unit?: string) {
  const value = metrics[key];
  return value === undefined ? '无记录' : `${value}${unit ? ' ' + unit : ''}`;
}

type Change = 'approved' | 'alternative';
type StationState = {
  snapshot: { metrics: SimulationMetrics } | null;
  preview: Change | null;
  applied: Change | null;
  result: 'unverified' | 'restored' | 'failed';
  notice: string;
};
const initialStation: StationState = {
  snapshot: null, preview: null, applied: null, result: 'unverified', notice: '先保存本案恢复依据，建立只读基线。',
};

function RecoveryWorkstation({ record }: { record: ClinicCaseRecord }) {
  const [station, setStation] = useState<StationState>(initialStation);
  const scenario = scenarios[record.caseId];
  const readings = readingKeys[record.caseId] ?? [];
  if (!scenario) return null;
  function rollback() {
    setStation(current => ({ ...current, preview: null, applied: null, result: 'unverified',
      notice: '已回到保存的模拟基线。可以预览另一项变更。' }));
  }
  function preview(change: Change) {
    setStation(current => ({ ...current, preview: change, result: 'unverified',
      notice: change === 'alternative'
        ? scenario.alternativeFeedback ?? '该选项与已记录证据不匹配，当前只是预览，尚未改变模拟状态。'
        : '仅预览本案对应的最小范围变更，当前模拟状态尚未改变。' }));
  }
  function apply() {
    setStation(current => !current.snapshot || !current.preview || current.applied ? current : ({
      ...current, applied: current.preview, preview: null, result: 'unverified',
      notice: '模拟变更已应用。保持原工况，进行单变量复测。',
    }));
  }
  function retest() {
    setStation(current => !current.applied ? current : ({
      ...current, result: current.applied === 'approved' ? 'restored' : 'failed',
      notice: current.applied === 'approved' ? '复测与本案恢复记录一致。' : `复测未确认恢复。 ${scenario.correction} 请先回退到快照。`,
    }));
  }
  return <details className="clinic-software-practice">
    <summary>软件恢复台 · 快照、变更与复测</summary>
    <p>结案后的独立模拟台。所有操作只改变本次演练状态，读数来自本案记录。不会修改真实系统、病例评级或存档。</p>
    <div className="clinic-recovery-grid">
      <section>
        <h3>01 · 恢复快照</h3>
        <p>{station.snapshot ? '✓ 基线已保存于演练台' : '尚未建立基线'}</p>
        <p>{scenario.backup}</p>
        {!station.snapshot && <button type="button" onClick={() => setStation(current => ({
          ...current, snapshot: { metrics: { ...record.metrics.before } }, notice: '快照已建立。现在可以预览单项变更。',
        }))}>保存模拟快照</button>}
      </section>
      <section>
        <h3>02 · 变更工作区</h3>
        <p>当前状态 · {station.applied ? station.applied === 'approved' ? scenario.restore : scenario.tempting : '原始基线'}</p>
        {station.snapshot && !station.applied && <div className="clinic-software-options" role="group" aria-label="选择变更预览">
          <button type="button" aria-pressed={station.preview === 'approved'} onClick={() => preview('approved')}>{scenario.restore}</button>
          <button type="button" aria-pressed={station.preview === 'alternative'} onClick={() => preview('alternative')}>{scenario.tempting}</button>
        </div>}
        {station.preview && <div className="clinic-recovery-preview">
          <strong>变更预览</strong>
          <p>基线 → {station.preview === 'approved' ? scenario.restore : scenario.tempting}</p>
          <p>{station.preview === 'approved' ? '仅实施本案对应的单项恢复。' : scenario.alternativeFeedback ?? '此操作可能引入额外风险或无法解决已定位的问题。'}</p>
          <button type="button" onClick={apply}>应用模拟变更</button>
          <button type="button" onClick={() => setStation(current => ({ ...current, preview: null, notice: '已取消预览。' }))}>取消预览</button>
        </div>}
        {station.applied && <button type="button" onClick={rollback}>回退到快照</button>}
      </section>
      <section>
        <h3>03 · 同工况复测</h3>
        <p>{scenario.retest}</p>
        <dl className="clinic-recovery-readings">
          {readings.map(({ key, label, unit }) => <div key={key}>
            <dt>{label}</dt>
            <dd>基线 {readingValue(station.snapshot?.metrics ?? record.metrics.before, key, unit)} · {station.result === 'restored'
              ? '恢复记录 ' + readingValue(record.metrics.after, key, unit) : '等待有效复测'}</dd>
          </div>)}
        </dl>
        <button type="button" disabled={!station.applied || station.result !== 'unverified'} onClick={retest}>保持原工况复测</button>
        {station.result === 'failed' && <p>未确认恢复，请回退后重新选择。</p>}
        {station.result === 'restored' && <p>✓ 已与本案恢复记录对照。{scenario.correction}</p>}
      </section>
    </div>
    <p className="clinic-recovery-notice" role="status">{station.notice}</p>
    {station.snapshot && <button type="button" onClick={() => setStation(initialStation)}>重新开始演练</button>}
  </details>;
}
