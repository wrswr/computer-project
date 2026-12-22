export const narrativeChapters = ['01', '02', '03', '04'] as const;
export type NarrativeChapter = typeof narrativeChapters[number];
export type NarrativeChoice = 'first' | 'second';
export type NarrativeRoutes = Partial<Record<NarrativeChapter, NarrativeChoice>>;

type Route = { title: string; brief: string; followup: string };
export const chapterRoutes: Record<NarrativeChapter, Record<NarrativeChoice, Route>> = {
  '01': {
    first: { title: '优先广播导航', brief: '让灯塔向迷航工作站广播坐标。', followup: '小麦：导航广播穿过了噪潮，迷航站回报已找到航道。下一站可以沿信号继续追踪。' },
    second: { title: '派米卡接应', brief: '让维修无人机接应滞留在补给轨道的队员。', followup: '米卡：滞留队员已回到补给舱，带回了沿途的电台记录。下一站继续沿记录追踪噪声。' },
  },
  '02': {
    first: { title: '维持中继通讯', brief: '优先让能源站的应急电台保持联络。', followup: '小麦：中继站转发了各岛的报平安讯息。远端航线的坐标已由电台送回。' },
    second: { title: '接应冷却站人员', brief: '派出救援艇接回热雾边缘的值守人员。', followup: '米卡：值守人员已登艇，他们画出了热雾中的安全航道。我们沿航道前往断链前哨。' },
  },
  '03': {
    first: { title: '建立远端呼叫窗口', brief: '与失联小队约定短时联络窗口。', followup: '小麦：远端小队在窗口内回传了位置，启动塔已收到我们即将抵达的通知。' },
    second: { title: '护送避难站撤离', brief: '让救援艇先带避难站人员离开干扰区。', followup: '米卡：避难站人员已安全转移，他们交出了最后收到的坐标。启动塔就在航道尽头。' },
  },
  '04': {
    first: { title: '广播群岛恢复讯息', brief: '将恢复进度广播到每座已接通的岛。', followup: '小麦：群岛电台依次回应，最后一座导航塔正把恢复讯息送上天际。' },
    second: { title: '集结最后的救援队', brief: '通知各站救援队在安全航道集结。', followup: '米卡：救援队已在安全航道会合。导航塔的灯亮起，大家终于能看见彼此。' },
  },
};

export function narrativeChapter(number: string): NarrativeChapter | undefined {
  return narrativeChapters.find(chapter => chapter === number);
}

const storageKey = 'pc-world:adventure-chapter-routes:v1';

export function readNarrativeRoutes(): NarrativeRoutes {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || !('version' in saved) || saved.version !== 1 ||
        !('choices' in saved) || !saved.choices || typeof saved.choices !== 'object') return {};
    const choices = saved.choices as Record<string, unknown>;
    const result: NarrativeRoutes = {};
    for (const chapter of narrativeChapters) {
      const choice = choices[chapter];
      if (choice === 'first' || choice === 'second') result[chapter] = choice;
    }
    return result;
  } catch { return {}; }
}

export function saveNarrativeRoutes(choices: NarrativeRoutes): boolean {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({ version: 1, choices }));
    return true;
  } catch { return false; }
}
