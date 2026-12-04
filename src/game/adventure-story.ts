import type { AdventureMission } from './adventure-mission';

export type AdventureWorld = AdventureMission['world'];

export type AdventureChapter = {
  number: string;
  title: string;
  worlds: readonly AdventureWorld[];
};

export const adventureChapters: readonly AdventureChapter[] = [
  { number: '01', title: '失控的工作站', worlds: ['cpu', 'gpu', 'memory', 'storage'] },
  { number: '02', title: '暴风能源线', worlds: ['cooling', 'psu', 'motherboard'] },
  { number: '03', title: '断链前哨', worlds: ['case', 'network', 'firmware'] },
  { number: '04', title: '重启黎明', worlds: ['operatingSystem', 'driver', 'display'] },
];

export const adventureDispatch: Record<AdventureWorld, string> = {
  cpu: '小麦：救援频道只剩最后一格电。工作站核心失控，先替这座岛接回第一条航线。',
  gpu: '小麦：高空灯塔还亮着，画面信号却在抖。噪潮正在靠近，别让这座岛沉下去。',
  memory: '小麦：记忆晶体的灯一盏盏熄灭，避难舱里的数据开始挤成一团。',
  storage: '小麦：补给列车停在轨道上。工作站刚刚恢复的信号，正被一股陌生噪声追踪。',
  cooling: '小麦：热雾越过海面了。群岛的风扇都在呼叫，我们得先守住能源线。',
  psu: '小麦：能源塔每隔几秒就暗一次。那道噪声在随着负载变强，正在逼近中枢。',
  motherboard: '小麦：主板中继站失去回应。它一旦沉默，散落各岛的信号就再也接不起来。',
  case: '小麦：避难站外壳被残骸撞开，岛内几条空气航道也被堵住了。',
  network: '小麦：远端小队的回报不断迟到。我们终于收到一段坐标——源头就在启动塔方向。',
  firmware: '小麦：启动塔收到供电，却没把控制权交给下一段。塔顶的噪声比刚才更近了。',
  operatingSystem: '小麦：固件灯已经放行，系统大厅仍然一片漆黑。我们只剩最后几座信标。',
  driver: '小麦：设备信号已经抵达，可作战节点没有回应。坚持住，群岛的总线正在重连。',
  display: '小麦：最后一座导航塔回应了。云层背后有个巨大影子，正沿着刚亮起的信号逼近。',
};

export function chapterForWorld(world: AdventureWorld): AdventureChapter {
  return adventureChapters.find((chapter) => chapter.worlds.includes(world)) ?? adventureChapters[0];
}
