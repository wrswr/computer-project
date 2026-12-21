import { useMemo, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { getPublicMatchReplay } from '../storage/cloud-progress';
import { PublicReplayDialog } from './PublicReplayDialog';
import { importedReplayTitle, MAX_PUBLIC_REPLAY_ROWS, publicReplayRows } from './public-replay-format';
import { isPublicMatchReplayId, type ImportedOnlineReplay } from '../game/public-match-replay';
import {
  normalizeReplayEnvelope,
  type ReplayEnvelope,
  type ReplayLibrary,
  type ReplayMode,
} from '../game/replay-envelope';
import './ReplayLibraryPanel.css';

type ReplayLibraryPanelProps = {
  open: boolean;
  library: ReplayLibrary;
  onlineReplays: ImportedOnlineReplay[];
  storageError: string;
  onRemoveOnlineReplay: (matchId: string) => Promise<void>;
  onSaveOnlineReplay: (replay: ImportedOnlineReplay) => Promise<void>;
  onClose: () => void;
  onOpenMode: (mode: ReplayMode, envelope: ReplayEnvelope) => void;
};

const modeLabels: Record<ReplayMode, string> = {
  adventure: '冒险突围',
  'tower-defense': '硬件防线',
  'precision-arena': '精准竞技',
  'free-lab': '自由实验室',
};

const modeOrder: ReplayMode[] = ['adventure', 'tower-defense', 'precision-arena', 'free-lab'];

function replayTitle(envelope: ReplayEnvelope): string {
  if (envelope.verificationMode === 'unsupported-display-only') {
    return `${modeLabels[envelope.mode]} · 历史战报`;
  }
  switch (envelope.mode) {
    case 'adventure':
      return envelope.payload.missionSnapshot?.name ?? `${envelope.payload.missionId} 战区`;
    case 'tower-defense':
      return envelope.payload.release?.challenge.title ?? '硬件防线 · 最佳战局';
    case 'precision-arena':
      return envelope.payload.challenge.scenarioSnapshot?.title ?? envelope.payload.challenge.scenarioId;
    case 'free-lab':
      return `${envelope.payload.baseline.workloadId} · A/B 实验`;
  }
}

function replaySubtitle(envelope: ReplayEnvelope): string {
  if (envelope.verificationMode === 'unsupported-display-only') {
    return `规则 ${envelope.rulesVersion} · 原始战报已保留`;
  }
  switch (envelope.mode) {
    case 'adventure':
      return `${envelope.payload.actions.length} 条行动 · ${envelope.payload.approach === 'full' ? '稳态维修' : '抢时维修'}`;
    case 'tower-defense':
      return `${envelope.payload.commands.length} 条指令 · ${envelope.payload.commands.filter(({ type }) => type === 'resolve').length} 波结算`;
    case 'precision-arena':
      return `${envelope.payload.challenge.targetPercent}% 目标 · ${envelope.payload.actions.length} 次行动 · ${envelope.payload.passed ? '挑战达成' : '未达成'}`;
    case 'free-lab':
      return `${envelope.payload.seconds} 秒固定工况 · ${envelope.payload.commands.length} 项变量调整`;
  }
}

function actionRows(envelope: ReplayEnvelope): string[] {
  if (envelope.verificationMode === 'unsupported-display-only') {
    const rawPayload = envelope.payload;
    const actions = Array.isArray(rawPayload.actions) ? rawPayload.actions
      : Array.isArray(rawPayload.commands) ? rawPayload.commands
        : Array.isArray(rawPayload.rounds) ? rawPayload.rounds : null;
    if (!actions) return [`保存字段：${Object.keys(rawPayload).slice(0, 24).join('、') || '无'}`];
    return actions.slice(0, 200).map((action, index) => {
      let summary = '';
      try { summary = JSON.stringify(action) ?? String(action); }
      catch { summary = '[无法格式化的原始行动]'; }
      return `${String(index + 1).padStart(2, '0')} · ${summary.slice(0, 300)}`;
    });
  }
  switch (envelope.mode) {
    case 'adventure':
      return envelope.payload.actions.map((action) => {
        const label = action.kind === 'move' ? `无人机移动至 ${action.x.toFixed(2)}, ${action.z.toFixed(2)}`
          : action.kind === 'scan' ? `扫描 ${action.component} · ${action.reading}`
            : action.kind === 'lock' ? `锁定判断：${action.target}`
              : action.kind === 'observation' ? `验证根因：${action.cause}${action.correct ? ' ✓' : ' ×'}`
                : `维修方案：${action.approach === 'full' ? '稳态修复' : '抢时补丁'}`;
        return `T${action.atTick} · ${label}`;
      });
    case 'tower-defense':
      return envelope.payload.commands.map((command, index) => {
        const label = command.type === 'resolve' ? '结算一波压力'
          : command.type === 'deploy' ? `机位 ${command.slot + 1} 部署 ${command.lane}`
            : command.action.type === 'upgrade' ? `机位 ${command.slot + 1} 升级`
              : `机位 ${command.slot + 1} 更换为 ${command.action.lane}`;
        return `${String(index + 1).padStart(2, '0')} · ${label}`;
      });
    case 'precision-arena':
      return envelope.payload.actions.map(({ atTick, command }, index) => {
        const label = command.type === 'inspect' ? `扫描 ${command.component}`
          : command.type === 'repair-component' ? `维修 ${command.component}`
            : command.type === 'set-variable' ? `调整 ${command.variable} → ${command.value}`
              : command.type;
        return `行动 ${index + 1} · T${atTick} · ${label}`;
      });
    case 'free-lab':
      return envelope.payload.commands.map((command, index) => {
        const label = command.type === 'set-variable' ? `${command.variable} → ${command.value}`
          : command.type === 'set-cpu-cache' ? `CPU 缓存模型 · ${command.enabled ? '开启' : '关闭'} · ${command.cacheCapacityMb} MB`
            : command.type === 'set-process-scheduler' ? `后台任务优先级 → ${command.backgroundPriority}`
              : command.type === 'set-paging-file' ? `分页文件 → ${command.mode} ${command.capacityGb} GB`
                : command.type === 'repair-component' ? `修复 ${command.component}`
                  : command.type === 'degrade-component' ? `${command.component} 健康度 -${command.amount}%`
                    : `执行 ${command.type}`;
        return `${String(index + 1).padStart(2, '0')} · ${label}`;
      });
  }
}

function exportReplay(envelope: ReplayEnvelope) {
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const name = `pc-world-${envelope.mode}-${envelope.rulesVersion}-${envelope.recordedAt}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  link.href = href;
  link.download = `${name}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 0);
}

function ReplayCard({
  envelope,
  expanded,
  verification,
  onExpand,
  onVerify,
  onOpen,
}: {
  envelope: ReplayEnvelope;
  expanded: boolean;
  verification: string;
  onExpand: () => void;
  onVerify: () => void;
  onOpen: () => void;
}) {
  const rows = actionRows(envelope);
  const displayOnly = envelope.verificationMode !== 'deterministic';
  const unsupported = envelope.verificationMode === 'unsupported-display-only';
  return (
    <article className={'replay-library-card' + (expanded ? ' replay-library-card-expanded' : '')}>
      <div className="replay-library-card-rail"><span>{modeLabels[envelope.mode]}</span><i /></div>
      <div className="replay-library-card-main">
        <div className="replay-library-card-heading">
          <div><h3>{replayTitle(envelope)}</h3><p>{replaySubtitle(envelope)}</p></div>
          <strong className={displayOnly ? 'replay-library-badge replay-library-badge-legacy' : 'replay-library-badge'}>
            {unsupported ? '规则待兼容' : displayOnly ? '旧版记录' : envelope.score === null ? 'A/B 对照' : `${envelope.score} 分`}
          </strong>
        </div>
        <div className="replay-library-meta">
          <span><small>规则</small><code>{envelope.rulesVersion}</code></span>
          <span><small>内容</small><code>{envelope.contentVersion ?? '内置内容'}</code></span>
          {envelope.seed !== null && <span><small>Seed</small><code>{envelope.seed}</code></span>}
          <span><small>记录时间</small><time>{new Date(envelope.recordedAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}</time></span>
        </div>
        {expanded && (
          <div className="replay-library-detail">
            <div className="replay-library-fingerprints">
              <span><small>开局指纹</small><code>{envelope.initialFingerprint.slice(0, 28)}…</code></span>
              <span><small>终局指纹</small><code>{envelope.finalFingerprint.slice(0, 28)}…</code></span>
            </div>
            <div className="replay-library-action-log">
              <div className="replay-library-action-heading"><strong>行动记录</strong><span>{rows.length || (unsupported ? '仅保存摘要' : '无配置变更')}</span></div>
              {rows.length > 0 ? <ol>{rows.map((row, index) => <li key={`${index}-${row}`}>{row}</li>)}</ol>
                : <p>{unsupported ? '此规则版本没有可识别的行动列表；导出原始战报可查看未解析字段。' : envelope.mode === 'free-lab' ? '本局没有配置命令；结果来自同一初始状态下的固定时长对照。' : '本局没有独立操作列表，摘要和原始载荷仍已保存。'}</p>}
            </div>
            <div className="replay-library-card-actions">
              {!displayOnly && <button type="button" className="replay-library-verify" onClick={onVerify}>重新复算</button>}
              {!displayOnly && <button type="button" className="replay-library-open" onClick={onOpen}>在玩法中回看 <span>→</span></button>}
              {displayOnly && <button type="button" onClick={() => exportReplay(envelope)}>导出原始战报 JSON</button>}
              {verification && <span role="status" className={verification.startsWith('复算通过') ? 'replay-library-verified' : 'replay-library-verification-error'}>{verification}</span>}
            </div>
            {unsupported && <p className="replay-library-legacy-note">当前客户端没有规则 {envelope.rulesVersion} 的执行器。记录和原始载荷已保留，不会用当前规则重算；可导出后交由兼容版本处理。</p>}
            {envelope.verificationMode === 'legacy-display-only' && <p className="replay-library-legacy-note">此旧记录没有可验证的玩法规则版本。原始行动仍保留供查看，但不会伪装成当前规则下可复算的成绩。</p>}
          </div>
        )}
      </div>
      <button type="button" className="replay-library-expand" onClick={onExpand} aria-expanded={expanded} aria-label={expanded ? '收起回放详情' : '展开回放详情'}>
        {expanded ? '收起' : '详情'} <span>{expanded ? '⌃' : '⌄'}</span>
      </button>
    </article>
  );
}

function ImportedReplayCard({
  replay,
  expanded,
  verification,
  verifying,
  onExpand,
  onVerify,
  onOpen,
  onRemove,
}: {
  replay: ImportedOnlineReplay;
  expanded: boolean;
  verification: string;
  verifying: boolean;
  onExpand: () => void;
  onVerify: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const rows = publicReplayRows(replay.mode, replay.payload);
  return (
    <article className="replay-library-card replay-library-card-online">
      <div className="replay-library-card-rail"><span>服务器验分</span><i /></div>
      <div className="replay-library-card-main">
        <div className="replay-library-card-heading">
          <div><h3>{importedReplayTitle(replay.mode, replay.payload)}</h3><p>{replay.rank === null ? '已从公开战报保存' : `${replay.playerNickname} · 排名 #${replay.rank} · 已从公开榜单保存`}</p></div>
          {replay.leaderboardScore !== null && <strong className="replay-library-badge">{replay.leaderboardScore} 分</strong>}
        </div>
        <div className="replay-library-meta">
          <span><small>规则</small><code>{replay.rulesVersion}</code></span>
          <span><small>内容</small><code>{replay.contentVersion ?? '内置内容'}</code></span>
          {replay.mode !== 'build' && replay.seed !== null && <span><small>Seed</small><code>{replay.seed}</code></span>}
          <span><small>对局</small><code title={replay.matchId}>{replay.matchId.slice(0, 13)}…</code></span>
          <span><small>归档</small><time>{new Date(replay.importedAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}</time></span>
        </div>
        {expanded && <div className="replay-library-detail">
          <div className="replay-library-fingerprints">
            <span><small>开局摘要</small><code>{replay.initialFingerprint.slice(0, 28)}…</code></span>
            <span><small>终局摘要</small><code>{replay.finalFingerprint.slice(0, 28)}…</code></span>
          </div>
          <div className="replay-library-action-log">
            <div className="replay-library-action-heading"><strong>已保存的行动与结果</strong><span>{rows.length} 条</span></div>
            {rows.length ? <ol>{rows.slice(0, 200).map((row, index) => <li key={`${index}-${row}`}>{row}</li>)}</ol> : <p>此局保存了完整战报载荷，但没有独立行动列表。</p>}
            {rows.length === MAX_PUBLIC_REPLAY_ROWS && <p>为保持界面流畅，此处最多显示前 {MAX_PUBLIC_REPLAY_ROWS} 条；完整战报仍保存在本机。</p>}
          </div>
          <p className="replay-library-legacy-note">导入时服务器复算通过。在线复核会再次请求服务器；本机归档保存了完整战报载荷，供离线查看。</p>
          <div className="replay-library-card-actions">
            <button type="button" onClick={onVerify} disabled={verifying}>{verifying ? '正在复核…' : '向服务器复核'}</button>
            <button type="button" className="replay-library-open" onClick={onOpen}>完整战报 <span>→</span></button>
            <button type="button" onClick={onRemove}>从本机移除</button>
            {verification && <span role="status" className={verification.startsWith('复算通过') ? 'replay-library-verified' : 'replay-library-verification-error'}>{verification}</span>}
          </div>
        </div>}
      </div>
      <button type="button" className="replay-library-expand" onClick={onExpand} aria-expanded={expanded} aria-label={expanded ? '收起线上战报详情' : '展开线上战报详情'}>
        {expanded ? '收起' : '详情'} <span>{expanded ? '⌃' : '⌄'}</span>
      </button>
    </article>
  );
}

export function ReplayLibraryPanel({ open, library, onlineReplays, storageError, onRemoveOnlineReplay, onSaveOnlineReplay, onClose, onOpenMode }: ReplayLibraryPanelProps) {
  const dialogRef = useDialogFocus(open, onClose);
  const [filter, setFilter] = useState<ReplayMode | 'all' | 'online'>('all');
  const [expandedMode, setExpandedMode] = useState<ReplayMode | null>(null);
  const [expandedOnlineId, setExpandedOnlineId] = useState<string | null>(null);
  const [verificationByMode, setVerificationByMode] = useState<Partial<Record<ReplayMode, string>>>({});
  const [onlineVerification, setOnlineVerification] = useState<Record<string, string>>({});
  const [checkingOnlineId, setCheckingOnlineId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchIdInput, setMatchIdInput] = useState('');
  const [lookupError, setLookupError] = useState(false);
  const selectedOnlineReplay = onlineReplays.find((replay) => replay.matchId === selectedMatchId);
  const records = useMemo(() => modeOrder.flatMap((mode) => library[mode] ? [library[mode] as ReplayEnvelope] : []), [library]);
  const visibleRecords = filter === 'all' ? records : records.filter((record) => record.mode === filter);
  const visibleOnlineReplays = filter === 'all' || filter === 'online' ? onlineReplays : [];
  const totalRecords = records.length + onlineReplays.length;

  if (!open) return null;

  function verify(envelope: ReplayEnvelope) {
    const normalized = normalizeReplayEnvelope(envelope);
    setVerificationByMode((current) => ({
      ...current,
      [envelope.mode]: normalized ? '复算通过 · 指纹一致' : '复算失败 · 记录与当前规则不一致',
    }));
  }

  async function verifyOnline(replay: ImportedOnlineReplay) {
    setCheckingOnlineId(replay.matchId);
    setOnlineVerification((current) => ({ ...current, [replay.matchId]: '正在向服务器复核…' }));
    try {
      const response = await getPublicMatchReplay(replay.matchId);
      setOnlineVerification((current) => ({ ...current, [replay.matchId]: response.verification.valid ? '复算通过 · 服务器确认' : '复算失败 · 服务器拒绝' }));
    } catch {
      setOnlineVerification((current) => ({ ...current, [replay.matchId]: '复核失败 · 无法连接或战报已失效' }));
    } finally {
      setCheckingOnlineId((current) => current === replay.matchId ? null : current);
    }
  }

  return (
    <div className="replay-library-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} tabIndex={-1} className="replay-library-dialog" role="dialog" aria-modal="true" aria-labelledby="replay-library-title">
        <header className="replay-library-header">
          <div className="replay-library-header-art"><span>↻</span><i /><i /><i /></div>
          <div className="replay-library-title-block"><span>REPLAY VAULT · 版本化战报</span><h2 id="replay-library-title">战绩回放库</h2><p>把每次决策和终局状态留在记录里，复盘后回到战区再战。</p></div>
          <div className="replay-library-total"><strong>{totalRecords}</strong><span>条本机战报</span></div>
          <button type="button" className="replay-library-close" onClick={onClose} aria-label="关闭回放库">×</button>
        </header>
        <div className="replay-library-filters" role="group" aria-label="筛选回放模式">
          <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>全部 <span>{totalRecords}</span></button>
          <button type="button" className={filter === 'online' ? 'active' : ''} onClick={() => setFilter('online')}>线上战报 <span>{onlineReplays.length}</span></button>
          {modeOrder.map((mode) => <button type="button" key={mode} className={filter === mode ? 'active' : ''} onClick={() => setFilter(mode)}>{modeLabels[mode]} <span>{library[mode] ? '1' : '0'}</span></button>)}
        </div>
        {(filter === 'all' || filter === 'online') && <form className="replay-library-lookup" onSubmit={(event) => {
          event.preventDefault();
          const id = matchIdInput.trim().toLowerCase();
          if (!isPublicMatchReplayId(id)) { setLookupError(true); return; }
          setLookupError(false);
          setSelectedMatchId(id);
        }}>
          <label htmlFor="replay-lookup-id">查找公开战报</label>
          <input id="replay-lookup-id" value={matchIdInput} placeholder="粘贴对局编号" maxLength={80} autoComplete="off" spellCheck={false} aria-invalid={lookupError} aria-describedby={lookupError ? 'replay-lookup-error' : undefined} onChange={(event) => { setMatchIdInput(event.target.value); setLookupError(false); }} />
          <button type="submit">打开战报</button>
          {lookupError && <span id="replay-lookup-error" role="alert">请输入完整的对局编号。</span>}
        </form>}
        {storageError && <p className="replay-library-storage-error" role="alert">{storageError}</p>}
        {visibleRecords.length + visibleOnlineReplays.length > 0 ? (
          <div className="replay-library-list">
            {visibleRecords.map((envelope) => <ReplayCard
              key={envelope.mode}
              envelope={envelope}
              expanded={expandedMode === envelope.mode}
              verification={verificationByMode[envelope.mode] ?? ''}
              onExpand={() => setExpandedMode((current) => current === envelope.mode ? null : envelope.mode)}
              onVerify={() => verify(envelope)}
              onOpen={() => onOpenMode(envelope.mode, envelope)}
            />)}
            {visibleOnlineReplays.map((replay) => <ImportedReplayCard
              key={replay.matchId}
              replay={replay}
              expanded={expandedOnlineId === replay.matchId}
              verification={onlineVerification[replay.matchId] ?? ''}
              verifying={checkingOnlineId === replay.matchId}
              onExpand={() => setExpandedOnlineId((current) => current === replay.matchId ? null : replay.matchId)}
              onVerify={() => void verifyOnline(replay)}
              onOpen={() => setSelectedMatchId(replay.matchId)}
              onRemove={() => void onRemoveOnlineReplay(replay.matchId).then(() => {
                setOnlineVerification((current) => ({ ...current, [replay.matchId]: '' }));
              }).catch(() => {
                setOnlineVerification((current) => ({ ...current, [replay.matchId]: '移除失败 · 本机存储暂不可用' }));
              })}
            />)}
          </div>
        ) : (
          <div className="replay-library-empty">
            <div className="replay-library-empty-glyph">∅</div>
            <strong>{filter === 'all' ? '还没有保存的回放' : filter === 'online' ? '还没有导入线上战报' : `${modeLabels[filter]}还没有回放`}</strong>
            <p>{filter === 'all' ? '完成一次冒险、防线或精准竞技，或在自由实验室重放一次 A/B 方案；也可从账号排行榜保存已验证战报。' : filter === 'online' ? '从账号排行榜打开一份服务器验证过的战报，然后点“保存到本机回放库”。' : '完成并保存这一玩法的战报后，会出现在这里。'}</p>
            {filter !== 'all' && <button type="button" onClick={() => setFilter('all')}>查看全部模式</button>}
          </div>
        )}
        <footer className="replay-library-footer"><span><i /> 单机记录随进度云同步 · 线上战报保存在本机</span><small>旧规则记录会注明复算状态；不支持的原始战报可导出。</small></footer>
      </section>
      {selectedMatchId && <PublicReplayDialog
        key={selectedMatchId}
        matchId={selectedMatchId}
        mode={selectedOnlineReplay?.mode}
        nickname={selectedOnlineReplay?.rank != null ? selectedOnlineReplay.playerNickname : undefined}
        rank={selectedOnlineReplay?.rank}
        score={selectedOnlineReplay?.leaderboardScore}
        alreadyImported={Boolean(selectedOnlineReplay)}
        onSaveReplay={onSaveOnlineReplay}
        onClose={() => setSelectedMatchId(null)}
      />}
    </div>
  );
}
