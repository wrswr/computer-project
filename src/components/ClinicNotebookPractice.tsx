import { lazy, Suspense, useRef, useState } from 'react';
import { notebookDiagnosticCases } from './NotebookDiagnosticCases';
import { NotebookEvidencePractice } from './NotebookEvidencePractice';
import './NotebookRepairWorkshop.css';

const Workshop = lazy(() => import('./NotebookRepairWorkshop').then((module) => ({ default: module.NotebookRepairWorkshop })));

// Optional post-case comparison. No clinic state or persistence is passed in.
export function ClinicNotebookPractice({ caseId }: { caseId: string }) {
  const [screen, setScreen] = useState<'closed' | 'practice' | 'structure'>('closed');
  const launcher = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const scenario = caseId === 'PC-138' ? notebookDiagnosticCases.displayLink
    : caseId === 'PC-139' ? notebookDiagnosticCases.panel : null;
  if (!scenario) return null;

  function close() {
    setScreen('closed');
    window.requestAnimationFrame(() => launcher.current?.focus());
  }

  return <section className="notebook-fault-practice" aria-label="结案后笔记本对照练习" onKeyDown={(event) => {
    if (event.key === 'Escape' && screen !== 'closed' && !event.defaultPrevented) {
      event.preventDefault();
      if (screen === 'structure') { setScreen('practice'); window.requestAnimationFrame(() => back.current?.focus()); }
      else close();
    }
  }}>
    {screen === 'closed' ? <>
      <strong>笔记本工作台 · 结案后对照</strong>
      <small>独立模拟证据与复测练习，不影响本案成绩。</small>
      <div className="notebook-workshop-tabs"><button ref={launcher} type="button" onClick={() => {
        setScreen('practice'); window.requestAnimationFrame(() => back.current?.focus());
      }}>进入对应练习 →</button></div>
    </> : <>
      <div hidden={screen === 'structure'}>
        <div className="notebook-workshop-tabs">
          <button ref={back} type="button" onClick={close}>← 返回病例</button>
          <button type="button" onClick={() => setScreen('structure')}>查看屏幕装配结构</button>
        </div>
        <NotebookEvidencePractice scenario={scenario} onNext={close} onObserve={() => setScreen('structure')} />
      </div>
      {screen === 'structure' && <Suspense fallback={<p role="status">正在读取工作台…</p>}>
        <Workshop initialView="display-fit" onBack={() => {
          setScreen('practice'); window.requestAnimationFrame(() => back.current?.focus());
        }} backLabel="返回对照练习" />
      </Suspense>}
    </>}
  </section>;
}
