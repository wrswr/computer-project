import { useEffect, useRef, useState } from 'react';
import type { GameCase } from '../game/types';
import {
  chooseClinicMiniBlindCase,
  CLINIC_MINI_BLIND_CASE_IDS,
  CLINIC_MINI_BLIND_DIAGNOSES,
  CLINIC_MINI_BLIND_REPAIRS,
  readClinicMiniBlindEvidence,
  scoreClinicMiniBlindDuel,
  type ClinicMiniBlindContent,
  type ClinicMiniBlindEvidenceId,
} from '../game/clinic-blind-duel';
import type { LoadedClinicCase } from '../content/clinic-case-catalog';
import './ClinicMiniPcBlindDuel.css';

type BlindPhase = 'intro' | 'scan' | 'diagnose' | 'repair' | 'result';
type BlindRun = {
  cases: ClinicMiniBlindContent[];
  selected: ClinicMiniBlindContent | null;
  phase: BlindPhase;
  evidence: Partial<Record<ClinicMiniBlindEvidenceId, string>>;
  wrongDiagnoses: number;
  irrelevantRepairs: number;
  firstDiagnosisCorrect: boolean | null;
  score: number | null;
  feedback: string;
};

const genericSymptom = '12 L 迷你主机玩游戏十几分钟后温度上升、保护性降频，帧率随之下降。';
const evidenceChoices: Array<{ id: ClinicMiniBlindEvidenceId; label: string; sublabel: string }> = [
  { id: 'clearance', label: '检查进风与排风净空', sublabel: '观察外部风道有没有被遮挡' },
  { id: 'blower', label: '读取低矮鼓风机转速', sublabel: '对照实际 RPM 和训练额定响应' },
];

function formatMetric(value: number | undefined, unit: string) {
  return typeof value === 'number' ? `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value)} ${unit}` : '—';
}

function makeInitialRun(cases: ClinicMiniBlindContent[]): BlindRun {
  return { cases, selected: null, phase: 'intro', evidence: {}, wrongDiagnoses: 0, irrelevantRepairs: 0, firstDiagnosisCorrect: null, score: null, feedback: '' };
}

export function ClinicMiniPcBlindDuel({
  loadCase,
  bestScore,
  onBestScore,
}: {
  loadCase: (caseId: string) => Promise<LoadedClinicCase>;
  bestScore: number;
  onBestScore: (score: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [run, setRun] = useState<BlindRun | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
        if (focusable.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const beginLoading = async () => {
    setOpen(true);
    setLoading(true);
    setLoadError('');
    setRun(null);
    try {
      const loaded = await Promise.all(CLINIC_MINI_BLIND_CASE_IDS.map((caseId) => loadCase(caseId)));
      if (loaded[0].contentVersion !== loaded[1].contentVersion) {
        throw new Error('两份训练档案不在同一内容版本，请稍后再试。');
      }
      setRun(makeInitialRun(loaded.map(({ gameCase }) => gameCase)));
    } catch {
      setLoadError('盲测档案暂时无法载入；当前结案记录不受影响，请重新打开后再试。');
    } finally {
      setLoading(false);
    }
  };

  const selected = run?.selected ?? null;
  const currentEvidence = run?.evidence ?? {};

  const inspectEvidence = (id: ClinicMiniBlindEvidenceId) => {
    if (!run?.selected || run.evidence[id]) return;
    try {
      const reading = readClinicMiniBlindEvidence(run.selected, id);
      setRun((current) => current ? {
        ...current,
        phase: 'diagnose',
        evidence: { ...current.evidence, [id]: reading },
        feedback: `${id === 'clearance' ? '外部净空' : '风机响应'}读数已记录。结合现场信号，选择最可能的根因。`,
      } : current);
    } catch {
      setLoadError('本局缺少必要的训练读数，已安全结束盲测。');
    }
  };

  const submitDiagnosis = (diagnosis: string) => {
    if (!run?.selected) return;
    if (diagnosis === run.selected.rootCause) {
      const firstDiagnosisCorrect = run.wrongDiagnoses === 0;
      setRun((current) => current ? {
        ...current,
        phase: 'repair',
        firstDiagnosisCorrect,
        feedback: firstDiagnosisCorrect ? '首诊命中。接下来选择风险最小、与证据相符的处置。' : '根因已确认。现在按证据选择最小范围维修。',
      } : current);
      return;
    }
    const explanation = run.selected.wrongFeedback[diagnosis as keyof GameCase['wrongFeedback']];
    setRun((current) => current ? {
      ...current,
      wrongDiagnoses: current.wrongDiagnoses + 1,
      feedback: explanation ?? '这项解释与刚读到的信号不一致。可以再检查另一项证据后重选。',
    } : current);
  };

  const submitRepair = (repair: string) => {
    if (!run?.selected) return;
    if (repair === run.selected.rootCause) {
      const score = scoreClinicMiniBlindDuel({
        evidenceReads: Object.keys(run.evidence).length,
        wrongDiagnoses: run.wrongDiagnoses,
        irrelevantRepairs: run.irrelevantRepairs,
      });
      setRun((current) => current ? { ...current, phase: 'result', score, feedback: '' } : current);
      onBestScore(score);
      return;
    }
    const explanation = run.selected.wrongFeedback[repair as keyof GameCase['wrongFeedback']];
    setRun((current) => current ? {
      ...current,
      irrelevantRepairs: current.irrelevantRepairs + 1,
      feedback: explanation ?? '这个部件的现有证据正常；这次处置没有命中根因。继续选择最小必要维修。',
    } : current);
  };

  const startRound = () => {
    if (!run) return;
    try {
      const selectedCase = chooseClinicMiniBlindCase(run.cases);
      setRun((current) => current ? { ...makeInitialRun(current.cases), selected: selectedCase, phase: 'scan' } : current);
    } catch {
      setLoadError('两份迷你主机训练档案无法组成盲测。');
    }
  };

  const playAgain = () => {
    if (!run) return;
    setRun(makeInitialRun(run.cases));
  };

  return (
    <>
      <button type="button" className="clinic-mini-blind-launcher" data-testid="clinic-mini-blind-launcher" onClick={() => void beginLoading()}>
        <span className="clinic-mini-blind-emblem" aria-hidden="true">?</span>
        <span><strong>热岛盲测 · 迷你主机同症对决</strong><small>随机抽取一案，先看净空与风机信号；本机最佳 {bestScore} 分</small></span>
        <span className="clinic-mini-blind-arrow" aria-hidden="true">↗</span>
      </button>

      {open && (
        <div className="clinic-mini-blind-backdrop">
          <div className="clinic-mini-blind-dialog" role="dialog" aria-modal="true" aria-labelledby="clinic-mini-blind-title" tabIndex={-1} ref={dialogRef}>
            <header className="clinic-mini-blind-topbar">
              <span><i /> FIELD TEST / MINI-PC THERMAL DUEL</span>
              <button type="button" aria-label="关闭盲测" onClick={() => setOpen(false)}>×</button>
            </header>

            <div className="clinic-mini-blind-content">
              <div className="clinic-mini-blind-kicker">OPTIONAL REMATCH · 固定训练模型</div>
              <h2 id="clinic-mini-blind-title">热岛盲测 <em>同症 · 不同因</em></h2>

              {loading && <div className="clinic-mini-blind-loading" role="status">正在装载两份训练档案…</div>}
              {loadError && <div className="clinic-mini-blind-error" role="alert">{loadError}</div>}

              {!loading && !loadError && run?.phase === 'intro' && (
                <>
                  <p className="clinic-mini-blind-intro">两台 12 L 迷你主机都在持续负载后过热掉帧。一个问题在机箱外，一个问题在机箱内。病例名暂时封存，先用现场证据找原因。</p>
                  <div className="clinic-mini-blind-intro-stats"><span>随机抽案 <b>01 / 02</b></span><span>目标 <b>首次判对 · 少做无关维修</b></span></div>
                  <button type="button" className="clinic-mini-blind-primary" data-testid="clinic-mini-blind-start" onClick={startRound}>接收随机战情 <span>→</span></button>
                </>
              )}

              {!loading && !loadError && run?.phase !== 'intro' && run && selected && (
                <>
                  <div className="clinic-mini-blind-hud"><span>CASE / MK-01</span><b>持续负载 · 温升 · 热降频</b><span>证据 {Object.keys(currentEvidence).length}/2</span></div>
                  <p className="clinic-mini-blind-symptom">{genericSymptom}</p>

                  {(run.phase === 'scan' || run.phase === 'diagnose') && (
                    <section className="clinic-mini-blind-stage" aria-label="读取训练证据">
                      <div className="clinic-mini-blind-section-head"><span>01 / READ THE SIGNAL</span><strong>先查哪一处？</strong></div>
                      <div className="clinic-mini-blind-evidence-grid">
                        {evidenceChoices.map((choice) => (
                          <button type="button" key={choice.id} data-testid={`clinic-mini-blind-scan-${choice.id}`} className="clinic-mini-blind-evidence" disabled={Boolean(currentEvidence[choice.id])} onClick={() => inspectEvidence(choice.id)}>
                            <span>{choice.id === 'clearance' ? 'AIRFLOW' : 'RPM SENSOR'}</span><strong>{choice.label}</strong><small>{currentEvidence[choice.id] ?? choice.sublabel}</small>
                            {currentEvidence[choice.id] && <i>已读取</i>}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {run.phase === 'diagnose' && (
                    <section className="clinic-mini-blind-stage" aria-label="选择根因">
                      <div className="clinic-mini-blind-section-head"><span>02 / CALL THE CAUSE</span><strong>哪条故障链符合读数？</strong></div>
                      <div className="clinic-mini-blind-choice-grid">
                        {CLINIC_MINI_BLIND_DIAGNOSES.map((choice) => (
                          <button type="button" key={choice.id} data-testid={`clinic-mini-blind-diagnose-${choice.id}`} onClick={() => submitDiagnosis(choice.id)}>{choice.label}</button>
                        ))}
                      </div>
                    </section>
                  )}

                  {run.phase === 'repair' && (
                    <section className="clinic-mini-blind-stage" aria-label="选择维修方案">
                      <div className="clinic-mini-blind-section-head"><span>03 / MINIMUM REPAIR</span><strong>避免误换健康部件</strong></div>
                      <div className="clinic-mini-blind-choice-grid">
                        {CLINIC_MINI_BLIND_REPAIRS.map((choice) => (
                          <button type="button" key={choice.id} data-testid={`clinic-mini-blind-repair-${choice.id}`} onClick={() => submitRepair(choice.id)}>{choice.label}</button>
                        ))}
                      </div>
                    </section>
                  )}

                  {run.feedback && <p className="clinic-mini-blind-feedback" role="status">{run.feedback}</p>}

                  {run.phase === 'result' && (
                    <section className="clinic-mini-blind-results" aria-label="盲测结算">
                      <div className="clinic-mini-blind-score"><div><span>盲测得分</span><strong>{run.score} <small>/ 100</small></strong></div><b>{run.firstDiagnosisCorrect ? '首诊命中' : '复核后命中'}</b></div>
                      <p className="clinic-mini-blind-revealed-case">本局抽中：<strong>{selected.id} · {selected.name}</strong><span>根因 · {selected.rootCause === 'case' ? '外部净空不足 / 热空气回流' : '内部鼓风机 / 转速与风量不足'}</span></p>
                      <p>误判 {run.wrongDiagnoses} 次 · 无关处置 {run.irrelevantRepairs} 次 · 读取证据 {Object.keys(run.evidence).length} 项</p>
                      <h3>双案复盘 · 证据决定先查位置还是风机</h3>
                      <div className="clinic-mini-blind-comparison">
                        {CLINIC_MINI_BLIND_CASE_IDS.map((caseId) => {
                          const item = run.cases.find((candidate) => candidate.id === caseId);
                          if (!item) return null;
                          const rootLabel = item.rootCause === 'case' ? '外部净空 / 热空气回流' : '内部鼓风机 / 转速不足';
                          return <article key={caseId}>
                            <span>{item.id} · {item.name}</span>
                            <strong>{rootLabel}</strong>
                            <small>净空 · {item.partReadings.case?.initial ?? '无记录'}</small>
                            <small>风机 · {item.partReadings.fan?.initial ?? '无记录'}</small>
                            <small>固定负载 FPS · {formatMetric(item.initialMetrics.fps, '→')} {formatMetric(item.repairedMetrics.fps, 'FPS')}</small>
                            <small>低风险处置 · {item.repair.title}</small>
                          </article>;
                        })}
                      </div>
                      <small className="clinic-mini-blind-model-note">数值是固定 seed 的教学模型，比较故障因果，不代表实体硬件跑分。</small>
                      <div className="clinic-mini-blind-result-actions">
                        <button type="button" className="clinic-mini-blind-primary" data-testid="clinic-mini-blind-again" onClick={playAgain}>再开一局 <span>↻</span></button>
                        <button type="button" className="clinic-mini-blind-secondary" onClick={() => setOpen(false)}>返回结案档案</button>
                      </div>
                    </section>
                  )}
                </>
              )}

              {!loading && !loadError && run?.phase === 'intro' && bestScore > 0 && <p className="clinic-mini-blind-best">当前本机最佳：{bestScore} 分</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
