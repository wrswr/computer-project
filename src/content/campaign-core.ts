import { lessons } from './lessons';
import type { GameCase } from '../game/types';

export type CampaignChapter = {
  id: string;
  title: string;
  summary: string;
  lessonId: string;
  caseIds: string[];
};

export type CampaignCaseIndexEntry = Pick<GameCase, 'id' | 'name'> & {
  repair: Pick<GameCase['repair'], 'workflow' | 'domain'>;
  deviceFormFactor?: GameCase['deviceFormFactor'];
};

export const campaignChapters: CampaignChapter[] = [
  {
    id: 'CH-01',
    title: '让画面跑起来',
    summary: '沿着 CPU、GPU 和散热的因果链，找出掉帧根源。',
    lessonId: 'HW-01',
    caseIds: ['PC-014', 'PC-021', 'PC-032', 'PC-091'],
  },
  {
    id: 'CH-02',
    title: '理解数据瓶颈',
    summary: '区分运行内存、页面文件和长期存储的读取延迟。',
    lessonId: 'HW-02',
    caseIds: ['PC-044', 'PC-057', 'PC-088', 'PC-089'],
  },
  {
    id: 'CH-03',
    title: '看懂平台连接',
    summary: '从插槽、固件和部件自检判断主板平台问题，并学习固件恢复。',
    lessonId: 'HW-03',
    caseIds: ['PC-078', 'PC-161'],
  },
  {
    id: 'CH-04',
    title: '完成稳定整机',
    summary: '综合检查供电、机箱风道、兼容性、稳定性与能效。',
    lessonId: 'HW-04',
    caseIds: ['PC-066', 'PC-083', 'PC-101', 'PC-102', 'PC-103', 'PC-104', 'PC-105', 'PC-106', 'PC-107', 'PC-108', 'PC-109', 'PC-110', 'PC-111', 'PC-112', 'PC-113', 'PC-114', 'PC-115', 'PC-116', 'PC-117', 'PC-118', 'PC-119', 'PC-120', 'PC-121', 'PC-122', 'PC-123', 'PC-124', 'PC-125', 'PC-126', 'PC-127', 'PC-128', 'PC-129', 'PC-130', 'PC-131', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146', 'PC-147', 'PC-148', 'PC-151', 'PC-152', 'PC-163', 'PC-153', 'PC-154'],
  },
  {
    id: 'CH-05',
    title: 'CPU 高速缓存',
    summary: '通过重复、顺序与随机访问对照，观察缓存命中如何减少等待。',
    lessonId: 'HW-CACHE-01',
    caseIds: [],
  },
  {
    id: 'CH-06',
    title: '破解进程等待环',
    summary: '从线程等待图和应用版本记录定位软件死锁，恢复虚拟战区响应。',
    lessonId: 'OS-CONCURRENCY-01',
    caseIds: ['PC-155'],
  },
  {
    id: 'CH-07',
    title: '抢回前台时间片',
    summary: '区分线程死锁与高优先级任务饥饿，用调度队列证据恢复游戏响应。',
    lessonId: 'OS-SCHEDULER-01',
    caseIds: ['PC-156'],
  },
  {
    id: 'CH-08',
    title: '守护素材仓',
    summary: '分辨 SSD 介质退化、控制器过热与 PCIe 链路问题，先保护素材再更换存储。',
    lessonId: 'HW-STORAGE-01',
    caseIds: ['PC-157'],
  },
  {
    id: 'CH-09',
    title: '修复供电与内存故障',
    summary: '区分内存模组退化和电源持续输出衰减，按安全步骤更换并复测。',
    lessonId: 'HW-04',
    caseIds: ['PC-158', 'PC-159'],
  },
  {
    id: 'CH-10',
    title: '修复游戏与外设运行路径',
    summary: '区分单游戏帧率配置、USB 外设驱动延迟、全局设置和硬件故障，只改有证据支持的目标配置。',
    lessonId: 'OS-GAME-PROFILE-01',
    caseIds: ['PC-160', 'PC-162'],
  },
  {
    id: 'CH-11',
    title: '穿过启动驱动关口',
    summary: '用启动日志区分存储控制器驱动加载失败、引导配置损坏和物理磁盘故障。',
    lessonId: 'HW-03',
    caseIds: ['PC-164'],
  },
];

export const campaignCaseIds = campaignChapters.flatMap((chapter) => chapter.caseIds);
export function buildCampaignCases(caseCatalog: readonly GameCase[]) {
  return campaignCaseIds
    .map((id) => caseCatalog.find((gameCase) => gameCase.id === id))
    .filter((gameCase) => gameCase !== undefined);
}

export function buildCampaignCaseIndex(caseCatalog: readonly CampaignCaseIndexEntry[]) {
  const byId = new Map(caseCatalog.map((entry) => [entry.id, entry]));
  return campaignCaseIds
    .map((id) => byId.get(id))
    .filter((entry): entry is CampaignCaseIndexEntry => entry !== undefined);
}
export function isChapterComplete(
  chapter: CampaignChapter,
  completedLessonIds: string[],
  completedCaseIds: string[],
) {
  return completedLessonIds.includes(chapter.lessonId) &&
    chapter.caseIds.every((caseId) => completedCaseIds.includes(caseId));
}

export function getCompletedChapterIds(completedLessonIds: string[], completedCaseIds: string[]) {
  return campaignChapters
    .filter((chapter) => isChapterComplete(chapter, completedLessonIds, completedCaseIds))
    .map((chapter) => chapter.id);
}

export function getUnlockedLessonIndex(completedLessonIds: string[], _completedCaseIds: string[]) {
  const firstIncompleteIndex = lessons.findIndex((lesson) => !completedLessonIds.includes(lesson.id));
  return firstIncompleteIndex < 0 ? lessons.length - 1 : firstIncompleteIndex;
}

const casePrerequisites: Record<string, string[]> = {
  'PC-014': [],
  'PC-021': ['PC-014'],
  'PC-032': ['PC-021'],
  'PC-091': ['PC-032'],
  // Existing cases stay unlocked on their previous path for saved players.
  'PC-044': ['PC-032'],
  'PC-057': ['PC-044'],
  'PC-088': ['PC-057'],
  'PC-089': ['PC-088'],
  'PC-078': ['PC-089'],
  'PC-066': ['PC-078'],
  'PC-083': ['PC-066'],
  'PC-101': ['PC-083'],
  'PC-102': ['PC-101'],
  'PC-103': ['PC-102'],
  'PC-104': ['PC-103'],
  'PC-105': ['PC-104'],
  'PC-106': ['PC-105'],
  'PC-107': ['PC-106'],
  'PC-108': ['PC-107'],
  'PC-109': ['PC-108'],
  'PC-110': ['PC-109'],
  'PC-111': ['PC-110'],
  'PC-112': ['PC-111'],
  'PC-113': ['PC-112'],
  'PC-114': ['PC-113'],
  'PC-115': ['PC-114'],
  'PC-116': ['PC-115'],
  'PC-117': ['PC-116'],
  'PC-118': ['PC-117'],
  'PC-119': ['PC-118'],
  'PC-120': ['PC-119'],
  'PC-121': ['PC-120'],
  'PC-122': ['PC-121'],
  'PC-123': ['PC-122'],
  'PC-124': ['PC-123'],
  'PC-125': ['PC-124'],
  'PC-126': ['PC-125'],
  'PC-127': ['PC-126'],
  'PC-128': ['PC-127'],
  'PC-129': ['PC-128'],
  'PC-130': ['PC-129'],
  'PC-131': ['PC-130'],
  'PC-132': ['PC-131'],
  'PC-133': ['PC-132'],
  'PC-134': ['PC-133'],
  'PC-135': ['PC-134'],
  'PC-136': ['PC-135'],
  'PC-137': ['PC-136'],
  'PC-138': ['PC-137'],
  'PC-139': ['PC-138'],
  'PC-140': ['PC-139'],
  'PC-141': ['PC-140'],
  'PC-142': ['PC-141'],
  'PC-143': ['PC-142'],
  'PC-144': ['PC-143'],
  'PC-145': ['PC-144'],
  'PC-146': ['PC-145'],
  'PC-147': ['PC-146'],
  'PC-148': ['PC-147'],
  'PC-151': ['PC-148'],
  'PC-152': ['PC-151'],
  'PC-163': ['PC-152'],
  'PC-153': ['PC-152'],
  'PC-154': ['PC-153'],
  'PC-155': ['PC-154'],
  'PC-156': ['PC-155'],
  'PC-157': ['PC-156'],
  'PC-158': ['PC-157'],
  'PC-159': ['PC-158'],
  'PC-160': ['PC-159'],
  'PC-161': ['PC-078'],
  'PC-162': ['PC-160'],
  'PC-164': ['PC-107'],
};

export function isCaseUnlocked(
  caseId: string,
  _completedLessonIds: string[],
  completedCaseIds: string[],
) {
  if (completedCaseIds.includes(caseId)) return true;
  const prerequisites = casePrerequisites[caseId];
  return prerequisites !== undefined && prerequisites.every((requiredCase) => completedCaseIds.includes(requiredCase));
}
export function getNextUnlockedCaseId(completedLessonIds: string[], completedCaseIds: string[]) {
  return campaignCaseIds.find((caseId) =>
    !completedCaseIds.includes(caseId) && isCaseUnlocked(caseId, completedLessonIds, completedCaseIds),
  );
}

export function resolveCampaignCaseId(
  preferredCaseId: string,
  completedLessonIds: string[],
  completedCaseIds: string[],
) {
  const nextCaseId = getNextUnlockedCaseId(completedLessonIds, completedCaseIds);
  if (nextCaseId && completedCaseIds.includes(preferredCaseId)) return nextCaseId;
  if (isCaseUnlocked(preferredCaseId, completedLessonIds, completedCaseIds)) return preferredCaseId;
  return nextCaseId ?? campaignCaseIds[0];
}
