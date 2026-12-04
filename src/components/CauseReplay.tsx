import { useEffect, useState } from 'react';

type CauseReplayProps = {
  initial: string[];
  repaired: string[];
  unlocked: boolean;
};

type ReplayMode = 'fault' | 'repair';

export function CauseReplay({ initial, repaired, unlocked }: CauseReplayProps) {
  const [mode, setMode] = useState<ReplayMode>('fault');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const steps = mode === 'fault' ? initial : repaired;
  const lastStep = Math.max(steps.length - 1, 0);

  useEffect(() => {
    if (!playing || step >= lastStep) return;
    const nextStep = step + 1;
    const timer = window.setTimeout(() => {
      setStep(nextStep);
      if (nextStep >= lastStep) setPlaying(false);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [lastStep, playing, step]);

  function selectMode(nextMode: ReplayMode) {
    setMode(nextMode);
    setStep(0);
    setPlaying(false);
  }

  if (!unlocked) {
    return (
      <div className="replay-locked">
        <span className="replay-lock-icon" aria-hidden="true">◷</span>
        <p>完成诊断与复测后，这里会逐步回放故障如何传导，以及修复后哪些读数恢复。</p>
      </div>
    );
  }

  const currentStep = Math.min(step, lastStep);

  return (
    <div className="trace-replay">
      <div className="replay-modes" role="group" aria-label="选择回放过程">
        <button
          className={mode === 'fault' ? 'replay-mode-active' : ''}
          onClick={() => selectMode('fault')}
          aria-pressed={mode === 'fault'}
        >
          故障过程
        </button>
        <button
          className={mode === 'repair' ? 'replay-mode-active' : ''}
          onClick={() => selectMode('repair')}
          aria-pressed={mode === 'repair'}
        >
          修复过程
        </button>
      </div>

      <div className="evidence-chain" aria-live="polite" aria-label="因果步骤">
        {steps.map((item, index) => (
          <div
            key={`${mode}-${index}`}
            className={'evidence-node ' + (
              index < currentStep
                ? 'evidence-cleared'
                : index === currentStep
                  ? 'evidence-current'
                  : 'evidence-pending'
            )}
            aria-current={index === currentStep ? 'step' : undefined}
          >
            <span className="evidence-rail"><i /></span>
            <span className="evidence-text">{index <= currentStep ? item : '等待回放'}</span>
          </div>
        ))}
      </div>

      <div className="replay-controls">
        <button
          className="replay-control replay-step-button"
          onClick={() => { setPlaying(false); setStep((current) => Math.max(0, current - 1)); }}
          disabled={currentStep === 0}
          aria-label="上一步"
        >
          ‹
        </button>
        <button
          className="replay-control replay-play-button"
          onClick={() => {
            if (currentStep >= lastStep) setStep(0);
            setPlaying((current) => !current);
          }}
          aria-label={playing ? '暂停回放' : '播放因果链'}
        >
          {playing ? 'Ⅱ' : currentStep >= lastStep ? '↻' : '▶'}
        </button>
        <button
          className="replay-control replay-step-button"
          onClick={() => { setPlaying(false); setStep((current) => Math.min(lastStep, current + 1)); }}
          disabled={currentStep >= lastStep}
          aria-label="下一步"
        >
          ›
        </button>
        <span className="replay-step-count">{String(currentStep + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>
        <input
          className="replay-range"
          type="range"
          min={0}
          max={lastStep}
          value={currentStep}
          onChange={(event) => { setPlaying(false); setStep(Number(event.target.value)); }}
          aria-label="因果步骤进度"
        />
      </div>
    </div>
  );
}
