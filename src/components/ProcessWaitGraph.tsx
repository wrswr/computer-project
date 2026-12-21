type ProcessWaitGraphProps = {
  deadlocked?: boolean;
  blockedProcessCount?: number;
  cycleLength?: number;
};

export function ProcessWaitGraph({ deadlocked = false, blockedProcessCount = 0, cycleLength = 0 }: ProcessWaitGraphProps) {
  const activeCycle = deadlocked && cycleLength >= 2;
  const safeBlockedCount = activeCycle ? blockedProcessCount : 0;

  return (
    <figure className={'process-wait-graph' + (activeCycle ? ' process-wait-graph-active' : ' process-wait-graph-clear')}>
      <figcaption className="process-wait-graph-heading">
        <span><small>线程关系 · 等待图</small><strong>{activeCycle ? '资源未耗尽，进程仍然卡住' : '等待环已解除'}</strong></span>
        <span className="process-wait-graph-count">{safeBlockedCount}<small> 阻塞</small></span>
      </figcaption>
      <div className="process-wait-graph-canvas" role="img" aria-label={activeCycle
        ? `${safeBlockedCount} 个进程形成长度为 ${cycleLength} 的等待环：渲染线程等待覆盖层配置锁，覆盖层线程等待场景锁。`
        : '等待环已断开，当前没有阻塞进程。'}>
        <div className="process-wait-flow process-wait-flow-top">
          <span>{activeCycle ? 'A 等待 B 持有的配置锁' : 'A → B 等待链已解除'}</span>
          {activeCycle ? <i aria-hidden="true"><b>→</b></i> : <small>链路已断开</small>}
        </div>
        <div className="process-wait-nodes">
          <div className="process-wait-node process-wait-node-render">
            <small><i /> THREAD A</small><strong>渲染线程</strong><span>{activeCycle ? '持有 · 场景锁' : '运行中 · 无锁等待'}</span>
          </div>
          <div className="process-wait-node process-wait-node-overlay">
            <small><i /> THREAD B</small><strong>覆盖层线程</strong><span>{activeCycle ? '持有 · 配置锁' : '运行中 · 无锁等待'}</span>
          </div>
        </div>
        <div className="process-wait-flow process-wait-flow-bottom">
          <span>{activeCycle ? 'B 等待 A 持有的场景锁' : 'B → A 等待链已解除'}</span>
          {activeCycle ? <i aria-hidden="true"><b>←</b></i> : <small>链路已断开</small>}
        </div>
      </div>
      <div className="process-wait-graph-foot" aria-live="polite">
        <i />
        <span>{activeCycle
          ? `A 等 B 释放配置锁，B 等 A 释放场景锁 · 环长 ${cycleLength}`
          : '环中线程已可继续运行 · CPU 与 GPU 配置保持不变'}</span>
      </div>
      <p className="process-wait-graph-note">箭头从等待者指向锁持有者。闭环说明双方都在等对方释放资源；单纯增加 CPU、GPU 或内存无法打断这条等待链。</p>
    </figure>
  );
}
