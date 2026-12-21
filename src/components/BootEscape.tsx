import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  bootEscapeScenarioForCompletion,
  bootEscapeScenarios,
  BOOT_ESCAPE_RULES_VERSION,
  calculateBootEscapeScore,
  normalizeBootEscapeRun,
  parsePlayableBootScenario,
  restoreBootEscapeStage,
  createBootEscapeMachine,
  createBootEscapeCheckpoint,
  restoreBootEscapeCheckpoint,
  summarizeBootEscapeRoute,
  type BootEscapeAction,
  type BootEscapeCheckpoint,
  type BootEscapeCheckpointAction,
  type BootEscapeRun,
  type BootEscapeScenario,
} from '../simulation/boot-escape';
import { createComputerState, type ComputerState } from '../simulation/engine';
import { fetchLatestModeCatalog } from '../storage/content-release';
import { playGameSfx } from '../audio/game-sfx';
import { BootEscapeScene } from './BootEscapeScene';
import './BootEscape.css';

type BootEscapeProps = {
  modeNavigation?: ReactNode;
  initialScenarioId?: string;
  bestScore: number;
  completions: number;
  runs: BootEscapeRun[];
  checkpoint: BootEscapeCheckpoint | null;
  computer: ComputerState;
  onCheckpointChange: (checkpoint: BootEscapeCheckpoint | null) => void;
  onComplete: (run: BootEscapeRun) => void;
};

type Feedback = { correct: boolean; kind: 'answer' | 'hint'; phase: string; text: string };

const MAX_CHECKPOINT_INTEGRITY = 3;
const bootWorldIds = bootEscapeScenarios.map((scenario) => 'boot-' + scenario.id);

export function BootEscape({ modeNavigation, initialScenarioId, bestScore, completions, runs, checkpoint, computer, onCheckpointChange, onComplete }: BootEscapeProps) {
  const preferredScenarioId = initialScenarioId?.replace(/^boot-/, '');
  const [selectedScenarioId, setSelectedScenarioId] = useState(() =>
    preferredScenarioId ?? bootEscapeScenarioForCompletion(completions).id,
  );
  const [routePanelOpen, setRoutePanelOpen] = useState(false);
  // A rescue route owns its snapshot. Campaign changes in other modes cannot invalidate it.
  const [{ restoredCheckpoint, staleCheckpoint }] = useState(() => {
    const restored = restoreBootEscapeCheckpoint(checkpoint);
    return { restoredCheckpoint: restored, staleCheckpoint: Boolean(checkpoint && !restored) };
  });
  const [baseline] = useState(() => restoredCheckpoint
    ? createComputerState(restoredCheckpoint.sourceSeed, 'game-1080p', {
        profile: restoredCheckpoint.sourceProfile, variables: restoredCheckpoint.sourceVariables,
      })
    : computer);
  const [catalog, setCatalog] = useState<{ contentVersion: string; entries: BootEscapeScenario[] } | null>(null);
  const [pinnedRun, setPinnedRun] = useState<{ contentVersion?: string; scenario: BootEscapeScenario } | null>(() => restoredCheckpoint
    ? { ...(restoredCheckpoint.contentVersion ? { contentVersion: restoredCheckpoint.contentVersion } : {}), scenario: restoredCheckpoint.scenario }
    : null);
  const availableScenarios = catalog?.entries ?? bootEscapeScenarios;
  const selectedScenario = availableScenarios.find(({ id }) => id === selectedScenarioId);
  const activeRun = useMemo(() => pinnedRun ?? {
    scenario: selectedScenario ?? bootEscapeScenarioForCompletion(completions, availableScenarios),
    contentVersion: catalog?.contentVersion,
  }, [availableScenarios, catalog?.contentVersion, completions, pinnedRun, selectedScenario]);
  const { scenario } = activeRun;
  const [machine, setMachine] = useState(() => restoredCheckpoint?.machine ?? createBootEscapeMachine(baseline, completions + 1));
  const [stepIndex, setStepIndex] = useState(() => restoredCheckpoint?.stepIndex ?? 0);
  const [selectedStepIndex, setSelectedStepIndex] = useState(() => restoredCheckpoint?.stepIndex ?? 0);
  const [wrongAnswers, setWrongAnswers] = useState(() => restoredCheckpoint?.wrongAnswers ?? 0);
  const [checkpointMistakes, setCheckpointMistakes] = useState(() => restoredCheckpoint?.checkpointMistakes ?? 0);
  const [hintedStepIds, setHintedStepIds] = useState<string[]>(() => restoredCheckpoint?.hintedStepIds ?? []);
  const [passedStepIds, setPassedStepIds] = useState<string[]>(() => restoredCheckpoint?.passedStepIds ?? []);
  const [checkpointActions, setCheckpointActions] = useState<BootEscapeCheckpointAction[]>(() => restoredCheckpoint?.actions ?? []);
  const [actions, setActions] = useState<BootEscapeAction[]>(() => restoredCheckpoint?.actions.filter((action): action is BootEscapeAction => action.kind === 'answer' || action.kind === 'hint') ?? []);
  const [selectedOptionId, setSelectedOptionId] = useState(() => restoredCheckpoint?.selectedOptionId ?? '');
  const [feedback, setFeedback] = useState<Feedback | null>(() => restoredCheckpoint?.feedback ?? null);
  const [checkpointFailed, setCheckpointFailed] = useState(() => restoredCheckpoint?.checkpointFailed ?? false);
  const [finished, setFinished] = useState(false);
  const [replayRunId, setReplayRunId] = useState<string | null>(null);
  const [resumed, setResumed] = useState(Boolean(restoredCheckpoint));
  const lastCheckpointJson = useRef(JSON.stringify(checkpoint));
  const step = scenario.steps[stepIndex];
  const hintsUsed = hintedStepIds.length;
  const score = calculateBootEscapeScore(wrongAnswers, hintsUsed);
  const replayRun = runs.find((run) => run.id === replayRunId) ?? null;
  const replayScenario = replayRun?.scenarioSnapshot ?? bootEscapeScenarios.find((item) => item.id === replayRun?.scenarioId);
  const routeSelectionLocked = Boolean(pinnedRun || checkpointActions.length > 0 || resumed || finished || checkpointFailed);
  const inspectedStep = scenario.steps[selectedStepIndex] ?? step;
  const inspectedStepIsCurrent = selectedStepIndex === stepIndex;
  const inspectedStepIsUnlocked = selectedStepIndex <= stepIndex || finished;
  const stalledStepIndex = checkpointFailed || feedback?.kind === 'answer' && !feedback.correct ? stepIndex : null;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]);
    void fetchLatestModeCatalog('boot-escape', bootWorldIds, (document, worldId) =>
      parsePlayableBootScenario(document, worldId.slice('boot-'.length)), signal,
    ).then((release) => {
      if (release && !signal.aborted) setCatalog(release);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (staleCheckpoint) onCheckpointChange(null);
  }, [onCheckpointChange, staleCheckpoint]);

  useEffect(() => {
    const nextCheckpoint = !finished && checkpointActions.length > 0
      ? createBootEscapeCheckpoint({
        scenario: activeRun.scenario,
        ...(activeRun.contentVersion ? { contentVersion: activeRun.contentVersion } : {}),
        sourceSeed: baseline.seed,
        sourceProfile: baseline.profile,
        sourceVariables: baseline.variables,
        runNumber: completions + 1,
        actions: checkpointActions,
      })
      : null;
    const nextJson = JSON.stringify(nextCheckpoint);
    if (nextJson !== lastCheckpointJson.current) {
      lastCheckpointJson.current = nextJson;
      onCheckpointChange(nextCheckpoint);
    }
  }, [activeRun, baseline, checkpointActions, completions, finished, onCheckpointChange]);

  function chooseOption(optionId: string) {
    if (!step || finished || checkpointFailed || (feedback?.kind === 'answer' && feedback.correct)) return;
    const option = step.options.find((item) => item.id === optionId);
    if (!option) return;
    setResumed(false);
    setRoutePanelOpen(false);
    if (!pinnedRun) setPinnedRun(activeRun);
    const correct = optionId === step.correctOptionId;
    playGameSfx(correct ? 'correct' : 'blocked');
    setSelectedOptionId(optionId);
    setActions((current) => [...current, { stepId: step.id, kind: 'answer', optionId, correct }]);
    setCheckpointActions((current) => [...current, { stepId: step.id, kind: 'answer', optionId, correct }]);
    if (!correct) {
      const mistakes = checkpointMistakes + 1;
      setWrongAnswers((count) => count + 1);
      setCheckpointMistakes(mistakes);
      setFeedback({
        correct: false,
        kind: 'answer',
        phase: step.phase,
        text: mistakes >= MAX_CHECKPOINT_INTEGRITY
          ? '检查点失守！这条路径没有修复当前故障，启动链的保护余量已经耗尽。'
          : option.detail + ' 再检查一次现场证据。当前检查点还剩 ' + (MAX_CHECKPOINT_INTEGRITY - mistakes) + ' 格稳定度。',
      });
      if (mistakes >= MAX_CHECKPOINT_INTEGRITY) setCheckpointFailed(true);
      return;
    }

    setMachine((current) => restoreBootEscapeStage(current, stepIndex));
    setPassedStepIds((current) => current.includes(step.id) ? current : [...current, step.id]);
    setFeedback({ correct: true, kind: 'answer', phase: step.phase, text: step.explanation });
  }

  function useHint() {
    if (!step || finished || checkpointFailed || hintedStepIds.includes(step.id) || (feedback?.kind === 'answer' && feedback.correct)) return;
    setResumed(false);
    setRoutePanelOpen(false);
    if (!pinnedRun) setPinnedRun(activeRun);
    setHintedStepIds((current) => [...current, step.id]);
    setActions((current) => [...current, { stepId: step.id, kind: 'hint', optionId: null, correct: true }]);
    setCheckpointActions((current) => [...current, { stepId: step.id, kind: 'hint', optionId: null, correct: true }]);
    setSelectedOptionId('');
    setFeedback({ correct: true, kind: 'hint', phase: step.phase, text: step.hint });
  }

  function retryCheckpoint() {
    setResumed(false);
    if (step) setCheckpointActions((current) => [...current, { stepId: step.id, kind: 'retry', optionId: null, correct: true }]);
    setCheckpointMistakes(0);
    setSelectedOptionId('');
    setFeedback(null);
    setCheckpointFailed(false);
  }

  function advanceChain() {
    if (!step || !feedback?.correct || feedback.kind !== 'answer' || finished || checkpointFailed) return;
    setResumed(false);
    if (stepIndex + 1 < scenario.steps.length) {
      playGameSfx('repair');
      setCheckpointActions((current) => [...current, { stepId: step.id, kind: 'advance', optionId: null, correct: true }]);
      setSelectedStepIndex(stepIndex + 1);
      setStepIndex((current) => current + 1);
      setCheckpointMistakes(0);
      setSelectedOptionId('');
      setFeedback(null);
      return;
    }

    const run = normalizeBootEscapeRun({
      id: globalThis.crypto?.randomUUID?.() ?? ('boot-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)),
      rulesVersion: BOOT_ESCAPE_RULES_VERSION,
      scenarioId: scenario.id,
      ...(activeRun.contentVersion ? { contentVersion: activeRun.contentVersion, scenarioSnapshot: scenario } : {}),
      score,
      wrongAnswers,
      hintsUsed,
      actions,
      createdAt: Date.now(),
    });
    if (!run) {
      setFeedback({ correct: false, kind: 'answer', phase: step.phase, text: '本轮记录校验未通过。为了保护存档，请从当前密室重新开始。' });
      playGameSfx('blocked');
      return;
    }
    setFinished(true);
    setResumed(false);
    playGameSfx('victory');
    onComplete(run);
  }

  function restart(advanceRoute = false) {
    onCheckpointChange(null);
    lastCheckpointJson.current = 'null';
    setResumed(false);
    setPinnedRun(null);
    if (advanceRoute) setSelectedScenarioId(bootEscapeScenarioForCompletion(completions, availableScenarios).id);
    setMachine(createBootEscapeMachine(baseline, completions + 1));
    setStepIndex(0);
    setSelectedStepIndex(0);
    setWrongAnswers(0);
    setCheckpointMistakes(0);
    setHintedStepIds([]);
    setPassedStepIds([]);
    setCheckpointActions([]);
    setActions([]);
    setSelectedOptionId('');
    setFeedback(null);
    setCheckpointFailed(false);
    setFinished(false);
  }

  const title = scenario.title.split(' · ');

  return (
    <section className="boot-page" aria-labelledby="boot-title">
      <header className="boot-heading boot-heading-compact">
        <div className="boot-title-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> DEAD SIGNAL · BOOT CHAIN ESCAPE</div>
          <h1 id="boot-title">{title[0]}<span>{title[1] ? ' · ' + title[1] : ''}</span></h1>
          <p>{scenario.intro}</p>
        </div>
        {modeNavigation}
        <div className="boot-record"><span>机站记录</span><strong>{completions} 次成功启动</strong><small>最高评级 {bestScore} · 本轮 {score}</small></div>
      </header>

      <details className="boot-meta-toggle" open={routePanelOpen} onToggle={(event) => {
        if (event.currentTarget.open !== routePanelOpen) setRoutePanelOpen(event.currentTarget.open);
      }}>
        <summary>航线控制台 · {title[0]} · {staleCheckpoint ? '旧断点已清除' : resumed ? '战术状态已恢复' : checkpointActions.length ? '进度已保存' : '进度自动保存'}</summary>
        <div className="boot-meta-toggle-body">
          <div className="boot-save-status" role="status"><span>{staleCheckpoint ? '旧救援航线断点无效，已清除' : resumed ? '战术状态已恢复' : checkpointActions.length > 0 ? '本机进度已自动保存' : '本机自动保存 · 刷新后可接着排查'}</span><small>{staleCheckpoint ? '当前救援航线无法恢复，请从新航线开始。' : resumed ? '答案、提示、稳定度与当前启动节点均已复原' : '不需要手动存档'}</small></div>
          <section className="boot-route-desk" aria-label="选择救援航线">
            <div className="boot-route-heading">
              <span className="card-kicker">MISSION BOARD · 救援航线</span>
              <strong>{routeSelectionLocked ? '本轮航线已锁定' : '选择一条航线，或追逐下一枚纪录'}</strong>
            </div>
            <div className="boot-route-list">
              {availableScenarios.map((route, index) => {
                const routeRecord = summarizeBootEscapeRoute(route.id, runs);
                const active = scenario.id === route.id;
                return <button
                  className={'boot-route-option' + (active ? ' boot-route-option-active' : '')}
                  key={route.id}
                  type="button"
                  aria-pressed={active}
                  disabled={routeSelectionLocked}
                  onClick={() => { setSelectedScenarioId(route.id); setSelectedStepIndex(0); setReplayRunId(null); setRoutePanelOpen(false); }}
                >
                  <span className="boot-route-number">ROUTE {String(index + 1).padStart(2, '0')}</span>
                  <strong>{route.title.split(' · ')[0]}</strong>
                  <small>{routeRecord.recordCount ? `保留记录 ${routeRecord.recordCount} 场 · 最佳 ${routeRecord.bestScore} 分` : '尚无战绩 · 等你首破'}</small>
                  <i>{active ? '当前航线' : routeRecord.recordCount ? '可再挑战' : '新情境'}</i>
                </button>;
              })}
            </div>
          </section>
        </div>
      </details>

      <div className="boot-grid boot-grid-station">
        <main className="boot-main">
          <section className="boot-chain-card">
            <div className="lab-card-heading">
              <div><span className="card-kicker">FIELD OPERATION · 机站 07</span><h2>重启冷却站</h2></div>
              <span className={'lab-chip' + (machine.metrics.bootStatus === '就绪' ? ' boot-status-ready' : ' boot-status-fault')}>{finished ? '机站恢复' : machine.metrics.bootStatus}</span>
            </div>
            <p className="boot-story-line"><span>老算 · 离线留言</span>“别急着换零件。盯住指示灯，按启动顺序把路一段段接回来。”</p>
            <BootEscapeScene
              steps={scenario.steps}
              activeStepIndex={stepIndex}
              selectedStepIndex={selectedStepIndex}
              passedStepIds={passedStepIds}
              stalledStepIndex={stalledStepIndex}
              finished={finished}
              onSelectStep={setSelectedStepIndex}
            />
            <div className="boot-integrity-row"><span>VIRTUAL MACHINE · {String(machine.seed % 100).padStart(2, '0')} · 虚拟启动状态，不会访问真实电脑</span><strong>当前段稳定度</strong><div className="boot-integrity" aria-label={'当前检查点剩余稳定度 ' + (MAX_CHECKPOINT_INTEGRITY - checkpointMistakes) + ' 格'}>{Array.from({ length: MAX_CHECKPOINT_INTEGRITY }, (_, index) => <i className={index < MAX_CHECKPOINT_INTEGRITY - checkpointMistakes ? 'integrity-on' : ''} key={index} />)}</div></div>
          </section>
        </main>

        <aside className="boot-side">
          {!finished && !checkpointFailed && step ? (
            <section className="boot-puzzle-card">
              <div className="boot-puzzle-top">
                <span className="card-kicker">{inspectedStep?.phase ?? step.phase} · 节点 {String(selectedStepIndex + 1).padStart(2, '0')}</span>
                <span className="boot-attempts">误判 {wrongAnswers} · 提示 {hintsUsed} · 当前段 {checkpointMistakes}/{MAX_CHECKPOINT_INTEGRITY}</span>
              </div>
              <h2>{inspectedStepIsUnlocked ? inspectedStep?.title ?? step.title : '前序信号尚未接通'}</h2>
              {inspectedStepIsUnlocked && inspectedStep ? <div className="boot-evidence"><span>{inspectedStepIsCurrent ? '现场证据' : '节点回看'}</span><p>{inspectedStep.evidence}</p></div> : <div className="boot-node-gated"><strong>启动链还没有到这里</strong><small>先完成“{step.phase.split(' · ')[1]}”，再回到这个节点。前方情报暂未解锁。</small></div>}
              {inspectedStepIsCurrent && inspectedStep ? <h3>{inspectedStep.question}</h3> : inspectedStepIsUnlocked ? <div className="boot-node-gated"><strong>节点已接通</strong><small>{inspectedStep?.explanation}</small></div> : null}
              {inspectedStepIsCurrent && inspectedStep ? <div className="boot-options">
                {inspectedStep.options.map((option, index) => {
                  const wrong = selectedOptionId === option.id && feedback?.kind === 'answer' && !feedback.correct;
                  return <button key={option.id} className={'boot-option' + (wrong ? ' boot-option-wrong' : '')} onClick={() => chooseOption(option.id)} disabled={Boolean(feedback?.kind === 'answer' && feedback.correct)}>
                    <span className="boot-option-letter">{String.fromCharCode(65 + index)}</span>
                    <span><strong>{option.label}</strong>{feedback && <small>{option.detail}</small>}</span>
                    <i>{wrong ? '×' : selectedOptionId === option.id && feedback?.correct ? '✓' : ''}</i>
                  </button>;
                })}
              </div> : null}
              {inspectedStepIsCurrent ? <div className="boot-actions">
                <button className="secondary-button" onClick={useHint} disabled={hintedStepIds.includes(step.id) || Boolean(feedback?.kind === 'answer' && feedback.correct)}>获取现场提示 <span>−评级</span></button>
                {feedback?.kind === 'answer' && feedback.correct
                  ? <button className="primary-button" onClick={advanceChain}>{stepIndex + 1 === scenario.steps.length ? '接通主控 · 完成机站' : '接通下一节点'} <span>→</span></button>
                  : <span>诊断成功后，确认修复再继续</span>}
              </div> : null}
              {inspectedStepIsCurrent && feedback && <div className={'boot-feedback' + (feedback.correct ? ' boot-feedback-good' : '')} role="status"><small>{feedback.phase} · {feedback.kind === 'hint' ? '提示' : '诊断反馈'}</small><strong>{feedback.kind === 'hint' ? '战术情报' : feedback.correct ? '故障已排除' : checkpointFailed ? '检查点失守' : '路径不匹配'}</strong><span>{feedback.text}</span></div>}
            </section>
          ) : checkpointFailed ? (
            <section className="boot-fail-card">
              <span className="card-kicker">CHECKPOINT LOST · 检查点熔断</span>
              <h2>启动链暂停，机站还没失守</h2>
              <p>上一段已经修复并保留。你可以在当前节点重新排查，也可以从 DRAM 自检重新来过。</p>
              <div className="boot-actions">
                <button className="primary-button" onClick={retryCheckpoint}>复位当前检查点 <span>↻</span></button>
                <button className="secondary-button" onClick={() => restart()}>重启整条航线</button>
              </div>
            </section>
          ) : (
            <section className="boot-complete-card">
              <span className="card-kicker">BOOT SEQUENCE RESTORED · 航线完成</span>
              <h2>机站重新接入黑潮网络</h2>
              <p>你按现场证据修复了虚拟硬件，并完成最后复测。下一次航线会换一组启动工况。</p>
              <div className="boot-score-row"><span>本轮评级</span><strong>{score}</strong><small>历史最高 {Math.max(bestScore, score)}</small></div>
              <button className="primary-button" onClick={() => restart(true)}>挑战下一条航线 <span>→</span></button>
            </section>
          )}
          <details className="boot-node-archive">
            <summary>启动链手册与复盘 · 查看已恢复节点、知识提示和历史战报</summary>
          <section className="tower-card boot-side-card">
            <span className="card-kicker">REPAIR NOTES</span>
            <h2>启动顺序为何重要</h2>
            <ol className="boot-checklist">
              {scenario.steps.map((item, index) => <li className={finished || passedStepIds.includes(item.id) ? 'boot-check-complete' : index === stepIndex ? 'boot-check-current' : ''} key={item.id}><b>{String(index + 1).padStart(2, '0')}</b><span>{item.title}</span><i>{passedStepIds.includes(item.id) ? '✓' : ''}</i></li>)}
            </ol>
          </section>
          <section className="tower-card boot-side-card">
            <span className="card-kicker">FIELD GUIDE</span>
            <h2>几个常见误区</h2>
            <ul className="boot-guide-list">
              <li>硬盘能被固件看见，不代表启动顺序正确。</li>
              <li>GPT/UEFI 与 MBR/Legacy 要按原系统安装方式匹配。</li>
              <li>系统启动成功，不代表显卡专用驱动已就绪。</li>
              <li>刷新率受显示器、显卡和连接链路共同限制。</li>
            </ul>
            <small>提示与战绩只保存在本机；虚拟故障不连接真实硬件。</small>
          </section>
          {runs.length > 0 && (
            <section className="tower-card boot-side-card boot-replays">
              <span className="card-kicker">FLIGHT RECORDER</span>
              <h2>最近的机站记录</h2>
              <div className="boot-replay-list">
                {runs.map((run, index) => {
                  const isOpen = replayRunId === run.id;
                  return <button className={'boot-replay-row' + (isOpen ? ' boot-replay-row-open' : '')} key={run.id} onClick={() => setReplayRunId(isOpen ? null : run.id)}>
                    <span><strong>{run.score} <small>评级</small></strong><i>{new Date(run.createdAt).toLocaleDateString()}</i></span>
                    <b>{run.wrongAnswers} 次误判 · {run.hintsUsed} 次提示 · 记录 {runs.length - index}</b>
                  </button>;
                })}
              </div>
              {replayRun && (
                <div className="boot-replay-detail">
                  <div><strong>{replayScenario?.title}</strong><small>本轮 {replayRun.actions.length} 条操作记录</small></div>
                  <ol>
                    {replayRun.actions.map((action, index) => {
                      const replayStep = replayScenario?.steps.find((item) => item.id === action.stepId);
                      const choice = action.kind === 'hint' ? '查看现场提示' : replayStep?.options.find((option) => option.id === action.optionId)?.label ?? '记录的选项';
                      return <li key={replayRun.id + '-' + index} className={action.kind === 'hint' ? 'boot-replay-hint' : action.correct ? 'boot-replay-correct' : 'boot-replay-wrong'}>
                        <span>{String(index + 1).padStart(2, '0')}</span><div><strong>{action.kind === 'hint' ? '战术提示' : replayStep?.title ?? '启动检查'}</strong><small>{choice}{action.kind === 'answer' ? action.correct ? ' · 通过' : ' · 误判' : ''}</small></div>
                      </li>;
                    })}
                  </ol>
                </div>
              )}
            </section>
          )}
          </details>
        </aside>
      </div>
    </section>
  );
}
