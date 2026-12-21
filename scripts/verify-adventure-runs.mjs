import { createAdventureChallenge, verifyAdventureActionLog } from '../apps/api/adventure-run-verifier.mjs';
import {
  adventureTacticalGoals,
  adventureCrossCheck,
  adventureScoreRecovery,
  scoreAdventureMission,
  replayTacticalGoals,
  evaluateMissionContract,
  fieldPatchTicks,
  fullRepairTicks,
  identifyMissionCause,
  missionApproachCommands,
  missionSignalsCleared,
  scanBeaconPosition,
  scanInteractionRadius,
  readMissionScan,
  startAdventureMission,
} from '../src/game/adventure-rules.ts';
import { advanceSimulation, applySimulationCommand } from '../src/simulation/engine.ts';

import { nextDronePosition } from '../src/game/adventure-flight.ts';

for (const approach of ['full', 'field-patch']) {
  const run = { wrongPredictions: 0, extraScans: 0, observations: 1, approach, complete: true };
  const goals = adventureTacticalGoals(run);
  if (goals.filter((goal) => goal.achieved).length !== 4) throw new Error('tactical goals should distinguish repair approaches');
  if (adventureTacticalGoals({ ...run, complete: false }).some((goal) => goal.achieved)) throw new Error('unfinished runs cannot earn tactical goals');
  if (adventureTacticalGoals({ ...run, wrongPredictions: 1, extraScans: 1, observations: 2 }).filter((goal) => goal.achieved).length !== 1) throw new Error('tactical errors must affect the corresponding goals');
}

for (const approach of ['full', 'field-patch']) {
  for (const wrongPredictions of [0, 1, 4]) for (const extraScans of [0, 1, 5]) {
    const observations = wrongPredictions + 1;
    const recovery = adventureScoreRecovery({ approach, wrongPredictions, observations, extraScans });
    if (recovery.score !== scoreAdventureMission(approach, wrongPredictions, observations, extraScans)) throw new Error('recovery score differs from rules');
    if (recovery.options.some((option, index, options) => option.gain < 0 || option.score > 100 || (index > 0 && option.gain > options[index - 1].gain))) throw new Error('invalid recovery estimates');
    if (Boolean(recovery.options.length) !== Boolean(wrongPredictions || extraScans || approach === 'field-patch')) throw new Error('missing recovery choice');
  }
}

function distance(position, target) {
  return Math.hypot(position[0] - target[0], position[1] - target[1]);
}
function makeWinningActions(challenge, approach, crossCheck = false) {
  const { mission, baseState } = challenge;
  const required = mission.scanRoute ?? [mission.component];
  const check = adventureCrossCheck(mission);
  const route = crossCheck && check ? [...required, check.component] : required;
  let state = startAdventureMission(baseState, mission);
  let position = [0, 0];
  const actions = [];
  for (const component of route) {
    const beacon = scanBeaconPosition(component);
    while (distance(position, beacon) > scanInteractionRadius) {
      const best = nextDronePosition(position, beacon);
      if (!best) throw new Error('no route to ' + component + ' for ' + mission.world);
      state = advanceSimulation(state, 2);
      position = best;
      actions.push({ kind: 'move', atTick: state.tick, x: position[0], z: position[1] });
    }
    state = advanceSimulation(state, 10);
    const inspected = applySimulationCommand(state, { type: 'inspect', component });
    const reading = readMissionScan(component, inspected.state);
    state = inspected.state;
    actions.push({ kind: 'scan', atTick: state.tick, component, reading });
  }
  actions.push({ kind: 'lock', atTick: state.tick, target: mission.expected });
  state = advanceSimulation(state, 10);
  const cause = identifyMissionCause(state);
  actions.push({ kind: 'observation', atTick: state.tick, cause, correct: cause === mission.expected });
  if (cause !== mission.expected) throw new Error('expected cause mismatch ' + mission.world + ': ' + cause);
  actions.push({ kind: 'repair', atTick: state.tick, approach });
  let repaired = state;
  for (const command of missionApproachCommands(mission, approach)) {
    const result = applySimulationCommand(repaired, command);
    if (!result.accepted) throw new Error('repair command rejected ' + mission.world);
    repaired = result.state;
  }
  state = advanceSimulation(repaired, approach === 'field-patch' ? fieldPatchTicks : fullRepairTicks);
  if (!missionSignalsCleared(state) || !evaluateMissionContract(mission, state).passed) {
    throw new Error('winning strategy failed ' + mission.world + ' ' + approach);
  }
  return actions;
}

let cases = 0;
for (const [index, mission] of [
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard',
  'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display',
].entries()) {
  const challenge = createAdventureChallenge(mission, 7000 + index);
  for (const approach of ['full', 'field-patch']) {
    const actions = makeWinningActions(challenge, approach);
    const earned = replayTacticalGoals({ actions, approach, missionSnapshot: challenge.mission }).filter((goal) => goal.achieved);
    if (earned.length !== 4 || !earned.some((goal) => goal.id === (approach === 'full' ? 'steady' : 'tempo'))) {
      throw new Error('tactical awards disagree with winning replay: ' + mission + '/' + approach);
    }
    const result = verifyAdventureActionLog({ baseState: challenge.baseState, mission: challenge.mission, actions });
    if (!result.valid) throw new Error(mission + '/' + approach + ' rejected: ' + result.reason);
    if (result.score !== (approach === 'full' ? 100 : 92)) throw new Error(mission + '/' + approach + ' score mismatch: ' + result.score);
    const check = adventureCrossCheck(challenge.mission);
    if (!check) throw new Error('missing cross-check for ' + mission);
    const checkedActions = makeWinningActions(challenge, approach, true);
    const checkedResult = verifyAdventureActionLog({ baseState: challenge.baseState, mission: challenge.mission, actions: checkedActions });
    const checkedGoals = replayTacticalGoals({ actions: checkedActions, approach, missionSnapshot: challenge.mission });
    if (!checkedResult.valid || checkedResult.score !== result.score - 5 || !checkedGoals.some((goal) => goal.id === 'cross-check' && goal.achieved)) {
      throw new Error(mission + '/' + approach + ' cross-check failed: ' + JSON.stringify(checkedResult));
    }
    if (earned.some((goal) => goal.id === 'cross-check')) throw new Error('cross-check earned without evidence: ' + mission);
    const wrongFirst = structuredClone(checkedActions);
    wrongFirst.splice(wrongFirst.findIndex((action) => action.kind === 'observation'), 0, { kind: 'observation', correct: false });
    if (replayTacticalGoals({ actions: wrongFirst, approach, missionSnapshot: challenge.mission }).some((goal) => goal.id === 'cross-check' && goal.achieved)) {
      throw new Error('cross-check awarded after a wrong first prediction: ' + mission);
    }
    const lateScan = structuredClone(checkedActions);
    const controlIndex = lateScan.findIndex((action) => action.kind === 'scan' && action.component === check.component);
    const [control] = lateScan.splice(controlIndex, 1);
    lateScan.splice(lateScan.findIndex((action) => action.kind === 'lock') + 1, 0, control);
    if (replayTacticalGoals({ actions: lateScan, approach, missionSnapshot: challenge.mission }).some((goal) => goal.id === 'cross-check' && goal.achieved)) {
      throw new Error('cross-check awarded for evidence collected after locking: ' + mission);
    }
    const tampered = structuredClone(actions);
    const scan = tampered.find((action) => action.kind === 'scan');
    scan.reading = scan.reading + '伪造';
    const rejected = verifyAdventureActionLog({ baseState: challenge.baseState, mission: challenge.mission, actions: tampered });
    if (rejected.valid || rejected.reason !== 'scan_evidence_mismatch') throw new Error('tampered evidence was accepted: ' + mission);
    cases += 1;
  }
}
if (cases !== 26) throw new Error('unexpected verifier coverage: ' + cases);
console.log(JSON.stringify({ passed: true, verifiedRoutes: cases, crossCheckRoutes: cases, forgedEvidenceRejected: true }));
