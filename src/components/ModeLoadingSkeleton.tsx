import { useEffect, useState } from 'react';
import { rememberModeForReload, type AppMode } from '../storage/mode-load-recovery';
import './ModeLoadingSkeleton.css';

type LoadingMode = Extract<AppMode, 'clinic' | 'builder' | 'lab'>;

const modeCopy: Record<LoadingMode, { name: string; description: string }> = {
  clinic: { name: '电脑门诊', description: '正在等待病例工作台载入。' },
  builder: { name: '整机挑战', description: '正在等待装机工作台载入。' },
  lab: { name: '自由实验室', description: '正在等待实验工作台载入。' },
};

export function ModeLoadingSkeleton({ mode, canReload, onReturn }: { mode: LoadingMode; canReload: boolean; onReturn: () => void }) {
  const [elapsed, setElapsed] = useState(false);
  const copy = modeCopy[mode];

  useEffect(() => {
    setElapsed(false);
    const timeout = window.setTimeout(() => setElapsed(true), 8000);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [mode]);

  function reloadMode() {
    if (!canReload) return;
    rememberModeForReload(mode);
    window.location.reload();
  }

  return <section className={`mode-loading mode-loading-${mode}`} aria-label={`正在载入${copy.name}`}>
    <div className="mode-loading-copy" role="status" aria-live="polite" aria-atomic="true">
      <span className="mode-loading-eyebrow">PC WORLD · MODE ENTRY</span>
      <h1>正在载入{copy.name}</h1>
      <p>{copy.description}</p>
    </div>
    <div className="mode-loading-skeleton" aria-hidden="true">
      <div className="mode-loading-rail"><i /><i /><i /><i /></div>
      <div className="mode-loading-main">
        <div className="mode-loading-stage"><i /><i /><i /><i /></div>
        <div className="mode-loading-side"><i /><i /><i /><i /><i /></div>
      </div>
      <div className="mode-loading-foot"><i /><i /><i /></div>
    </div>
    <p className="mode-loading-note">载入完成后会自动进入；如果长时间没有响应，可以手动重载。</p>
    {elapsed && <div className="mode-loading-recovery" role="group" aria-label="载入恢复操作">
      <span role="status" aria-live="polite">载入时间较长。可以继续等待、重新载入此模式，或返回冒险世界。切换模式不会重载页面。</span>
      <button type="button" className="secondary-button" onClick={onReturn}>
        返回冒险世界
      </button>
      <button type="button" className="secondary-button" onClick={reloadMode} disabled={!canReload}>
        {canReload ? '重新载入此模式' : '正在保存进度…'}
      </button>
    </div>}
  </section>;
}
