import { createAdventureChallenge, verifyAdventureActionLog } from '../apps/api/adventure-run-verifier.mjs';
import {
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

function distance(position, target) {
  return Math.hypot(position[0] - target[0], position[1] - target[1]);
}
function makeWinningActions(challenge, approach) {
  const { mission, baseState } = challenge;
  const route = mission.scanRoute ?? [mission.component];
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
    const result = verifyAdventureActionLog({ baseState: challenge.baseState, mission: challenge.mission, actions });
    if (!result.valid) throw new Error(mission + '/' + approach + ' rejected: ' + result.reason);
    if (result.score !== (approach === 'full' ? 100 : 92)) throw new Error(mission + '/' + approach + ' score mismatch: ' + result.score);
    const tampered = structuredClone(actions);
    const scan = tampered.find((action) => action.kind === 'scan');
    scan.reading = scan.reading + '伪造';
    const rejected = verifyAdventureActionLog({ baseState: challenge.baseState, mission: challenge.mission, actions: tampered });
    if (rejected.valid || rejected.reason !== 'scan_evidence_mismatch') throw new Error('tampered evidence was accepted: ' + mission);
    cases += 1;
  }
}
if (cases !== 26) throw new Error('unexpected verifier coverage: ' + cases);
console.log(JSON.stringify({ passed: true, verifiedRoutes: cases, forgedEvidenceRejected: true }));
