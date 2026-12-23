import { useEffect, useState } from 'react';
import type { AdventureWorld } from '../game/adventure-story';
import { readDueTransferPracticeReminders } from '../game/adventure-transfer-reminders';
import './AdventureDueTransferReminders.css';

type Props = {
  accessibleWorlds: readonly AdventureWorld[];
  titles: Partial<Record<AdventureWorld, string>>;
  onVisit: (world: AdventureWorld) => void;
};

export function AdventureDueTransferReminders({ accessibleWorlds, titles, onVisit }: Props) {
  const [snapshot, setSnapshot] = useState(() => readDueTransferPracticeReminders());

  useEffect(() => {
    const refresh = () => setSnapshot(readDueTransferPracticeReminders());
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'pc-world:adventure-transfer-reminders:v1' || event.key === null) refresh();
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const dueWorlds = snapshot.worlds.filter(world => accessibleWorlds.includes(world));
  if (!snapshot.available) return <aside className="adventure-due-reminders" aria-label="本机复练提醒状态">
    <strong>本机复练提醒暂不可用</strong><span>浏览器本机存储无法读取；地图不会推测或显示到期战区。</span>
  </aside>;
  if (dueWorlds.length === 0) return null;
  return <aside className="adventure-due-reminders" aria-label="到期的本机复练">
    <div><strong>复练提醒已到期</strong><span>选择一个已开放战区查看练习，不会自动开始。</span></div>
    <ul>{dueWorlds.map(world => <li key={world}>
      <button type="button" onClick={() => onVisit(world)}>{titles[world] ?? '已开放战区'} · 打开独立练习 <span aria-hidden="true">→</span></button>
    </li>)}</ul>
  </aside>;
}
