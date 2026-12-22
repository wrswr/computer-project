import { adventureChapters, type AdventureWorld } from '../game/adventure-story';
import {
  chapterRoutes, narrativeChapter, type NarrativeChapter, type NarrativeChoice, type NarrativeRoutes,
} from '../game/adventure-chapter-routes';
import './AdventureNarrativeChoices.css';

export function AdventureNarrativeChoices({ unlocked, completed, routes, persistent, onChoose }: {
  unlocked: readonly AdventureWorld[];
  completed: readonly string[];
  routes: NarrativeRoutes;
  persistent: boolean;
  onChoose: (chapter: NarrativeChapter, choice: NarrativeChoice) => void;
}) {
  return <section className="adventure-narrative-choices" aria-label="章节电台抉择">
    <header><span>远征电台</span><strong>章节通讯与救援</strong></header>
    <p>为各章选择一条叙事路线。选择只改变电台对白和章节回顾，可随时改选。</p>
    {!persistent && <p role="status">本机存储不可用，当前选择仅在本次打开期间保留。</p>}
    {adventureChapters.filter(chapter => chapter.worlds.some(world => unlocked.includes(world))).map(chapter => {
      const number = narrativeChapter(chapter.number);
      if (!number) return null;
      const selected = routes[number];
      const finished = chapter.worlds.every(world => completed.includes(world));
      return <details key={number} className="adventure-narrative-chapter">
        <summary>第 {number} 章 · {chapter.title} <small>{selected ? chapterRoutes[number][selected].title : '尚未选择'}</small></summary>
        <div role="group" aria-label={chapter.title + '路线选择'}>
          {(['first', 'second'] as const).map(choice => <button key={choice} type="button"
            aria-pressed={selected === choice} onClick={() => onChoose(number, choice)}>
            <strong>{chapterRoutes[number][choice].title}</strong><span>{chapterRoutes[number][choice].brief}</span>
          </button>)}
        </div>
        {selected && <p role="status">{finished ? chapterRoutes[number][selected].followup : '路线已记录。完成本章后可查看对应回顾。'}</p>}
      </details>;
    })}
  </section>;
}
