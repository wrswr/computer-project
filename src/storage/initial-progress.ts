import { defaultBuildSelection } from '../content/build-default-selection';
import { createComputerState } from '../simulation/engine';
import type { ReplayLibrary } from '../game/replay-envelope';
import type { PlayerProgress } from './local-progress';

/** Lightweight new-player defaults kept separate from migration and replay validators. */
export function createEmptyProgress(firstCaseId: string): PlayerProgress {
  const replayLibrary: ReplayLibrary = {
    adventure: null,
    'tower-defense': null,
    'precision-arena': null,
    'free-lab': null,
  };
  return {
    schemaVersion: 26,
    sharedComputer: createComputerState(51029, 'game-1080p'),
    lastCaseId: firstCaseId,
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    tutorialCompleted: false,
    builderSelection: { ...defaultBuildSelection },
    builderCompleted: false,
    completedLessonIds: [],
    builderCompletedChallengeIds: [],
    completedChapterIds: [],
    builderResults: {},
    completedWorldMissionIds: [],
    towerDefenseBestScore: 0,
    towerDefenseWins: 0,
    towerDefenseBestReplay: null,
    towerDefenseCheckpoint: null,
    bootEscapeBestScore: 0,
    bootEscapeCompletions: 0,
    bootEscapeRuns: [],
    bootEscapeCheckpoint: null,
    freeLabCheckpoint: null,
    precisionArenaCheckpoint: null,
    clinicCheckpoint: null,
    adventureCheckpoint: null,
    worldMissionReplays: {},
    replayLibrary,
    clinicCaseRecords: [],
  };
}
