type ProcessSchedulerQueueProps = {
  starved?: boolean;
  foregroundSharePercent?: number;
  queueDelayMs?: number;
};

export function ProcessSchedulerQueue({
  starved = false,
  foregroundSharePercent = starved ? 18 : 72,
  queueDelayMs = starved ? 480 : 18,
}: ProcessSchedulerQueueProps) {
  const foregroundSlices = Math.max(0, Math.min(10, Math.round(foregroundSharePercent / 10)));
  const label = starved
    ? `进程调度饥饿：后台采集任务为高优先级，游戏前台只获得 ${foregroundSharePercent}% CPU 时间片，队列等待 ${queueDelayMs} 毫秒。`
    : `进程调度已恢复：游戏前台获得 ${foregroundSharePercent}% CPU 时间片，队列等待 ${queueDelayMs} 毫秒；后台采集任务仍在运行。`;

  return (
    <figure className={'process-scheduler-queue' + (starved ? ' process-scheduler-starved' : ' process-scheduler-balanced')}>
      <figcaption className="process-scheduler-heading">
        <span><small>调度台 · READY QUEUE</small><strong>{starved ? '前台线程被挤在队尾' : '时间片回到前台战区'}</strong></span>
        <span className="process-scheduler-delay">{queueDelayMs}<small> ms 等待</small></span>
      </figcaption>
      <div className="process-scheduler-board" role="img" aria-label={label}>
        <div className="process-scheduler-lane process-scheduler-foreground">
          <span className="process-scheduler-lane-tag">FRONTLINE / 前台</span>
          <strong>战区渲染线程</strong>
          <small>就绪，等待 CPU 时间片</small>
          <b>{foregroundSharePercent}%</b>
          <div className="process-scheduler-queue-dots" aria-hidden="true">
            {Array.from({ length: starved ? 4 : 1 }, (_, index) => <i key={index} />)}
          </div>
        </div>
        <div className="process-scheduler-core">
          <small>CPU CORE</small>
          <strong>{starved ? '采集服务' : '游戏线程'}</strong>
          <span>正在执行</span>
        </div>
        <div className="process-scheduler-lane process-scheduler-background">
          <span className="process-scheduler-lane-tag">BACKGROUND / 后台</span>
          <strong>训练采集服务</strong>
          <small>{starved ? '高优先级 · 连续抢占' : '普通优先级 · 继续运行'}</small>
          <b>{100 - foregroundSharePercent}%</b>
        </div>
        <div className="process-scheduler-timeline" aria-hidden="true">
          <span>CPU 时间片</span>
          <div>{Array.from({ length: 10 }, (_, index) => (
            <i className={index < foregroundSlices ? 'slice-frontline' : 'slice-background'} key={index} />
          ))}</div>
          <small>{foregroundSlices}/10 给到游戏前台</small>
        </div>
      </div>
      <div className="process-scheduler-foot" aria-live="polite">
        <i />
        <span>{starved
          ? '线程处于就绪态，不是在等待锁；把有证据的后台任务调回普通优先级。'
          : '前台线程获得足够时间片；采集服务与硬件仍保持原状。'}</span>
      </div>
      <p className="process-scheduler-note">本图与时间片比例属于确定性教学模型，不是 Windows/Linux 调度器的通用数值。</p>
    </figure>
  );
}
