import type { GameCase } from './types';

export const CLINIC_MINI_BLIND_DUEL_SCORE_ID = 'clinic-blind-mini-pc';
export const CLINIC_MINI_BLIND_CASE_IDS = ['PC-152', 'PC-163'] as const;
export type ClinicMiniBlindCaseId = (typeof CLINIC_MINI_BLIND_CASE_IDS)[number];
export type ClinicMiniBlindEvidenceId = 'clearance' | 'blower';

export const CLINIC_MINI_BLIND_DIAGNOSES = [
  { id: 'case', label: '外部净空不足，热空气回流' },
  { id: 'fan', label: '低矮鼓风机转速或气流不足' },
  { id: 'cooling', label: '热管或散热鳍片失效' },
  { id: 'cpu', label: '处理器本体异常' },
] as const;

export const CLINIC_MINI_BLIND_REPAIRS = [
  { id: 'case', label: '把主机移到开放位置，保留正常风机与散热器' },
  { id: 'fan', label: '断电后更换匹配的 45 mm / 5 V 微型 PWM 鼓风机' },
  { id: 'cooling', label: '拆换热管或散热器组件' },
] as const;

export type ClinicMiniBlindContent = Pick<
  GameCase,
  | 'id'
  | 'name'
  | 'rootCause'
  | 'deviceFormFactor'
  | 'componentConditions'
  | 'initialMetrics'
  | 'repairedMetrics'
  | 'partReadings'
  | 'wrongFeedback'
  | 'repair'
>;

export function chooseClinicMiniBlindCase(
  cases: readonly ClinicMiniBlindContent[],
  random: () => number = Math.random,
): ClinicMiniBlindContent {
  const candidates = CLINIC_MINI_BLIND_CASE_IDS.map((id) => {
    const gameCase = cases.find((candidate) => candidate.id === id);
    if (!gameCase || gameCase.deviceFormFactor !== 'mini-pc' || !['case', 'fan'].includes(gameCase.rootCause)) {
      throw new Error(`Mini PC blind duel content is unavailable or invalid: ${id}`);
    }
    return gameCase;
  });
  const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)));
  return candidates[index];
}

export function readClinicMiniBlindEvidence(
  gameCase: ClinicMiniBlindContent,
  evidence: ClinicMiniBlindEvidenceId,
): string {
  const component = evidence === 'clearance' ? 'case' : 'fan';
  const reading = gameCase.partReadings[component]?.initial;
  if (!reading) throw new Error(`${gameCase.id} is missing ${evidence} evidence`);
  return reading;
}

export function scoreClinicMiniBlindDuel(input: {
  evidenceReads: number;
  wrongDiagnoses: number;
  irrelevantRepairs: number;
}): number {
  const extraReads = Math.max(0, input.evidenceReads - 1);
  const wrongDiagnoses = Math.max(0, input.wrongDiagnoses);
  const irrelevantRepairs = Math.max(0, input.irrelevantRepairs);
  return Math.max(0, 100 - extraReads * 8 - wrongDiagnoses * 24 - irrelevantRepairs * 20);
}
