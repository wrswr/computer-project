import { adventureChapters, adventureDispatch, adventureRestoration, chapterForWorld, chapterMotivation, type AdventureWorld } from '../game/adventure-story';
import './AdventureCampaignMapStory.css';

type Props = {
  completed: readonly string[];
  unlocked: readonly AdventureWorld[];
  selected: AdventureWorld;
  titles: Partial<Record<AdventureWorld, string>>;
  onVisit: (world: AdventureWorld) => void;
};

export function AdventureCampaignMapStory({ completed, unlocked, selected, titles, onVisit }: Props) {
  const restored = new Set(completed);
  const order = adventureChapters.flatMap(chapter => chapter.worlds);
  const lastRestored = [...order].reverse().find(world => restored.has(world));
  const next = order.find(world => unlocked.includes(world) && !restored.has(world));
  const nextChapter = next ? chapterForWorld(next) : null;
  return <section className="adventure-campaign-map-story" aria-label="群岛航线日志">
    <header><span>远征电台 · 航线日志</span><strong>群岛恢复进度</strong><b>{order.filter(world => restored.has(world)).length} / {order.length}</b></header>
    <details className="adventure-story-progress">
    <summary>查看四章航线进度</summary>
    <ol className="adventure-story-chapters">
      {adventureChapters.map(chapter => {
        const count = chapter.worlds.filter(world => restored.has(world)).length;
        const available = chapter.worlds.some(world => unlocked.includes(world));
        return <li key={chapter.number} className={count === chapter.worlds.length ? 'is-restored' : available ? 'is-available' : 'is-locked'}>
          <span>第 {chapter.number} 章</span>
          <strong>{available ? chapter.title : '航线未抵达'}</strong>
          <small>{count} / {chapter.worlds.length} 信标</small>
        </li>;
      })}
    </ol>
    </details>
    <div className="adventure-story-dispatches">
      <div><span>航线恢复记录</span><p>{lastRestored ? adventureRestoration[lastRestored] : '群岛信号尚未接通。第一座信标等待远征队回应。'}</p></div>
      {next && nextChapter && <div>
        <span>下一次出击 · 第 {nextChapter.number} 章</span>
        <strong>{titles[next] ?? nextChapter.title}</strong>
        <p>{chapterMotivation[nextChapter.number]} {adventureDispatch[next]}</p>
        {selected !== next
          ? <button type="button" onClick={() => onVisit(next)}>前往下一站简报 →</button>
          : <small>当前已选中此战区，可从地图简报开始任务。</small>}
      </div>}
      {!next && <div><span>航线状态</span><strong>群岛航线已全部恢复</strong><p>可以回访已完成战区，挑战更高评级。</p></div>}
    </div>
  </section>;
}
