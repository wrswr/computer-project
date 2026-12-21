import { adventureDispatch, adventureRestoration, chapterForWorld, chapterMotivation, type AdventureChapter, type AdventureWorld } from '../game/adventure-story';
import './AdventureChapterVictory.css';

type Props = {
  chapter: AdventureChapter;
  completed: readonly string[];
  selected: AdventureWorld;
  nextWorld: AdventureWorld | null;
  titles: Partial<Record<AdventureWorld, string>>;
  onVisit: (world: AdventureWorld) => void;
};

export function AdventureChapterVictory({ chapter, completed, selected, nextWorld, titles, onVisit }: Props) {
  const restored = new Set(completed);
  const count = chapter.worlds.filter((world) => restored.has(world)).length;
  const revisits = chapter.worlds.filter((world) => restored.has(world) && world !== selected);
  return <section className="adventure-chapter-victory" aria-label="本章航线恢复">
    <div className="adventure-chapter-victory-heading">
      <div><span>第 {chapter.number} 章 · 航线恢复</span><strong>{chapter.title}</strong></div>
      <b>{count} / {chapter.worlds.length}</b>
    </div>
    <div className="adventure-chapter-beacons" aria-label={`本章已恢复 ${count} 个信标，共 ${chapter.worlds.length} 个`}>
      {chapter.worlds.map((world, index) => <span key={world} aria-hidden="true" className={restored.has(world) ? 'is-restored' : ''}>
        {restored.has(world) ? '✓' : String(index + 1).padStart(2, '0')}
      </span>)}
    </div>
    <p className="adventure-chapter-victory-radio"><b>小麦 · 电台</b> {count === chapter.worlds.length
      ? '本章信标全部恢复，队伍可以沿航线继续前进。' : '本区信标已恢复，继续接通本章剩余航线。'}</p>
    {restored.has(selected) && <p className="adventure-chapter-victory-radio"><b>世界变化</b> {adventureRestoration[selected]}</p>}
    {nextWorld && <div className="adventure-chapter-next">
      <span>下一站 · {titles[nextWorld] ?? '已连通战区'}</span>
      {chapterForWorld(nextWorld).number !== chapter.number && <p>下一章 · {chapterForWorld(nextWorld).title} · {chapterMotivation[chapterForWorld(nextWorld).number]}</p>}
      <p>{adventureDispatch[nextWorld]}</p>
    </div>}
    {revisits.length > 0 && <details className="adventure-chapter-revisits">
      <summary>回访本章已恢复战区 · {revisits.length}</summary>
      <div>{revisits.map((world) => <button key={world} type="button" onClick={() => onVisit(world)}>
        {titles[world] ?? '已恢复战区'} <span aria-hidden="true">→</span>
      </button>)}</div>
    </details>}
  </section>;
}
