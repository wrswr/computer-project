import { useEffect, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { createPortal } from 'react-dom';
import { ApiError, getPublicMatchReplay, type PublicMatchReplayResponse } from '../storage/cloud-progress';
import { createImportedOnlineReplay, type ImportedOnlineReplay, type PublicReplayMode } from '../game/public-match-replay';
import { asReplayRecord, importedReplayTitle, MAX_PUBLIC_REPLAY_ROWS, publicBuildReplayMetrics, publicReplayModeLabels, publicReplayRows } from './public-replay-format';

const short = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';

export function PublicReplayDialog({
  matchId,
  mode,
  nickname,
  rank,
  score,
  alreadyImported = false,
  onSaveReplay,
  onClose,
}: {
  matchId: string;
  mode?: string;
  nickname?: string;
  rank?: number | null;
  score?: number | null;
  alreadyImported?: boolean;
  onSaveReplay?: (replay: ImportedOnlineReplay) => Promise<void> | void;
  onClose: () => void;
}) {
  const [loadResult, setLoadResult] = useState<{
    matchId: string;
    attempt: number;
    response?: PublicMatchReplayResponse;
    error?: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const dialogRef = useDialogFocus(true, onClose);
  useEffect(() => {
    let active = true;
    void getPublicMatchReplay(matchId).then((result) => {
      if (active) setLoadResult({ matchId, attempt, response: result });
    }).catch((error: unknown) => {
      const message = error instanceof ApiError && error.status === 404 ? '没有找到公开战报，请核对对局编号。'
        : error instanceof ApiError && error.status === 409 ? '这份战报未通过服务器复算，无法归档。' : '战报暂时无法读取，请重试。';
      if (active) setLoadResult({ matchId, attempt, error: message });
    });
    return () => { active = false; };
  }, [attempt, matchId]);
  const currentResult = loadResult?.matchId === matchId && loadResult.attempt === attempt ? loadResult : null;
  const response = currentResult?.response ?? null;
  const error = currentResult?.error ?? '';
  const envelope = response?.replayEnvelope;
  const rows = envelope ? publicReplayRows(envelope.mode ?? mode ?? '', envelope.payload, { includeBuildMetrics: false }) : [];
  const onlineMode = envelope?.mode as PublicReplayMode | undefined;
  const modeName = (onlineMode && publicReplayModeLabels[onlineMode]) ?? '竞技战报';
  const matchResult = asReplayRecord(envelope?.payload.result_json);
  const multiplayerScore = asReplayRecord(matchResult?.finalScores);
  const displayedScore = envelope?.score ?? score;
  const title = envelope && onlineMode === 'build' ? importedReplayTitle('build', envelope.payload) : modeName;
  const buildMetrics = onlineMode === 'build' ? publicBuildReplayMetrics(envelope?.payload) : [];

  async function saveReplay() {
    if (!response || !onSaveReplay || saving) return;
    const replay = createImportedOnlineReplay(matchId, response, { nickname: nickname ?? '公开战报', rank: rank ?? null, score: score ?? null });
    if (!replay) {
      setSaveMessage('这份战报的字段或大小不符合本机归档上限。');
      return;
    }
    setSaving(true);
    setSaveMessage('');
    try {
      await onSaveReplay(replay);
      setSaveMessage('已保存到本机回放库。');
    } catch (saveError) {
      setSaveMessage(saveError instanceof Error ? saveError.message : '保存失败，请检查浏览器存储空间。');
    } finally {
      setSaving(false);
    }
  }

  return createPortal((
    <div className="public-replay-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} tabIndex={-1} className="public-replay-dialog" role="dialog" aria-modal="true" aria-labelledby="public-replay-title">
        <header className="public-replay-header">
          <div><span>{rank != null ? `公开战报 · 排名 #${rank}` : '公开战报'}</span><h2 id="public-replay-title">{nickname ? `${nickname} · ` : ''}{title}</h2></div>
          <button type="button" onClick={onClose} aria-label="关闭战报">×</button>
        </header>
        {response ? (
          <>
            <div className="public-replay-facts">
              <span><small>成绩</small><strong>{displayedScore != null ? `${displayedScore} 分` : multiplayerScore ? `${short(multiplayerScore['1'])}:${short(multiplayerScore['2'])}` : '—'}</strong></span>
              <span><small>规则版本</small><code>{envelope?.rulesVersion}</code></span>
              <span><small>内容版本</small><code>{envelope?.contentVersion ?? '内置规则'}</code></span>
              {onlineMode !== 'build' && envelope?.seed != null && <span><small>Seed</small><code>{envelope.seed}</code></span>}
              <span className={response.verification.valid ? 'public-replay-verified' : 'public-replay-unverified'}><small>复算</small><strong>{response.verification.valid ? '✓ 通过' : '失败'}</strong></span>
              {buildMetrics.map(({ label, value }) => <span key={label}><small>{label}</small><strong>{value}</strong></span>)}
            </div>
            <div className="public-replay-timeline">
              <div><strong>{onlineMode === 'build' ? '原装机配置' : '行动与结果'}</strong><span>{rows.length} 条记录</span></div>
              {rows.length ? <ol>{rows.map((row, index) => <li key={`${index}-${row}`}>{row}</li>)}</ol> : <p>该局没有可显示的逐条行动记录。</p>}
              {rows.length === MAX_PUBLIC_REPLAY_ROWS && <p>为保持页面流畅，此处最多展示 {MAX_PUBLIC_REPLAY_ROWS} 条记录；完整战报仍可保存到本机。</p>}
            </div>
            <footer className="public-replay-proof">
              <span>终局摘要 · {envelope?.fingerprintAlgorithm}</span>
              <code title={envelope?.finalFingerprint}>{envelope?.finalFingerprint.slice(0, 36)}…</code>
              <code>对局编号 {matchId}</code>
              <time>{envelope ? new Date(envelope.recordedAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</time>
            </footer>
            {response.verification.valid && <div className="public-replay-import-actions">
              {alreadyImported ? <span>已收录在本机回放库</span> : onSaveReplay && <button type="button" className="secondary-button" disabled={saving} onClick={() => void saveReplay()}>{saving ? '正在保存…' : '保存到本机回放库'}</button>}
              {saveMessage && <span role="status">{saveMessage}</span>}
            </div>}
          </>
        ) : error ? (
          <div className="public-replay-state" role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>重试读取</button></div>
        ) : <div className="public-replay-state" role="status">正在复核公开战报…</div>}
      </section>
    </div>
  ), document.body);
}
