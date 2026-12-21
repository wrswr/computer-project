import { useState } from 'react';
import { useDialogFocus } from './useDialogFocus';

type NewPlayerGuideProps = {
  open: boolean;
  onFinish: () => void;
};

const guideSteps = [
  { title: '选一座岛，接下战区委托', body: '从主板群岛上选择已连通的区域。完成当前突入后，新的航线会亮起。', label: '部署小队', example: '地图上的闪光节点就是下一处战场。' },
  { title: '扫描战场，收集异常信号', body: '现场读数会随着模拟负载变化。每次扫描都要花时间，记得为突入和抢修留出行动窗口。', label: '战术侦察', example: '多扫一处，就少一秒抢修时间。' },
  { title: '锁定节点，选择突入路线', body: '推进交火确认目标区。稳态方案保住性能；抢时方案可降画质、缩负载或留下节点磨损，省下行动时间但会影响评级。', label: '突入与抢修', example: '有限时间里，在速度、风险与评级之间做选择。' },
  { title: '拿下区域，再战更高评级', body: '每次突破都会记录评级并开放后续挑战。还可进入性能擂台、硬件防线、启动密室、装机联赛和真人竞技。', label: '推进战役', example: '门诊委托、情报档案与自由实验都是可选玩法。' },
];

export function NewPlayerGuide({ open, onFinish }: NewPlayerGuideProps) {
  const [step, setStep] = useState(0);
  const dialogRef = useDialogFocus(open, onFinish, '.guide-next');

  if (!open) return null;

  const current = guideSteps[step];
  const isLast = step === guideSteps.length - 1;

  return (
    <div className="guide-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="guide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        aria-describedby="guide-body"
      >
        <div className="guide-topline">
          <div className="guide-brand"><span>◈</span> PC WORLD <i>EXPEDITION BRIEF</i></div>
          <button className="guide-skip" onClick={onFinish}>跳过指南</button>
        </div>
        <div className="guide-progress" aria-label={`第 ${step + 1} 步，共 ${guideSteps.length} 步`}>
          {guideSteps.map((item, index) => (
            <i key={item.label} className={index <= step ? 'guide-progress-active' : ''} />
          ))}
        </div>
        <div className="guide-step-label">远征简报 · {current.label}</div>
        <h2 id="guide-title">{current.title}</h2>
        <p id="guide-body">{current.body}</p>
        <div className="guide-example">
          <span className="guide-example-icon" aria-hidden="true">{String(step + 1).padStart(2, '0')}</span>
          <span>{current.example}</span>
        </div>
        <div className="guide-actions">
          <button
            className="guide-back"
            onClick={() => setStep((currentStep) => Math.max(0, currentStep - 1))}
            disabled={step === 0}
          >
            上一步
          </button>
          <span className="guide-count">{step + 1} / {guideSteps.length}</span>
          <button
            className="primary-button guide-next"
            onClick={() => isLast ? onFinish() : setStep((currentStep) => currentStep + 1)}
          >
            {isLast ? '开始远征' : '继续'} <span>→</span>
          </button>
        </div>
      </section>
    </div>
  );
}
