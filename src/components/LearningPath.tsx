import { lazy, Suspense, useRef, useState } from 'react';
import { campaignChapters, getUnlockedLessonIndex, isCaseUnlocked } from '../content/campaign-core';
import { lessons } from '../content/lessons';
import { HardwareAtlas } from './HardwareAtlas';

const NotebookRepairWorkshop = lazy(() => import('./NotebookRepairWorkshop').then((module) => ({ default: module.NotebookRepairWorkshop })));

type LearningPathProps = {
  completedLessonIds: string[];
  completedCaseIds: string[];
  onCompleteLesson: (lessonId: string) => void;
  onStartCase: (caseId: string) => void;
  onOpenBuilder: () => void;
};

export function LearningPath({
  completedLessonIds,
  completedCaseIds,
  onCompleteLesson,
  onStartCase,
  onOpenBuilder,
}: LearningPathProps) {
  const unlockedIndex = getUnlockedLessonIndex(completedLessonIds, completedCaseIds);
  const firstIncompleteIndex = lessons.findIndex((lesson) => !completedLessonIds.includes(lesson.id));
  const preferredIndex = firstIncompleteIndex < 0 ? lessons.length - 1 : firstIncompleteIndex;
  const [selectedLessonId, setSelectedLessonId] = useState(lessons[Math.min(preferredIndex, unlockedIndex)].id);
  const [selectedAnswerId, setSelectedAnswerId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [showAtlas, setShowAtlas] = useState(false);
  const [showNotebook, setShowNotebook] = useState(false);
  const atlasLauncherRef = useRef<HTMLButtonElement>(null);
  const notebookLauncherRef = useRef<HTMLButtonElement>(null);
  const atlasNotebookLauncherRef = useRef<HTMLDivElement>(null);
  const notebookBackRef = useRef<HTMLButtonElement>(null);
  const currentIndex = Math.max(0, lessons.findIndex((lesson) => lesson.id === selectedLessonId));
  const lesson = lessons[currentIndex] ?? lessons[0];
  const chapter = campaignChapters[currentIndex];
  const completed = completedLessonIds.includes(lesson.id);
  const chapterCasesComplete = chapter.caseIds.every((caseId) => completedCaseIds.includes(caseId));
  const completedChapterCaseCount = chapter.caseIds.filter((caseId) => completedCaseIds.includes(caseId)).length;
  const nextChapterCase = chapter.caseIds.find((caseId) =>
    !completedCaseIds.includes(caseId) && isCaseUnlocked(caseId, completedLessonIds, completedCaseIds),
  );

  function answer(answerId: string) {
    setSelectedAnswerId(answerId);
    const option = lesson.quiz.answers.find((item) => item.id === answerId);
    if (answerId === lesson.quiz.correctAnswerId) {
      setFeedback(lesson.quiz.success);
      onCompleteLesson(lesson.id);
      return;
    }
    setFeedback(option?.feedback ?? '再比较一次题目里的读数和部件作用。');
  }

  function selectLesson(index: number) {
    if (index > unlockedIndex) return;
    setSelectedLessonId(lessons[index].id);
    setSelectedAnswerId(null);
    setFeedback('');
  }

  function continueLesson() {
    if (currentIndex < lessons.length - 1 && currentIndex + 1 <= unlockedIndex) selectLesson(currentIndex + 1);
  }

  function closeAtlas() {
    setShowAtlas(false);
    window.requestAnimationFrame(() => atlasLauncherRef.current?.focus({ preventScroll: true }));
  }

  function openNotebook() {
    setShowNotebook(true);
    window.requestAnimationFrame(() => notebookBackRef.current?.focus());
  }

  function closeNotebook() {
    setShowNotebook(false);
    window.requestAnimationFrame(() => {
      if (showAtlas) atlasNotebookLauncherRef.current?.querySelector<HTMLButtonElement>('[data-notebook-launch]')?.focus();
      else notebookLauncherRef.current?.focus();
    });
  }

  const notebook = showNotebook && <section className="learning-atlas-shell" aria-label="笔记本维修工作台" onKeyDown={(event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); closeNotebook(); }
  }}>
    <div className="learning-atlas-toolbar">
      <button ref={notebookBackRef} type="button" className="learning-atlas-back" onClick={closeNotebook}>← {showAtlas ? '返回硬件图鉴' : '返回课程'}</button>
      <div><strong>笔记本维修工作台</strong><span>自由拆装与故障定位 · 不计正式成绩</span></div>
    </div>
    <Suspense fallback={<p role="status">正在读取笔记本工作台…</p>}><NotebookRepairWorkshop /></Suspense>
  </section>;

  if (showAtlas) {
    return (<>
      <section style={showNotebook ? { display: 'none' } : undefined} className="learning-atlas-shell" aria-label="可选硬件情报图鉴" onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          closeAtlas();
        }
      }}>
        <div className="learning-atlas-toolbar">
          <button type="button" className="learning-atlas-back" onClick={closeAtlas}><span aria-hidden="true">←</span> 返回课程</button>
          <div><strong>自由查阅 · 不记课程成绩</strong><span>顶部「冒险世界」导航始终可用</span></div>
        </div>
        <div ref={atlasNotebookLauncherRef}><HardwareAtlas completedCaseIds={completedCaseIds} onStartCase={onStartCase} onOpenNotebook={openNotebook} /></div>
      </section>
      {notebook}
    </>);
  }

  if (notebook) return notebook;

  return (
    <section className="learning-layout" aria-label="硬件知识主线">
      <aside className="learning-map">
        <div className="eyebrow"><span className="eyebrow-line" /> HARDWARE ACADEMY</div>
        <h1>硬件入门主线</h1>
        <p>这里收录硬件情报与交互任务。课程进度独立记录；冒险地图可以直接开始，不需要先修课程。</p>
        <button ref={atlasLauncherRef} type="button" className="lesson-atlas-launch" onClick={() => setShowAtlas(true)}>
          <span aria-hidden="true">◈</span><span><strong>打开硬件情报图鉴</strong><small>搜症状 · 点选部件 · 进入可玩实战</small></span><i aria-hidden="true">→</i>
        </button>
        <button ref={notebookLauncherRef} type="button" className="lesson-atlas-launch" onClick={openNotebook}>
          <span aria-hidden="true">▣</span><span><strong>笔记本维修工作台</strong><small>拆装观察 · 证据定位 · 维修复测</small></span><i aria-hidden="true">→</i>
        </button>
        <div className="learning-progress"><div><span>知识主线</span><strong>{completedLessonIds.filter((id) => lessons.some((lessonItem) => lessonItem.id === id)).length} / {lessons.length}</strong></div><i><b style={{ width: `${completedLessonIds.filter((id) => lessons.some((lessonItem) => lessonItem.id === id)).length / lessons.length * 100}%` }} /></i></div>
        <nav className="lesson-list" aria-label="课程章节">
          {lessons.map((item, index) => {
            const itemChapter = campaignChapters[index];
            const isComplete = completedLessonIds.includes(item.id);
            const isLocked = index > unlockedIndex;
            const caseCount = itemChapter.caseIds.filter((caseId) => completedCaseIds.includes(caseId)).length;
            return (
              <button
                className={'lesson-nav-item ' + (item.id === lesson.id ? 'lesson-nav-active ' : '') + (isComplete ? 'lesson-nav-complete' : '')}
                key={item.id}
                onClick={() => selectLesson(index)}
                disabled={isLocked}
                aria-current={item.id === lesson.id ? 'step' : undefined}
              >
                <span className="lesson-nav-index">{isComplete ? '✓' : isLocked ? '·' : String(index + 1).padStart(2, '0')}</span>
                <span><strong>{itemChapter.title}</strong><small>{item.title} · 病例 {caseCount}/{itemChapter.caseIds.length}</small></span>
              </button>
            );
          })}
        </nav>
        <div className="lesson-map-foot">通过知识检查后下一课开放；诊断病例可随时练习。</div>
      </aside>

      <article className="lesson-content">
        <div className="lesson-kicker">第 {String(currentIndex + 1).padStart(2, '0')} 章 <span>·</span> {lesson.duration}</div>
        <h2>{chapter.title}</h2>
        <p className="lesson-subtitle">{chapter.summary}</p>
        <div className="lesson-section-list">
          {lesson.sections.map((section, index) => (
            <section className="lesson-section" key={section.heading}>
              <span className="lesson-section-index">0{index + 1}</span>
              <div><h3>{section.heading}</h3><p>{section.body}</p></div>
            </section>
          ))}
        </div>
        <div className="lesson-takeaway"><span>✦ 本课要点</span><p>{lesson.takeaway}</p></div>
        {completed && !chapterCasesComplete && (
          <div className="campaign-mission-card">
            <div><strong>可选诊断练习：{completedChapterCaseCount}/{chapter.caseIds.length}</strong><small>完成病例可以练习证据判断和维修复测，不影响知识主线解锁。</small></div>
            {nextChapterCase && <button className="primary-button" onClick={() => onStartCase(nextChapterCase)}>练习本章病例 <span>→</span></button>}
          </div>
        )}
        {completed && currentIndex < lessons.length - 1 && (
          <button className="secondary-button lesson-continue" onClick={continueLesson} disabled={currentIndex >= unlockedIndex}>
            本课完成，继续下一章 <span>→</span>
          </button>
        )}
        {completed && currentIndex === lessons.length - 1 && (
          <div className="campaign-mission-card campaign-finale-card">
            <div><strong>学院情报已全部收录</strong><small>终局整机挑战由冒险区域进度与基础装机任务解锁，不以课程完成度作为门槛。</small></div>
            <button className="primary-button" onClick={onOpenBuilder}>查看终局挑战条件 <span>→</span></button>
          </div>
        )}
        {!completed && <div className="lesson-quiz-foot lesson-quiz-foot-inline">情报检查会记录本章进度；冒险世界、擂台和防线挑战可直接游玩。</div>}
      </article>

      <aside className="lesson-quiz-panel">
        <div className="eyebrow"><span className="eyebrow-line" /> QUICK CHECK</div>
        <div className="lesson-quiz-label">学完马上试一次</div>
        <h3>{lesson.quiz.question}</h3>
        <div className="lesson-answer-list">
          {lesson.quiz.answers.map((option, index) => (
            <button
              className={'lesson-answer ' + (selectedAnswerId === option.id ? (option.id === lesson.quiz.correctAnswerId ? 'answer-correct' : 'answer-wrong') : '')}
              key={option.id}
              onClick={() => answer(option.id)}
              disabled={completed}
            >
              <span>{String.fromCharCode(65 + index)}</span><strong>{option.label}</strong>
            </button>
          ))}
        </div>
        {feedback && <div className={'lesson-feedback ' + (selectedAnswerId === lesson.quiz.correctAnswerId ? 'lesson-feedback-good' : '')} role="status">{feedback}</div>}
        {completed && !feedback && <div className="lesson-feedback lesson-feedback-good" role="status">本课已完成。下一知识单元已开放；病例可作为诊断支线练习。</div>}
        {!completed && <div className="lesson-quiz-foot">答对后记录本课进度，并开放本章诊断。</div>}
      </aside>
    </section>
  );
}
