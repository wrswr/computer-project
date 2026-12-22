import { useEffect, useState } from 'react';
import type { RealPcAssemblyDirection } from '../game/real-pc-assembly';
import './CpuSocketPractice.css';

type CpuSocketPracticeProps = {
  direction: RealPcAssemblyDirection;
  canAct: boolean;
  blocker: string;
  active: boolean;
  progress: number;
  onStart: () => void;
  onRestart: () => void;
  onClose: () => void;
};

type PracticeStep = 'release' | 'frame' | 'orientation' | 'ready' | 'moving' | 'complete';

export function CpuSocketPractice({ direction, canAct, blocker, active, progress, onStart, onRestart, onClose }: CpuSocketPracticeProps) {
  const [step, setStep] = useState<PracticeStep>(() => active ? 'moving' : 'release');
  const [feedback, setFeedback] = useState('先查看插座压框，再核对处理器方向。');
  const complete = direction === 'remove' ? progress <= 0.001 : progress >= 0.999;

  useEffect(() => {
    setStep('release');
    setFeedback('先查看插座压框，再核对处理器方向。');
  }, [direction]);

  useEffect(() => {
    if (active) setStep('moving');
    else if (!active && step === 'moving') setStep(complete ? 'complete' : 'ready');
  }, [active, complete, step]);

  const actionLabel = direction === 'remove' ? '按虚拟路径拆下 CPU' : '按虚拟路径装入 CPU';
  return <section className="cpu-socket-practice" aria-labelledby="cpu-socket-practice-title">
    <header className="cpu-socket-practice__header">
      <div>
        <span className="cpu-socket-practice__eyebrow">GUIDED SOCKET PRACTICE</span>
        <h3 id="cpu-socket-practice-title">CPU 插座分步练习</h3>
      </div>
      <button type="button" className="cpu-socket-practice__close" onClick={onClose}>退出分步</button>
    </header>
    <p className="cpu-socket-practice__boundary">
      方向图为通用教学示意。当前 ATX 模型的压框没有独立活动部件，CPU 动画沿虚拟路径移动，不验证真实落座或闭盖。
    </p>
    <div className="cpu-socket-practice__layout">
      <div className={`cpu-socket-practice__diagram${step === 'orientation' || step === 'ready' || step === 'moving' || step === 'complete' ? ' is-open' : ''}`} role="img"
        aria-label="CPU 角标与插座角标对应，两侧缺口同向的俯视教学示意">
        <span className="cpu-socket-practice__lever">释放拉杆 · {step === 'release' ? '锁定' : '已释放'}</span>
        <div className={`cpu-socket-practice__plate${step === 'frame' ? ' is-closed' : ''}`}>
          <span>压框示意 · {step === 'release' || step === 'frame' ? '闭合' : '打开'}</span>
        </div>
        <div className="cpu-socket-practice__socket">
          <span className="cpu-socket-practice__board-mark">▲ 插座角标</span>
          <span className="cpu-socket-practice__cpu">
            <i aria-hidden="true">▲</i>
            <b>CPU 角标</b>
            <em>缺口</em>
          </span>
          <span className="cpu-socket-practice__notch cpu-socket-practice__notch--left" />
          <span className="cpu-socket-practice__notch cpu-socket-practice__notch--right" />
        </div>
      </div>
      <ol className="cpu-socket-practice__steps" aria-label="CPU 插座教学步骤">
        <li aria-current={step === 'release' ? 'step' : undefined} className={step === 'release' ? 'is-current' : 'is-done'}>
          <strong>释放拉杆</strong><span>确认外接电源已断开后，抬起释放杆。</span>
        </li>
        <li aria-current={step === 'frame' ? 'step' : undefined} className={step === 'frame' ? 'is-current' : step === 'orientation' || step === 'ready' || step === 'moving' || step === 'complete' ? 'is-done' : ''}>
          <strong>打开压框</strong><span>释放拉杆后再翻开压框。</span>
        </li>
        <li aria-current={step === 'orientation' ? 'step' : undefined} className={step === 'orientation' ? 'is-current' : step === 'ready' || step === 'moving' || step === 'complete' ? 'is-done' : ''}>
          <strong>核对方向</strong><span>角标对应，缺口同向。不要旋转或强压。</span>
        </li>
        <li aria-current={step === 'ready' || step === 'moving' ? 'step' : undefined} className={step === 'complete' ? 'is-done' : step === 'ready' || step === 'moving' ? 'is-current' : ''}>
          <strong>{direction === 'remove' ? '垂直提起' : '垂直轻放'}</strong><span>最后调用工坊原有 CPU 拆装动作。</span>
        </li>
      </ol>
    </div>
    {blocker && <p className="cpu-socket-practice__blocker" role="status">{blocker}</p>}
    <div className="cpu-socket-practice__actions" role="group" aria-label="CPU 插座教学操作">
      {step === 'release' && <button type="button" disabled={!canAct} onClick={() => {
        if (!canAct) return;
        setStep('frame');
        setFeedback('示意拉杆已释放。现在才可以打开压框。');
      }}>确认释放拉杆</button>}
      {step === 'frame' && <button type="button" onClick={() => {
        setStep('orientation');
        setFeedback('教学压框已打开。下一步核对 CPU 角标与缺口。');
      }}>确认压框已打开</button>}
      {step === 'orientation' && <>
        <button type="button" onClick={() => {
          setStep('ready');
          setFeedback('方向判断正确。角标对应且缺口同向后，才继续垂直操作。');
        }}>角标对应、缺口同向</button>
        <button type="button" className="is-mistake" onClick={() => setFeedback(direction === 'remove'
          ? '不要扭转或侧拉 CPU。确认角标与缺口方向后，再沿垂直于主板的方向提起。'
          : '方向不符时不能旋转硬压。先对齐角标并检查两侧缺口。')}>
          {direction === 'remove' ? '扭转后拔出' : '旋转半圈后压入'}
        </button>
      </>}
      {(step === 'ready' || step === 'moving') && <button type="button" disabled={!canAct || active} onClick={() => {
        if (step !== 'ready' || !canAct || active) return;
        onStart();
        setStep('moving');
      }}>{active ? 'CPU 正在沿虚拟路径移动…' : actionLabel}</button>}
      {step === 'complete' && <>
        <span className="cpu-socket-practice__complete" role="status">
          {direction === 'remove' ? 'CPU 虚拟部件已移至托盘。' : 'CPU 虚拟部件已移至主板位置；压框仍未独立闭合或验收。'}
        </span>
        <button type="button" onClick={() => { onRestart(); setStep('release'); setFeedback('重新开始方向与压框步骤练习。'); }}>再练一次</button>
      </>}
    </div>
    <p className="cpu-socket-practice__feedback" role="status" aria-live="polite" aria-atomic="true">{feedback}</p>
    <small className="cpu-socket-practice__hint">退出分步后仍可使用原有逐件拆装与一键装拆。教学选择不写入成绩或存档。</small>
  </section>;
}
