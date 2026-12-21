import { ADVENTURE_RULES_VERSION } from './adventure-rules';
import { isComputerSnapshot, normalizeSimulationCommand, normalizeWorldMissionReplays, type WorldMissionReplay } from './mission-replay';
import {
  PRECISION_RULES_VERSION,
  BUILTIN_PRECISION_CONTENT_VERSION,
  createPrecisionChallenge,
  parsePrecisionScenarioDocument,
  verifyPrecisionRun,
  type PrecisionChallenge,
  type PrecisionRunAction,
} from './precision-challenge';
import {
  FREE_LAB_MAX_EXPERIMENT_COMMANDS,
  FREE_LAB_MAX_EXPERIMENT_SECONDS,
  replayFreeLabExperiment,
} from './free-lab-experiment';
import {
  BUILTIN_DEFENSE_CONTENT_VERSION,
  TOWER_DEFENSE_RULES_VERSION,
  createTowerDefenseState,
  normalizeDefenseRelease,
  normalizeTowerDefenseReplay,
  replayTowerDefense,
  towerDefenseStateFingerprint,
  type TowerDefenseReplay,
} from '../simulation/tower-defense';
import { fingerprintStringsMatch, isSupportedSimulationRulesVersion, simulationFingerprint, type ComputerState, type SimulationCommand } from '../simulation/engine';

export type ReplayMode = 'adventure' | 'tower-defense' | 'precision-arena' | 'free-lab';
const MAX_OPAQUE_REPLAY_PAYLOAD_BYTES = 600_000;

export type PrecisionReplayPayload = {
  challenge: PrecisionChallenge;
  contentVersion: string | null;
  actions: PrecisionRunAction[];
  prediction: string;
  finalTick: number;
  passed: boolean;
  score: number;
  finalFingerprint: string;
};

export type FreeLabReplayPayload = {
  baseline: ComputerState;
  commands: SimulationCommand[];
  seconds: number;
  controlFingerprint: string;
  candidateFingerprint: string;
};

type ReplayEnvelopeBase = {
  schemaVersion: 1;
  mode: ReplayMode;
  rulesVersion: string;
  verificationMode: 'deterministic' | 'legacy-display-only';
  simulationRulesVersion: string | null;
  contentVersion: string | null;
  seed: number | null;
  initialFingerprint: string;
  finalFingerprint: string;
  recordedAt: number;
  score: number | null;
};

type VerifiedReplayEnvelope = ReplayEnvelopeBase & (
  | { mode: 'adventure'; payload: WorldMissionReplay }
  | { mode: 'tower-defense'; payload: TowerDefenseReplay }
  | { mode: 'precision-arena'; payload: PrecisionReplayPayload }
  | { mode: 'free-lab'; payload: FreeLabReplayPayload }
);

export type UnsupportedReplayEnvelope = Omit<ReplayEnvelopeBase, 'verificationMode'> & {
  mode: ReplayMode;
  verificationMode: 'unsupported-display-only';
  payload: Record<string, unknown>;
};

export type ReplayEnvelope = VerifiedReplayEnvelope | UnsupportedReplayEnvelope;

export type ReplayLibrary = Record<ReplayMode, ReplayEnvelope | null>;

export const createEmptyReplayLibrary = (): ReplayLibrary => ({
  adventure: null,
  'tower-defense': null,
  'precision-arena': null,
  'free-lab': null,
});

function validVersion(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(value);
}

function validFingerprint(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 2 && value.length <= 100_000;
}

function hasReplayEvaluator(mode: ReplayMode, rulesVersion: string, simulationRulesVersion: unknown): boolean {
  switch (mode) {
    case 'adventure': return (rulesVersion === ADVENTURE_RULES_VERSION || rulesVersion === 'unversioned-legacy') && isSupportedSimulationRulesVersion(simulationRulesVersion);
    case 'tower-defense': return rulesVersion === TOWER_DEFENSE_RULES_VERSION;
    case 'precision-arena': return rulesVersion === PRECISION_RULES_VERSION && isSupportedSimulationRulesVersion(simulationRulesVersion);
    case 'free-lab': return isSupportedSimulationRulesVersion(rulesVersion) && rulesVersion === simulationRulesVersion;
  }
}

function normalizeOpaqueReplayEnvelope(raw: Record<string, unknown>, mode: ReplayMode): UnsupportedReplayEnvelope | null {
  if (!raw.payload || typeof raw.payload !== 'object' || Array.isArray(raw.payload)) return null;
  let serializedPayload: string;
  try {
    serializedPayload = JSON.stringify(raw.payload);
  } catch {
    return null;
  }
  if (typeof serializedPayload !== 'string' || new TextEncoder().encode(serializedPayload).byteLength > MAX_OPAQUE_REPLAY_PAYLOAD_BYTES) return null;
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(serializedPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
  return { ...raw, mode, verificationMode: 'unsupported-display-only', payload } as UnsupportedReplayEnvelope;
}

function baseMatches(raw: Record<string, unknown>, expected: Omit<ReplayEnvelopeBase, 'schemaVersion' | 'mode' | 'recordedAt' | 'score'>): boolean {
  return raw.rulesVersion === expected.rulesVersion && raw.verificationMode === expected.verificationMode &&
    raw.simulationRulesVersion === expected.simulationRulesVersion &&
    raw.contentVersion === expected.contentVersion && raw.seed === expected.seed &&
    fingerprintStringsMatch(raw.initialFingerprint as string, expected.initialFingerprint) &&
    fingerprintStringsMatch(raw.finalFingerprint as string, expected.finalFingerprint);
}

export function createAdventureReplayEnvelope(replay: WorldMissionReplay): ReplayEnvelope | null {
  const hasFrozenRules = replay.rulesVersion === ADVENTURE_RULES_VERSION && Boolean(replay.contentVersion && replay.missionSnapshot);
  return normalizeReplayEnvelope({
    schemaVersion: 1,
    mode: 'adventure',
    rulesVersion: replay.rulesVersion ?? 'unversioned-legacy',
    verificationMode: hasFrozenRules ? 'deterministic' : 'legacy-display-only',
    simulationRulesVersion: replay.initialState.rulesVersion,
    contentVersion: replay.contentVersion ?? null,
    seed: replay.initialState.seed,
    initialFingerprint: simulationFingerprint(replay.initialState),
    finalFingerprint: replay.finalFingerprint,
    recordedAt: replay.createdAt,
    score: replay.score,
    payload: replay,
  });
}

export function createTowerDefenseReplayEnvelope(replay: TowerDefenseReplay, recordedAt = Date.now()): ReplayEnvelope | null {
  const checked = replayTowerDefense(replay);
  if (!checked.accepted || !checked.matchesFinalState || !checked.state.finished) return null;
  const release = replay.release === undefined ? undefined : normalizeDefenseRelease(replay.release);
  if (release === null) return null;
  return normalizeReplayEnvelope({
    schemaVersion: 1,
    mode: 'tower-defense',
    rulesVersion: replay.rulesVersion,
    verificationMode: 'deterministic',
    simulationRulesVersion: null,
    contentVersion: release?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION,
    seed: null,
    initialFingerprint: towerDefenseStateFingerprint(createTowerDefenseState(release ?? undefined)),
    finalFingerprint: replay.finalFingerprint,
    recordedAt,
    score: checked.state.score,
    payload: replay,
  });
}

// Rebuild from the recorded content and simulation version, never the current
// catalog. The stored initial state must agree before any actions are replayed.
function restorePrecisionReplayChallenge(value: unknown, contentVersion: unknown): PrecisionChallenge | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const challenge = value as Partial<PrecisionChallenge>;
  if (challenge.rulesVersion !== PRECISION_RULES_VERSION || typeof challenge.scenarioId !== 'string' ||
      typeof challenge.targetPercent !== 'number' || typeof challenge.seed !== 'number' ||
      !isComputerSnapshot(challenge.initialState)) return null;
  if (contentVersion !== null && !validVersion(contentVersion)) return null;
  const builtin = (contentVersion ?? BUILTIN_PRECISION_CONTENT_VERSION) === BUILTIN_PRECISION_CONTENT_VERSION;
  if (builtin === Boolean(challenge.scenarioSnapshot)) return null;
  const rulesVersion = challenge.initialState.rulesVersion;
  const snapshot = challenge.scenarioSnapshot === undefined ? undefined : parsePrecisionScenarioDocument({
    schemaVersion: 1, worldId: 'arena-' + challenge.scenarioId, scenario: challenge.scenarioSnapshot,
  }, 'arena-' + challenge.scenarioId, rulesVersion);
  if (snapshot === null) return null;
  try {
    const restored = createPrecisionChallenge(challenge.scenarioId, challenge.targetPercent, challenge.seed, snapshot, rulesVersion);
    if (restored.maxActions !== challenge.maxActions ||
        !fingerprintStringsMatch(simulationFingerprint(restored.initialState), simulationFingerprint(challenge.initialState))) return null;
    return restored;
  } catch {
    return null;
  }
}

export function createPrecisionReplayEnvelope(input: PrecisionReplayPayload, recordedAt = Date.now()): ReplayEnvelope | null {
  const challenge = restorePrecisionReplayChallenge(input.challenge, input.contentVersion);
  if (!challenge) return null;
  const verified = verifyPrecisionRun({
    challenge,
    actions: input.actions,
    prediction: input.prediction,
    finalTick: input.finalTick,
  });
  if (!verified.valid || !verified.finalFingerprint || !fingerprintStringsMatch(verified.finalFingerprint, input.finalFingerprint) ||
      verified.passed !== input.passed || verified.score !== input.score) return null;
  return normalizeReplayEnvelope({
    schemaVersion: 1,
    mode: 'precision-arena',
    rulesVersion: input.challenge.rulesVersion,
    verificationMode: 'deterministic',
    simulationRulesVersion: input.challenge.initialState.rulesVersion,
    contentVersion: input.contentVersion,
    seed: input.challenge.seed,
    initialFingerprint: simulationFingerprint(input.challenge.initialState),
    finalFingerprint: verified.finalFingerprint,
    recordedAt,
    score: verified.score ?? 0,
    payload: input,
  });
}

export function createFreeLabReplayEnvelope(input: FreeLabReplayPayload, recordedAt = Date.now()): ReplayEnvelope | null {
  let comparison;
  try {
    comparison = replayFreeLabExperiment(input.baseline, input.commands, input.seconds);
  } catch {
    return null;
  }
  if (!fingerprintStringsMatch(comparison.controlFingerprint, input.controlFingerprint) ||
      !fingerprintStringsMatch(comparison.candidateFingerprint, input.candidateFingerprint)) return null;
  return normalizeReplayEnvelope({
    schemaVersion: 1,
    mode: 'free-lab',
    rulesVersion: input.baseline.rulesVersion,
    verificationMode: 'deterministic',
    simulationRulesVersion: input.baseline.rulesVersion,
    contentVersion: null,
    seed: input.baseline.seed,
    initialFingerprint: simulationFingerprint(input.baseline),
    finalFingerprint: comparison.candidateFingerprint,
    recordedAt,
    score: null,
    payload: input,
  });
}

export function normalizeReplayEnvelope(value: unknown): ReplayEnvelope | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = { ...(value as Record<string, unknown>) };
  if (raw.schemaVersion !== 1 || !['adventure', 'tower-defense', 'precision-arena', 'free-lab'].includes(String(raw.mode)) ||
      !validVersion(raw.rulesVersion) ||
      !['deterministic', 'legacy-display-only', 'unsupported-display-only'].includes(String(raw.verificationMode)) ||
      raw.simulationRulesVersion !== null && !validVersion(raw.simulationRulesVersion) ||
      raw.contentVersion !== null && !validVersion(raw.contentVersion) ||
      raw.seed !== null && (!Number.isSafeInteger(raw.seed) || (raw.seed as number) < 0) ||
      !validFingerprint(raw.initialFingerprint) || !validFingerprint(raw.finalFingerprint) ||
      !Number.isSafeInteger(raw.recordedAt) || (raw.recordedAt as number) < 0 ||
      raw.score !== null && (typeof raw.score !== 'number' || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > 100)) return null;

  const mode = raw.mode as ReplayMode;
  const supportedRules = hasReplayEvaluator(mode, raw.rulesVersion, raw.simulationRulesVersion);
  if (!supportedRules) return normalizeOpaqueReplayEnvelope(raw, mode);
  if (raw.verificationMode === 'unsupported-display-only') {
    raw.verificationMode = 'deterministic';
  }

  if (raw.mode === 'adventure') {
    const candidate = raw.payload as WorldMissionReplay | null;
    const missionId = candidate?.missionId;
    const replay = typeof missionId === 'string' ? normalizeWorldMissionReplays({ [missionId]: candidate })[missionId] : undefined;
    const replayRulesVersion = replay?.rulesVersion ?? 'unversioned-legacy';
    const verificationMode = replayRulesVersion === ADVENTURE_RULES_VERSION && Boolean(replay?.contentVersion && replay.missionSnapshot)
      ? 'deterministic'
      : 'legacy-display-only';
    if (!replay ||
        !baseMatches(raw, {
          rulesVersion: replayRulesVersion,
          verificationMode,
          simulationRulesVersion: replay.initialState.rulesVersion,
          contentVersion: replay.contentVersion ?? null,
          seed: replay.initialState.seed,
          initialFingerprint: simulationFingerprint(replay.initialState),
          finalFingerprint: replay.finalFingerprint,
        }) || raw.recordedAt !== replay.createdAt || raw.score !== replay.score) return null;
    return { ...raw, mode: 'adventure', payload: replay } as ReplayEnvelope;
  }

  if (raw.mode === 'tower-defense') {
    const replay = normalizeTowerDefenseReplay(raw.payload);
    if (!replay) return null;
    const verified = replayTowerDefense(replay);
    const release = replay.release === undefined ? undefined : normalizeDefenseRelease(replay.release);
    if (!verified.accepted || !verified.matchesFinalState || !verified.state.finished || raw.rulesVersion !== TOWER_DEFENSE_RULES_VERSION || raw.verificationMode !== 'deterministic' ||
        !baseMatches(raw, {
          rulesVersion: replay.rulesVersion,
          verificationMode: 'deterministic',
          simulationRulesVersion: null,
          contentVersion: release?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION,
          seed: null,
          initialFingerprint: towerDefenseStateFingerprint(createTowerDefenseState(release ?? undefined)),
          finalFingerprint: replay.finalFingerprint,
        }) || raw.score !== verified.state.score) return null;
    return { ...raw, mode: 'tower-defense', payload: replay } as ReplayEnvelope;
  }

  if (raw.mode === 'precision-arena') {
    const payload = raw.payload as PrecisionReplayPayload | null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        !payload.challenge || !Array.isArray(payload.actions) || typeof payload.prediction !== 'string' ||
        !Number.isSafeInteger(payload.finalTick) || typeof payload.passed !== 'boolean' ||
        typeof payload.score !== 'number' || !validFingerprint(payload.finalFingerprint)) return null;
    const contentVersion = payload.contentVersion ?? null;
    const challenge = restorePrecisionReplayChallenge(payload.challenge, contentVersion);
    if (!challenge) return null;
    const verified = verifyPrecisionRun({ challenge, actions: payload.actions, prediction: payload.prediction, finalTick: payload.finalTick });
    if (!verified.valid || !verified.finalFingerprint || !fingerprintStringsMatch(verified.finalFingerprint, payload.finalFingerprint) ||
        verified.passed !== payload.passed || verified.score !== payload.score ||
        raw.rulesVersion !== PRECISION_RULES_VERSION || raw.verificationMode !== 'deterministic' ||
        contentVersion !== null && !validVersion(contentVersion) ||
        !baseMatches(raw, {
          rulesVersion: challenge.rulesVersion,
          verificationMode: 'deterministic',
          simulationRulesVersion: challenge.initialState.rulesVersion,
          contentVersion,
          seed: challenge.seed,
          initialFingerprint: simulationFingerprint(challenge.initialState),
          finalFingerprint: verified.finalFingerprint,
        }) || raw.score !== verified.score) return null;
    return { ...raw, mode: 'precision-arena', payload: { ...payload, challenge, contentVersion } } as ReplayEnvelope;
  }

  const payload = raw.payload as FreeLabReplayPayload | null;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !isComputerSnapshot(payload.baseline) ||
      !Array.isArray(payload.commands) || payload.commands.length > FREE_LAB_MAX_EXPERIMENT_COMMANDS ||
      !Number.isSafeInteger(payload.seconds) || payload.seconds < 1 || payload.seconds > FREE_LAB_MAX_EXPERIMENT_SECONDS ||
      !validFingerprint(payload.controlFingerprint) || !validFingerprint(payload.candidateFingerprint)) return null;
  const commands: SimulationCommand[] = [];
  for (const command of payload.commands) {
    const normalized = normalizeSimulationCommand(command);
    if (!normalized) return null;
    commands.push(normalized);
  }
  let comparison;
  try {
    comparison = replayFreeLabExperiment(payload.baseline, commands, payload.seconds);
  } catch {
    return null;
  }
  if (!isSupportedSimulationRulesVersion(raw.rulesVersion) || raw.verificationMode !== 'deterministic' || raw.rulesVersion !== payload.baseline.rulesVersion || raw.simulationRulesVersion !== payload.baseline.rulesVersion ||
      raw.contentVersion !== null || raw.seed !== payload.baseline.seed || raw.score !== null ||
      !fingerprintStringsMatch(raw.initialFingerprint as string, simulationFingerprint(payload.baseline)) ||
      !fingerprintStringsMatch(raw.finalFingerprint as string, comparison.candidateFingerprint) ||
      !fingerprintStringsMatch(payload.controlFingerprint, comparison.controlFingerprint) || !fingerprintStringsMatch(payload.candidateFingerprint, comparison.candidateFingerprint)) return null;
  return { ...raw, mode: 'free-lab', payload: { ...payload, commands } } as ReplayEnvelope;
}

export function normalizeReplayLibrary(value: unknown): ReplayLibrary {
  const library = createEmptyReplayLibrary();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return library;
  const raw = value as Record<string, unknown>;
  for (const mode of Object.keys(library) as ReplayMode[]) {
    const envelope = normalizeReplayEnvelope(raw[mode]);
    if (envelope?.mode === mode) library[mode] = envelope;
  }
  return library;
}
