import { useState } from 'react';
import {
  getHardwarePart,
  starterBuildChallenge,
  vramSurvivalChallenge,
  graduationChallenge,
  hardwareCategories,
  hardwareCatalog,
  CURRENT_HARDWARE_CATALOG_VERSION,
  type BuildSelection,
  type BuildChallenge as BuildChallengeData,
  type BuildSubmission,
  type HardwareCategory,
} from '../content/hardware';
import { evaluateBuild, hasBuildResultForRules } from '../simulation/build-compatibility';
import { ApiError, submitBuildLeaderboardResult } from '../storage/cloud-progress';

type BuilderChallengeProps = {
  focusChallengeId?: string;
  challenges: BuildChallengeData[];
  contentVersion: string;
  selection: BuildSelection;
  completedChallengeIds: string[];
  completedResults: Record<string, BuildSubmission>;
  graduationUnlocked: boolean;
  onRequireLogin: () => void;
  onSelectionChange: (selection: BuildSelection) => void;
  onComplete: (challengeId: string, result: BuildSubmission) => void;
};

const issueKindLabels = {
  compatibility: '兼容性',
  requirement: '任务要求',
} as const;

export function BuilderChallenge({
  focusChallengeId,
  challenges,
  contentVersion,
  selection,
  completedChallengeIds,
  completedResults,
  graduationUnlocked,
  onRequireLogin,
  onSelectionChange,
  onComplete,
}: BuilderChallengeProps) {
  const [submitted, setSubmitted] = useState(false);
  const [submittedScoreDelta, setSubmittedScoreDelta] = useState<number | null>(null);
  const [rankedStatus, setRankedStatus] = useState<'idle' | 'submitting' | 'submitted' | 'login' | 'error'>('idle');
  const [rankedMessage, setRankedMessage] = useState('');
  const starterChallenge = challenges.find((item) => item.id === starterBuildChallenge.id) ?? starterBuildChallenge;
  const graduationChallengeData = challenges.find((item) => item.id === graduationChallenge.id) ?? graduationChallenge;
  const vramChallenge = challenges.find((item) => item.id === vramSurvivalChallenge.id) ?? vramSurvivalChallenge;
  const starterCompleted = completedChallengeIds.includes(starterChallenge.id);
  const defaultChallengeId = graduationUnlocked
    ? graduationChallengeData.id
    : starterCompleted
      ? vramChallenge.id
      : starterChallenge.id;
  const normalizedFocusId = focusChallengeId?.toUpperCase();
  const focusIsAvailable = normalizedFocusId === starterChallenge.id ||
    (normalizedFocusId === vramChallenge.id && starterCompleted) ||
    (normalizedFocusId === graduationChallengeData.id && graduationUnlocked);
  const initialChallengeId = focusIsAvailable ? normalizedFocusId! : defaultChallengeId;
  const [challengeId, setChallengeId] = useState(initialChallengeId);
  const [draftSelection, setDraftSelection] = useState(() => completedResults[initialChallengeId]?.selection ?? selection);
  const challenge = challenges.find((item) => item.id === challengeId) ?? starterChallenge;
  const completed = completedChallengeIds.includes(challenge.id);
  const completedResult = completedResults[challenge.id];
  const comparableResult = hasBuildResultForRules(completedResult, challenge, contentVersion)
    ? completedResult
    : undefined;
  const isGraduation = challenge.id === graduationChallengeData.id;
  const isVramChallenge = challenge.id === vramChallenge.id;
  const report = evaluateBuild(draftSelection, challenge);
  const selectedCpu = getHardwarePart('cpu', draftSelection.cpu);
  const selectedMemory = getHardwarePart('memory', draftSelection.memory);
  const selectedPsu = getHardwarePart('psu', draftSelection.psu);
  const powerRatio = selectedPsu ? selectedPsu.wattageW / Math.max(report.estimatedSystemPowerW, 1) : 0;
  const savedBuildDetails = completedResult && (
    <details className="builder-saved-config">
      <summary>查看已保存的结案配置 · {completedResult.contentVersion ?? '旧档规则'}</summary>
      <ul>
        {hardwareCategories.map(({ id, label }) => (
          <li key={id}><span>{label}</span><strong>{getHardwarePart(id, completedResult.selection[id])?.name ?? '未记录'}</strong></li>
        ))}
      </ul>
    </details>
  );

  function choosePart(category: HardwareCategory, id: string) {
    const nextSelection = { ...draftSelection, [category]: id };
    setDraftSelection(nextSelection);
    onSelectionChange(nextSelection);
    setSubmitted(false);
    setSubmittedScoreDelta(null);
    setRankedStatus('idle');
    setRankedMessage('');
  }

  function submitBuild() {
    if (!report.passed) return;
    setSubmitted(true);
    setSubmittedScoreDelta(comparableResult ? report.score - comparableResult.score : null);
    setRankedStatus('idle');
    setRankedMessage('');
    onComplete(challenge.id, {
      selection: { ...draftSelection },
      score: report.score,
      performanceScore: report.performanceScore,
      stabilityScore: report.stabilityScore,
      efficiencyScore: report.efficiencyScore,
      estimatedSystemPowerW: report.estimatedSystemPowerW,
      powerHeadroomW: report.powerHeadroomW,
      usableMemoryGb: report.usableMemoryGb,
      challengeSnapshot: { ...challenge, workloadWeights: { ...challenge.workloadWeights } },
      contentVersion,
      hardwareCatalogVersion: CURRENT_HARDWARE_CATALOG_VERSION,
    });
  }

  function chooseChallenge(nextId: string) {
    if (nextId === vramChallenge.id && !starterCompleted) return;
    if (nextId === graduationChallengeData.id && !graduationUnlocked) return;
    setChallengeId(nextId);
    const savedSelection = completedResults[nextId]?.selection;
    if (savedSelection) {
      setDraftSelection(savedSelection);
      onSelectionChange(savedSelection);
    }
    setSubmitted(false);
    setSubmittedScoreDelta(null);
    setRankedStatus('idle');
    setRankedMessage('');
  }

  async function submitRankedBuild() {
    setRankedStatus('submitting');
    setRankedMessage('正在由服务器复核配置与评分…');
    try {
      const result = await submitBuildLeaderboardResult({ challengeId: challenge.id, contentVersion, selection: draftSelection });
      setRankedStatus('submitted');
      setRankedMessage(result.personalBest
        ? `服务器复核通过 · ${result.score} 分已刷新个人最佳，验证回放已保存。`
        : `服务器复核通过 · ${result.score} 分已记录；个人最佳保持不变。`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setRankedStatus('login');
        setRankedMessage('登录后才能提交正式榜单；当前本机通关与存档不受影响。');
        onRequireLogin();
        return;
      }
      setRankedStatus('error');
      const code = error instanceof ApiError ? error.code : '';
      setRankedMessage(code === 'build_content_not_ranked'
        ? '当前挑战规则处于灰度发布或已过期，不能进入正式榜单；请刷新游戏后重试。'
        : code === 'build_challenge_unavailable'
          ? '服务器暂时无法读取这道挑战的正式规则，请稍后再试。'
          : code === 'build_requirements_not_met' || code === 'invalid_build_selection'
            ? '服务器复核未通过，请重新检查整机配置后提交。'
          : error instanceof Error ? `提交失败：${error.message}` : '提交失败，请检查网络后重试。');
    }
  }

  return (
    <section className="builder-layout" aria-label="整机配置挑战">
      <aside className="builder-brief">
        <div className="eyebrow"><span className="eyebrow-line" /> BUILD CHALLENGE</div>
        <div className="builder-challenge-switch" role="group" aria-label="选择装机任务">
          {challenges.map((item) => {
            const locked = item.id === vramChallenge.id
              ? !starterCompleted
              : item.id === graduationChallengeData.id && !graduationUnlocked;
            const done = completedChallengeIds.includes(item.id);
            const stageLabel = item.id === starterChallenge.id ? '练习' : item.id === graduationChallengeData.id ? '毕业' : '进阶';
            return (
              <button
                className={challenge.id === item.id ? 'challenge-switch-active' : ''}
                key={item.id}
                onClick={() => chooseChallenge(item.id)}
                disabled={locked}
                aria-pressed={challenge.id === item.id}
              >
                <span>{stageLabel}</span>{done ? '✓' : locked ? '🔒' : ''}
              </button>
            );
          })}
        </div>
        <div className="builder-case-id">任务编号 <span>{challenge.id}</span><span className="builder-content-version">规则版本 {contentVersion}</span></div>
        <h1>{challenge.title}</h1>
        <p className="builder-description">{challenge.brief}</p>
        {!graduationUnlocked && <div className="graduation-lock-note">突破冒险世界全部 13 个区域，并通过基础装机任务，解锁终局整机挑战。</div>}

        <div className="builder-quick-metrics">
          <span>整机模拟读数</span>
          <div><span>已安装内存</span><strong>{getHardwarePart('memory', draftSelection.memory)?.capacityGb ?? 0} GB</strong></div>
          <div><span>系统可用内存</span><strong className={report.usableMemoryGb < challenge.minMemoryGb ? 'bad-text' : ''}>{report.usableMemoryGb} GB</strong></div>
          <div><span>CPU 内存控制器</span><strong>{selectedCpu?.memoryChannels ?? 0} 通道 · 上限 {selectedCpu?.maxMemoryGb ?? 0} GB</strong></div>
          <div><span>启用通道 / DIMM</span><strong className={report.activeMemoryChannels < report.memoryChannelsSupported ? 'bad-text' : ''}>{report.activeMemoryChannels}/{report.memoryChannelsSupported} · {report.memorySlotsUsed}/{report.memorySlotsTotal} 插槽</strong></div>
          <div><span>CPU / 主板 / 系统上限</span><strong>{report.platformMemoryLimitGb} GB</strong></div>
          <div><span>预估负载</span><strong>{report.estimatedSystemPowerW} W</strong></div>
          <div><span>电源余量 / 负载比</span><strong className={report.powerHeadroomW < 0 ? 'bad-text' : ''}>{report.powerHeadroomW} W · {powerRatio.toFixed(2)}×</strong></div>
          <small>平台可用内存取 CPU 控制器、主板和系统三者最低值；功耗按 CPU/GPU 标称值加其他部件 100 W 估算，不代表实测。</small>
          {selectedCpu?.specSourceUrl && <a className="builder-spec-source" href={selectedCpu.specSourceUrl} target="_blank" rel="noreferrer">查看处理器官方规格 ↗</a>}
        </div>

        <div className="builder-targets">
          <div className="section-label"><span>任务目标</span><span>用途优先</span></div>
          <div><i className="target-check">✓</i><span>{challenge.scenario}</span></div>
          <div><i className="target-check">✓</i><span>CPU 性能等级 ≥ {challenge.minCpuTier}</span></div>
          <div><i className="target-check">✓</i><span>GPU 性能等级 ≥ {challenge.minGpuTier}</span></div>
          <div><i className="target-check">✓</i><span>系统可用内存 ≥ {challenge.minMemoryGb} GB</span></div>
          <div><i className="target-check">✓</i><span>显卡显存 ≥ {challenge.minVramGb} GB（本局纹理约 {challenge.textureWorkingSetGb} GB）</span></div>
          <div><i className="target-check">✓</i><span>存储 ≥ {challenge.minStorageGb / 1000} TB</span></div>
          <div><i className="target-check">✓</i><span>读取能力 ≥ {challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s</span></div>
        </div>

        <div className="builder-progress-card">
          <span className="progress-status-dot" />
          <div><strong>{completed ? (isGraduation ? '陌生用途挑战已通过' : isVramChallenge ? '进阶配置挑战已通过' : '练习配置已通过') : '等待提交配置'}</strong><small>{challenge.scoreModelVersion === 2 ? '达到交付底线即可通关；性能余量、稳定储备和能效会拉开方案评分' : '兼容和最低性能要求通过后可结案；同时比较稳定性与能效'}</small></div>
        </div>
      </aside>

      <div className="builder-parts-panel">
        <div className="builder-panel-heading">
          <div><div className="eyebrow"><span className="eyebrow-line" /> COMPONENT SELECTION</div><h2>选择整机部件</h2></div>
          <span className="parts-count">{hardwareCategories.length} 个部件位</span>
        </div>

        <div className="builder-parts-grid">
          {hardwareCategories.map(({ id, label, hint }, index) => {
            const selectedPart = getHardwarePart(id, draftSelection[id]);
            const choices = hardwareCatalog[id];
            const hasIssue = report.issues.some((issue) => issue.category === id);

            return (
              <article className={'builder-part-card ' + (hasIssue ? 'builder-part-warning' : '')} key={id}>
                <div className="builder-part-topline">
                  <span className="builder-part-index">0{index + 1}</span>
                  <span className="builder-part-title">{label}</span>
                  <span className={'builder-part-state ' + (hasIssue ? 'part-state-warning' : 'part-state-ok')}>
                    {hasIssue ? '需检查' : '已选'}
                  </span>
                </div>
                <label className="sr-only" htmlFor={`part-${id}`}>{label}型号</label>
                <select id={`part-${id}`} value={draftSelection[id]} onChange={(event) => choosePart(id, event.target.value)}>
                  {choices.map((part) => (
                    <option value={part.id} key={part.id}>{part.name}</option>
                  ))}
                </select>
                <div className="builder-part-summary">{selectedPart?.summary}</div>
                <p>{selectedPart?.detail || hint}</p>
                {selectedPart?.specSourceUrl
                  ? <a className="builder-part-data-note" href={selectedPart.specSourceUrl} target="_blank" rel="noreferrer">厂商规格 · {selectedPart.specCheckedAt ?? '未注明'} 核对 · 游戏性能等级为相对模型 ↗</a>
                  : <span className="builder-part-data-note">教学模拟参数 · 非特定商品</span>}
              </article>
            );
          })}
        </div>

      </div>

      <aside className="builder-report-panel">
        <div className="eyebrow"><span className="eyebrow-line" /> COMPATIBILITY CHECK</div>
        <div className="builder-report-heading">
          <h2>整机检查</h2>
          <span className={report.passed ? 'report-pass-pill' : 'report-issue-pill'}>
            {report.passed ? '全部通过' : `${report.issues.length} 项待处理`}
          </span>
        </div>
        <div className="builder-report-total"><span>方案评分</span><strong>{report.score} / 100</strong></div>
        {(comparableResult || submitted) && (
          <div
            className={'builder-score-comparison ' + (submittedScoreDelta === null ? 'score-comparison-first' : submittedScoreDelta > 0 ? 'score-comparison-up' : submittedScoreDelta < 0 ? 'score-comparison-down' : 'score-comparison-even')}
            role="status"
            aria-live="polite"
          >
            {submitted
              ? submittedScoreDelta === null
                ? '当前规则首个方案已交付 · 继续调整可挑战更高分'
                : submittedScoreDelta > 0
                  ? `打破个人最佳 +${submittedScoreDelta} 分`
                  : submittedScoreDelta < 0
                    ? `距个人最佳还差 ${Math.abs(submittedScoreDelta)} 分`
                    : '追平个人最佳'
              : report.score > comparableResult!.score
                ? `当前方案可超越个人最佳 +${report.score - comparableResult!.score} 分`
                : report.score < comparableResult!.score
                  ? `距个人最佳还差 ${comparableResult!.score - report.score} 分`
                  : '当前方案追平个人最佳'}
          </div>
        )}
        <div className="builder-evaluation-grid" aria-label="方案评估指标">
          <div><span>任务性能</span><strong>{report.performanceScore}</strong><i><b style={{ width: `${report.performanceScore}%` }} /></i></div>
          <div><span>稳定性</span><strong>{report.stabilityScore}</strong><i><b style={{ width: `${report.stabilityScore}%` }} /></i></div>
          <div><span>能效</span><strong>{report.efficiencyScore}</strong><i><b style={{ width: `${report.efficiencyScore}%` }} /></i></div>
        </div>
        {challenge.scoreModelVersion === 2 && <small className="builder-score-model-note">评分模型 V2：每项达到任务底线约为 70 分；额外性能与散热/供电余量可继续加分，能效按本任务负载估算。</small>}
        <div className="builder-power-summary">已装 RAM {selectedMemory?.capacityGb ?? 0} GB · 启用内存通道 {report.activeMemoryChannels}/{report.memoryChannelsSupported} · 占用 DIMM {report.memorySlotsUsed}/{report.memorySlotsTotal} · 平台上限 {report.platformMemoryLimitGb} GB · 负载 {report.estimatedSystemPowerW} W · 电源余量 {report.powerHeadroomW} W</div>

        {report.insights.length > 0 && (
          <div className="build-insight-list" aria-label="配置取舍情报">
            {report.insights.map((insight) => (
              <article className="build-insight" key={insight.id}>
                <div><span>配置情报</span><strong>{insight.title}</strong></div>
                <p>{insight.detail}</p>
              </article>
            ))}
          </div>
        )}
        {report.passed && (
          <div className="report-success" role="status">
            <span>✓</span>
            <div><strong>{submitted || completed ? '这台电脑可以交付' : '配置满足任务条件'}</strong><small>{challenge.scenario}的性能门槛与硬性兼容要求均达标。</small></div>
          </div>
        )}
        {completed && isGraduation && (
          <div className="graduation-victory" role="status">
            <span className="graduation-victory-badge">毕业</span>
            <div>
              <strong>PC WORLD 单机主线通关</strong>
              <small>{completedResult
                ? `已保存结案配置 · 性能 ${completedResult.performanceScore} · 稳定 ${completedResult.stabilityScore} · 能效 ${completedResult.efficiencyScore}`
                : '已恢复此前的通关记录；提交有效配置后，可补存本次结案快照。'}</small>
              {savedBuildDetails}
            </div>
          </div>
        )}
        {completed && completedResult && !report.passed && (
          <div className="report-success" role="status">
            <span>✓</span>
            <div><strong>已保存通过时的配置</strong><small>已保存方案得分 {completedResult.score}/100。当前调整尚未达到本任务要求。</small>{savedBuildDetails}</div>
          </div>
        )}
        {!report.passed && (
          <div className="issue-list" aria-live="polite">
            {report.issues.map((issue) => (
              <article className="build-issue" key={issue.id}>
                <div><span className={'issue-kind issue-kind-' + issue.kind}>{issueKindLabels[issue.kind]}</span><strong>{issue.title}</strong></div>
                <p>{issue.detail}</p>
              </article>
            ))}
          </div>
        )}

        <div className="builder-report-footer">
          <div className="report-score"><span>配置得分</span><strong>{report.score}<small> / 100</small></strong></div>
          <button className="primary-button" onClick={submitBuild} disabled={!report.passed}>
            {completed ? (report.passed ? '更新已存配置' : (isGraduation ? '毕业挑战已完成' : isVramChallenge ? '进阶挑战已完成' : '练习配置已记录')) : report.passed ? (isGraduation ? '提交毕业配置' : '提交整机方案') : `先修复 ${report.issues.length} 项问题`}
            <span>{completed && !report.passed ? '✓' : '→'}</span>
          </button>
          {completed && <small className="builder-completed-note">挑战结果已保存在本机进度中。</small>}
          {(submitted || completed) && report.passed && (
            <div className="builder-ranked-submit">
              <button className="secondary-button" onClick={() => void submitRankedBuild()} disabled={rankedStatus === 'submitting'}>
                {rankedStatus === 'submitting' ? '服务器复核中…' : rankedStatus === 'submitted' ? '再次提交新成绩' : '提交正式排行榜'}
              </button>
              {rankedMessage && <small role={rankedStatus === 'error' ? 'alert' : 'status'}>{rankedMessage}</small>}
              {rankedStatus === 'login' && <button className="text-button" onClick={onRequireLogin}>打开账号面板</button>}
            </div>
          )}
        </div>
      </aside>
    </section>
  );
}
