// Shared by the offline observer and the local report command.
const TASKS = Object.freeze({ baseline: 'PC-155', followup: 'PC-156' });
const EVENT_TYPES = new Set(['valid_action', 'failure', 'retry', 'explanation']);
const INTENTS = new Set(['yes', 'unsure', 'no']);
const OUTCOMES = new Set(['completed', 'abandoned']);
const ASSESSMENT_ITEMS = ['identifyEvidence', 'explainCause', 'chooseIntervention', 'verifyResult'];

function validAssessment(value) {
  return Array.isArray(value) && value.length === ASSESSMENT_ITEMS.length &&
    value.every((item) => typeof item === 'boolean');
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function validateSession(session) {
  check(session && typeof session === 'object' && !Array.isArray(session), 'Invalid session');
  const keys = ['schemaVersion', 'participantCode', 'phase', 'taskId', 'consent', 'startedAt', 'events',
    'durationMs', 'outcome', 'explanationCorrect', 'independent', 'replayIntent'];
  if (session.schemaVersion === 2) keys.push('preAssessment', 'postAssessment');
  check(Object.keys(session).every((key) => keys.includes(key)), 'Unexpected session field');
  check([1, 2].includes(session.schemaVersion) && session.consent === true, 'Consent and schema version required');
  check(typeof session.startedAt === 'string' && Number.isFinite(Date.parse(session.startedAt)) &&
    new Date(session.startedAt).toISOString() === session.startedAt, 'Invalid session start time');
  check(typeof session.participantCode === 'string' && /^[A-F0-9]{8}$/.test(session.participantCode), 'Invalid participant code');
  check(Object.hasOwn(TASKS, session.phase) && TASKS[session.phase] === session.taskId, 'Invalid phase or task');
  check(OUTCOMES.has(session.outcome) && INTENTS.has(session.replayIntent), 'Invalid outcome or intent');
  check(Number.isSafeInteger(session.durationMs) && session.durationMs >= 0 && session.durationMs <= 86_400_000, 'Invalid duration');
  check(Array.isArray(session.events) && session.events.length <= 100, 'Invalid events');
  const seen = new Set();
  let previous = 0;
  for (const event of session.events) {
    check(event && Object.keys(event).every((key) => ['type', 'atMs'].includes(key)) && EVENT_TYPES.has(event.type), 'Invalid event');
    check(Number.isSafeInteger(event.atMs) && event.atMs >= previous && event.atMs <= session.durationMs, 'Invalid event time');
    if (event.type === 'valid_action' || event.type === 'explanation') check(!seen.has(event.type), 'Duplicate event');
    if (event.type === 'failure') check(seen.has('valid_action'), 'Failure requires a valid action');
    if (event.type === 'retry') check(seen.has('failure'), 'Retry requires a failure');
    if (event.type === 'explanation') check(seen.has('valid_action'), 'Explanation requires a valid action');
    seen.add(event.type);
    previous = event.atMs;
  }
  check(seen.has('explanation') ? typeof session.explanationCorrect === 'boolean' : session.explanationCorrect === null,
    'Explanation rating must match the recorded event');
  check(session.outcome === 'completed' ? seen.has('valid_action') && typeof session.independent === 'boolean' : session.independent === null,
    'Completion and independence must agree');
  if (session.schemaVersion === 2) {
    check(session.phase === 'baseline' ? validAssessment(session.preAssessment) : session.preAssessment === null,
      'Baseline pre-assessment required; follow-up must omit pre-assessment');
    check(session.outcome === 'completed' ? validAssessment(session.postAssessment) : session.postAssessment === null,
      'Completed sessions require post-assessment');
  }
  return session;
}

function summarize(sessions) {
  const identities = new Set();
  const participants = new Map();
  for (const session of sessions) {
    validateSession(session);
    const key = session.participantCode + ':' + session.phase;
    check(!identities.has(key), 'Duplicate participant phase: ' + key);
    identities.add(key);
    const phases = participants.get(session.participantCode) ?? {};
    phases[session.phase] = session;
    participants.set(session.participantCode, phases);
  }
  const percentile = (values, p) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
  };
  const summarizePhase = (phase) => {
    const group = sessions.filter((session) => session.phase === phase);
    const times = group.flatMap((session) => session.events.filter((event) => event.type === 'valid_action').map((event) => event.atMs));
    const failed = group.filter((session) => session.events.some((event) => event.type === 'failure'));
    const explained = group.filter((session) => session.explanationCorrect !== null);
    return { sessions: group.length, completed: group.filter((session) => session.outcome === 'completed').length,
      firstActionObserved: times.length, firstActionP50Ms: percentile(times, 0.5),
      failedSessions: failed.length, retriedAfterFailure: failed.filter((session) => session.events.some((event) => event.type === 'retry')).length,
      explanationsRated: explained.length, correctExplanations: explained.filter((session) => session.explanationCorrect).length,
      replayIntentYes: group.filter((session) => session.replayIntent === 'yes').length,
      independentlyCompleted: group.filter((session) => session.outcome === 'completed' && session.independent).length };
  };
  const paired = [...participants.values()].filter((phases) => phases.baseline?.outcome === 'completed' && phases.followup);
  const delays = paired.map((phases) => (Date.parse(phases.followup.startedAt) -
    Date.parse(phases.baseline.startedAt) - phases.baseline.durationMs) / 3_600_000);
  check(delays.every((hours) => hours >= 0), 'Follow-up starts before the baseline ends');
  const delayed = paired.filter((_phases, index) => delays[index] >= 48 && delays[index] <= 72);
  // Report the 24-hour window beginning seven elapsed days after baseline completion.
  const sevenDay = paired.filter((_phases, index) => delays[index] >= 168 && delays[index] < 192);
  const assessed = sessions.filter((session) => session.phase === 'baseline' && session.outcome === 'completed' && session.schemaVersion === 2);
  const meanScore = (field) => assessed.length ? assessed.reduce((sum, session) =>
    sum + session[field].filter(Boolean).length, 0) / assessed.length : null;
  return { schemaVersion: 2, participants: participants.size, pairedParticipants: paired.length,
    baselineCompletedWithoutFollowup: [...participants.values()].filter((phases) => phases.baseline?.outcome === 'completed' && !phases.followup).length,
    followupWithoutCompletedBaseline: [...participants.values()].filter((phases) => phases.followup && phases.baseline?.outcome !== 'completed').length,
    pairedIndependentTransfer: paired.filter((phases) => phases.followup.outcome === 'completed' && phases.followup.independent).length,
    followupDelayHoursP50: percentile(delays, 0.5), pairedWithin48To72Hours: delayed.length,
    independentTransferWithin48To72Hours: delayed.filter((phases) => phases.followup.outcome === 'completed' && phases.followup.independent).length,
    pairedWithinSevenDayWindow: sevenDay.length,
    independentTransferWithinSevenDayWindow: sevenDay.filter((phases) => phases.followup.outcome === 'completed' && phases.followup.independent).length,
    correctExplanationWithinSevenDayWindow: sevenDay.filter((phases) => phases.followup.explanationCorrect === true).length,
    baselineAssessment: { completedWithAssessment: assessed.length, maxScore: ASSESSMENT_ITEMS.length,
      preMean: meanScore('preAssessment'), postMean: meanScore('postAssessment') },
    baseline: summarizePhase('baseline'), followup: summarizePhase('followup') };
}

const studyApi = { TASKS, ASSESSMENT_ITEMS, validateSession, summarize };
globalThis.PCWorldStudy = studyApi;
