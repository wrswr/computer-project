import { useMemo, useState, type CSSProperties } from 'react';
import { campaignChapters, campaignCaseIds, getNextUnlockedCaseId, isCaseUnlocked } from '../content/campaign-core';
import { hardwareAtlasParts } from './HardwareAtlasData';
import './HardwareAtlas.css';
import { HardwareDispatch } from './HardwareDispatch';
import { AtlasModelComparison } from './AtlasModelComparison';
import { GraphicsSpecComparison } from './GraphicsSpecComparison';
import { GraphicsMemoryLab } from './GraphicsMemoryLab';
import { CpuSelectionLab } from './CpuSelectionLab';
import { FrontIoInspection } from './FrontIoInspection';
import { DimmSlotInspection } from './DimmSlotInspection';
import { SataDriveIoInspection } from './SataDriveIoInspection';
import { AtlasPhotoBench, hasAtlasPhotoBench } from './AtlasPhotoBench';
import { AtlasModelViewer } from './AtlasModelViewer';
import { ClinicPcieRetention } from './ClinicPcieRetention';
import { ClinicFanWiringInspection } from './ClinicFanWiringInspection';
import { NotebookDisplayPathLab } from './NotebookDisplayPathLab';
import { BatteryEvidenceLab } from './BatteryEvidenceLab';

type HardwareAtlasProps = {
  completedCaseIds: string[];
  onStartCase: (caseId: string) => void;
  onOpenNotebook: () => void;
};

export function HardwareAtlas({ completedCaseIds, onStartCase, onOpenNotebook }: HardwareAtlasProps) {
  const [query, setQuery] = useState('');
  const [selectedPartId, setSelectedPartId] = useState(hardwareAtlasParts[0].id);
  const [sceneView, setSceneView] = useState<'map' | 'photos'>('map');
  const selectedPart = hardwareAtlasParts.find((part) => part.id === selectedPartId) ?? hardwareAtlasParts[0];
  const filteredParts = useMemo(() => {
    const terms = query.trim().toLocaleLowerCase();
    if (!terms) return hardwareAtlasParts;
    return hardwareAtlasParts.filter((part) => [
      part.name, part.zone, ...part.aliases, ...part.symptoms, ...part.possibilities, ...part.checks,
    ].some((value) => value.toLocaleLowerCase().includes(terms)));
  }, [query]);
  const visibleIds = useMemo(() => new Set(filteredParts.map((part) => part.id)), [filteredParts]);
  const chapter = campaignChapters.find((item) => item.lessonId === selectedPart.lessonId);
  const chapterCase = chapter?.caseIds.find((id) => !completedCaseIds.includes(id) && isCaseUnlocked(id, [], completedCaseIds))
    ?? chapter?.caseIds.find((id) => isCaseUnlocked(id, [], completedCaseIds));
  const nextCase = getNextUnlockedCaseId([], completedCaseIds);
  const anyUnlockedCase = campaignCaseIds.find((id) => isCaseUnlocked(id, [], completedCaseIds));
  const practicalCaseId = chapterCase ?? nextCase ?? anyUnlockedCase;
  const isRelatedPractice = Boolean(chapterCase);
  const practiceLabel = chapterCase
    ? completedCaseIds.includes(chapterCase) ? '重返本章实战' : '进入本章已开放实战'
    : nextCase ? '进入当前开放实战' : '重玩已开放实战';
  const hasPhotos = hasAtlasPhotoBench(selectedPart.id);
  const showPhotos = sceneView === 'photos' && hasPhotos;
  const inspections = selectedPart.id === 'peripheral' || selectedPart.id === 'case' ? <FrontIoInspection />
    : selectedPart.id === 'memory' ? <DimmSlotInspection />
    : selectedPart.id === 'storage' ? <SataDriveIoInspection />
    : selectedPart.id === 'gpu' ? <ClinicPcieRetention />
    : selectedPart.id === 'cooling' ? <div className="atlas-part-inspection"><ClinicFanWiringInspection /></div>
    : null;

  return (
    <div className="hardware-atlas" aria-label="可搜索的硬件情报图鉴">
      <HardwareDispatch />
      <div className="atlas-notebook-entry">
        <button type="button" data-notebook-launch className="secondary-button" onClick={onOpenNotebook}>进入笔记本维修工作台 →</button>
        <small>查看拆装结构与故障定位练习</small>
      </div>
      <section className="hardware-atlas-intro">
        <div className="atlas-intro-copy">
          <span className="atlas-kicker"><i /> FIELD INTEL · 可选情报</span>
          <h2>故障有线索，先沿着信号追下去。</h2>
          <p>点选电脑部件，或搜症状与术语。图鉴列出多个可能方向和验证办法，不替你提前锁定战局答案。</p>
        </div>
        <div className="atlas-intro-stat"><strong>{hardwareAtlasParts.length}</strong><span>条部件情报</span><i>仅供游戏内学习</i></div>
      </section>

      <AtlasModelComparison />
      <CpuSelectionLab />
      <GraphicsSpecComparison />
      <GraphicsMemoryLab />
      <NotebookDisplayPathLab />

      <div className="hardware-atlas-grid">
        <aside className="atlas-index-panel" aria-label="部件与症状索引">
          <label className="atlas-search">
            <span aria-hidden="true">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => {
              if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); }
            }} placeholder="搜部件、症状或术语" aria-label="搜索部件、症状或术语" />
            {query && <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>×</button>}
          </label>
          <div className="atlas-index-caption"><span>知识节点</span><small>{filteredParts.length} / {hardwareAtlasParts.length}</small></div>
          {filteredParts.length ? (
            <nav className="atlas-part-list" aria-label="筛选后的硬件节点">
              {filteredParts.map((part) => (
                <button type="button" className={'atlas-part-row' + (part.id === selectedPart.id ? ' atlas-part-row-active' : '')}
                  key={part.id} aria-pressed={part.id === selectedPart.id} onClick={() => setSelectedPartId(part.id)}>
                  <span className="atlas-part-row-icon">{part.icon}</span>
                  <span className="atlas-part-row-copy"><strong>{part.name}</strong><small>{part.zone}</small></span>
                  <span className="atlas-part-row-index">{String(hardwareAtlasParts.indexOf(part) + 1).padStart(2, '0')}</span>
                </button>
              ))}
            </nav>
          ) : (
            <div className="atlas-empty" role="status">
              <span>⌕</span><strong>没有找到这条线索</strong>
              <small>试试部件名，例如“内存”；或搜“掉帧”“无信号”“发热”。</small>
              <button type="button" className="atlas-clear-button" onClick={() => setQuery('')}>清空筛选</button>
            </div>
          )}
          <div className="atlas-index-foot"><span aria-hidden="true">◈</span> 探索图鉴不会记录课程完成度</div>
        </aside>

        <section className="atlas-scene-panel" aria-label="硬件结构观察工作台">
          <div className="atlas-scene-heading"><div><span className="atlas-kicker">SYSTEM MAP · 部件剖面</span><strong>{showPhotos ? selectedPart.name + ' · 写实观察' : '点击发光节点，展开现场情报'}</strong></div><span className="atlas-scene-legend"><i /> 选中部件</span></div>
          <div className="atlas-scene-view-switch" role="group" aria-label="选择图鉴视图">
            <button type="button" aria-pressed={!showPhotos} onClick={() => setSceneView('map')}>整机结构</button>
            <button type="button" aria-pressed={showPhotos} disabled={!hasPhotos} onClick={() => setSceneView('photos')}>写真工作台</button>
          </div>
          {showPhotos ? <AtlasPhotoBench key={selectedPart.id} partId={selectedPart.id} name={selectedPart.name}>{inspections}</AtlasPhotoBench> : <div className="atlas-stage-wrap">
            <div className="atlas-stage-stars" aria-hidden="true" />
            <div className="atlas-case-shell">
              <div className="atlas-case-side"><i /><i /><i /></div>
              <div className="atlas-case-frame">
                <div className="atlas-motherboard">
                  <span className="atlas-board-label">PCW · CORE SYSTEM</span>
                  <i className="atlas-board-trace atlas-trace-a" /><i className="atlas-board-trace atlas-trace-b" /><i className="atlas-board-trace atlas-trace-c" />
                  <span className="atlas-cpu-socket"><i /></span>
                  <span className="atlas-ram-slots"><i /><i /><i /><i /></span>
                  <span className="atlas-gpu-card"><i /><b /><b /><b /></span>
                  <span className="atlas-storage-stick"><i /></span>
                  <span className="atlas-board-fan"><i /><i /><i /><i /></span>
                </div>
                <div className="atlas-case-front"><i /><i /><i /><span>WORLD<br />SYSTEMS</span></div>
              </div>
              {hardwareAtlasParts.map((part, index) => {
                const match = visibleIds.has(part.id);
                return <button type="button" key={part.id}
                  className={'atlas-scene-node' + (part.id === selectedPart.id ? ' atlas-scene-node-active' : '') + (!match ? ' atlas-scene-node-muted' : '')}
                  style={{ '--node-x': part.x + '%', '--node-y': part.y + '%' } as CSSProperties}
                  aria-label={`查看${part.name}：${part.zone}`} aria-pressed={part.id === selectedPart.id} aria-hidden={!match} tabIndex={match ? 0 : -1}
                  disabled={!match} onClick={() => setSelectedPartId(part.id)}>
                  <span className="atlas-node-ping" aria-hidden="true" />
                  <span className="atlas-node-chip">{part.icon}</span>
                  <small>{part.compactName}</small>
                  <i>{String(index + 1).padStart(2, '0')}</i>
                </button>;
              })}
              <span className="atlas-scene-coordinate atlas-coordinate-a" aria-hidden="true">N 04 / CPU LANE</span>
              <span className="atlas-scene-coordinate atlas-coordinate-b" aria-hidden="true">DIAGNOSTIC GRID · 2.5D</span>
            </div>
          </div>}
          <div className="atlas-scene-foot"><span>FIELD GUIDE / {selectedPart.zone}</span>{showPhotos ? <span>选择左侧部件切换情报</span> : <span><kbd>Tab</kbd> 聚焦节点 <kbd>Enter</kbd> 查看</span>}</div>
        </section>

        <article className="atlas-dossier" aria-live="polite" aria-label={`${selectedPart.name} 情报档案`}>
          <div className="atlas-dossier-top"><span className="atlas-dossier-symbol">{selectedPart.icon}</span><div><span className="atlas-kicker">COMPONENT FILE · {selectedPart.zone}</span><h3>{selectedPart.name}</h3></div></div>
          <AtlasModelViewer key={selectedPart.id} partId={selectedPart.id} name={selectedPart.name} />
          {!showPhotos && inspections}
          <div className="atlas-signal-block">
            <div className="atlas-block-heading"><i>01</i><strong>可能观察到的现象</strong><span>SIGNAL</span></div>
            <ul>{selectedPart.symptoms.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
          <div className="atlas-signal-block atlas-possibility-block">
            <div className="atlas-block-heading"><i>02</i><strong>可以继续排查的方向</strong><span>BRANCHES</span></div>
            <ul>{selectedPart.possibilities.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
          <div className="atlas-signal-block atlas-check-block">
            <div className="atlas-block-heading"><i>03</i><strong>下一步如何验证</strong><span>VERIFY</span></div>
            <ol>{selectedPart.checks.map((item, index) => <li key={item}><b>{String(index + 1).padStart(2, '0')}</b><span>{item}</span></li>)}</ol>
          </div>
          <div className="atlas-dossier-guard"><span aria-hidden="true">◈</span> 多条原因都可能出现相似症状；先取证、再用对照验证。</div>
          {selectedPart.id === 'battery' && <a href="#battery-evidence-lab">打开电池证据台 →</a>}
          <div className="atlas-practice-link">
            <div><span>MISSION ACCESS</span><strong>{isRelatedPractice ? '沿本区情报进入实战' : '情报不等于答案'}</strong><small>{practicalCaseId ? `将进入已开放的游戏内维修任务${isRelatedPractice ? '' : '；本区专属维修支线尚未解锁'}。` : '完成冒险进度后，相关维修支线会逐步开放。'}</small></div>
            {practicalCaseId && <button type="button" onClick={() => onStartCase(practicalCaseId)}>{practiceLabel}<span aria-hidden="true">→</span></button>}
          </div>
        </article>
      </div>
      {selectedPart.id === 'battery' && <BatteryEvidenceLab />}
      <p className="atlas-game-boundary">图鉴查询和退出不计课程进度；屏幕上方的游戏模式导航随时可回到冒险世界。所有读数仅为游戏教学模型，不读取真实设备。</p>
    </div>
  );
}
