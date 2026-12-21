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

/** Narrative consequences only shown after the corresponding island is completed. */
export const adventureRestoration: Record<AdventureWorld, string> = {
  cpu: '核心钟塔重新响应，等待中的任务开始穿过钟塔广场。',
  gpu: '高空灯塔恢复稳定，群岛上空重新出现清晰的导航影像。',
  memory: '记忆舱重新亮起，避难站的数据开始有序流动。',
  storage: '补给列车再次出发，工作站收到了前线需要的资料。',
  cooling: '冷却塔重新送出气流，岛上的热雾逐渐散开。',
  psu: '能源塔稳定供电，远征队终于能维持中继站的灯光。',
  motherboard: '主板中继站恢复响应，断开的群岛航线重新连接。',
  case: '避难站外壳恢复，站内的空气航道重新畅通。',
  network: '远端小队的回报终于抵达，电台收到了下一段坐标。',
  firmware: '启动塔放行了控制信号，系统大厅收到了交接通知。',
  operatingSystem: '系统大厅重新点亮，队伍可以继续追踪设备信号。',
  driver: '设备作战节点重新响应，导航塔收到最后一段联络信号。',
  display: '导航塔恢复画面，十三座岛屿的航线在群岛上空连成整网。',
};

export const chapterMotivation: Record<string, string> = {
  '01': '先让工作站处理、保存并传递数据，远征队才能继续穿越群岛。',
  '02': '工作站恢复运转后，队伍要守住冷却和供电，让中继站持续在线。',
  '03': '中继恢复后，沿避难站与远端通信航线追踪失联的队伍。',
  '04': '最后的信号进入启动与显示链路，队伍需要逐段恢复系统响应。',
};

export function chapterForWorld(world: AdventureWorld): AdventureChapter {
  return adventureChapters.find((chapter) => chapter.worlds.includes(world)) ?? adventureChapters[0];
}
