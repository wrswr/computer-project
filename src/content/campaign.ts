import { gameCases } from './cases';
import { lessons } from './lessons';
import type { GameCase } from '../game/types';

export type CampaignChapter = {
  id: string;
  title: string;
  summary: string;
  lessonId: string;
  caseIds: string[];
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
    summary: '从插槽、固件和部件自检判断主板平台问题。',
    lessonId: 'HW-03',
    caseIds: ['PC-078'],
  },
  {
    id: 'CH-04',
    title: '完成稳定整机',
    summary: '综合检查供电、机箱风道、兼容性、稳定性与能效。',
    lessonId: 'HW-04',
    caseIds: ['PC-066', 'PC-083', 'PC-101', 'PC-102', 'PC-103'],
  },
];

export const campaignCaseIds = campaignChapters.flatMap((chapter) => chapter.caseIds);
export function buildCampaignCases(caseCatalog: readonly GameCase[]) {
  return campaignCaseIds
    .map((id) => caseCatalog.find((gameCase) => gameCase.id === id))
    .filter((gameCase) => gameCase !== undefined);
}
export const campaignCases = buildCampaignCases(gameCases);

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
