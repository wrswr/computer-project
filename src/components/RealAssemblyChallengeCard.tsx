import type { RealPcPartId } from '../game/real-pc-assembly';

export type AssemblyChallengeProgress = {
  canStart: boolean;
  active: boolean;
  complete: boolean;
  start: () => void;
  exit: () => void;
  hint: string;
  steps: Array<{ label: string; done: boolean }>;
};

export function RealAssemblyChallengeCard({ part, progress }: { part: RealPcPartId; progress: AssemblyChallengeProgress }) {
  const label = part === 'memory' ? '内存' : part === 'gpu' ? '显卡' : part;
  return (
    <section className={`real-assembly-challenge${progress.complete ? ' is-complete' : ''}`}
      aria-label={`${label}手动拆装挑战`} data-assembly-challenge={part} data-challenge-state={progress.complete ? 'complete' : progress.active ? 'active' : 'idle'}>
      <strong>{label}拆装挑战</strong>
      {progress.active ? <>
        <ol aria-label="挑战进度">
          {progress.steps.map((step) => <li className={step.done ? 'is-done' : ''} key={step.label}>{step.done ? '✓' : '○'} {step.label}</li>)}
        </ol>
        <p role="status">{progress.hint}</p>
        <button type="button" data-action={`end-${part}-challenge`} onClick={progress.exit}>
          {progress.complete ? '完成并返回自由拆装' : '退出挑战'}
        </button>
      </> : <>
        <p>从完整机箱出发，手动取下{label}并复原整机。</p>
        <button type="button" data-action={`start-${part}-challenge`} disabled={!progress.canStart} onClick={progress.start}>开始手动挑战</button>
      </>}
    </section>
  );
}
