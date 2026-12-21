import { z } from 'zod';
import { adventureMissions } from '../../src/game/adventure-mission.ts';
import {
  ADVENTURE_RULES_VERSION,
  droneMoveTicks,
  droneMovesAlongRoute,
  droneStepSize,
  evaluateMissionContract,
  fieldPatchTicks,
  fullRepairTicks,
  identifyMissionCause,
  missionApproachCommands,
  missionSignalsCleared,
  missionWindowTicksForRoute,
  readMissionScan,
  scanBeaconPosition,
  scanCandidates,
  scanInteractionRadius,
  scoreAdventureMission,
  simulationStepTicks,
  startAdventureMission,
} from '../../src/game/adventure-rules.ts';
import {
  advanceSimulation,
  applySimulationCommand,
  createComputerState,
  simulationFingerprint,
} from '../../src/simulation/engine.ts';

const predictionTargets = new Set([
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器',
  '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈',
]);
const missionSchema = z.object({
  world: z.enum(adventureMissions.map((mission) => mission.world)),
  name: z.string().trim().min(1).max(120),
  focus: z.string().trim().min(1).max(500),
  workload: z.enum(['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check']),
  component: z.enum([
    'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
    'network', 'firmware', 'operatingSystem', 'driver', 'display',
  ]),
  faultAmount: z.number().int().min(0).max(100),
  patchWear: z.number().int().min(1).max(100).optional(),
  expected: z.enum([...predictionTargets]),
  variable: z.object({
    name: z.enum([
      'resolution-scale', 'working-set-gb', 'texture-workset-gb',
      'storage-free-space-gb', 'fan-curve', 'network-distance-km',
    ]),
    value: z.number().finite(),
  }).strict().optional(),
  scanRoute: z.array(z.enum([
    'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
    'network', 'firmware', 'operatingSystem', 'driver', 'display',
  ])).min(1).max(13).refine((route) => new Set(route).size === route.length).optional(),
  cpuCache: z.object({
    rulesVersion: z.literal('cpu-cache-v2'),
    cacheCapacityMb: z.number().int().min(1).max(64),
    workingSetMb: z.number().int().min(16).max(4096),
    accessPattern: z.enum(['repeated', 'sequential', 'random']),
  }).strict().optional(),
  virtualMemory: z.object({
    physicalMemoryGb: z.number().finite().min(4).max(128),
    pagingFileCapacityGb: z.number().finite().min(0).max(256),
    commitChargeGb: z.number().finite().min(1).max(512),
    fieldPatchCapacityGb: z.number().finite().min(0).max(256),
    recoveredCapacityGb: z.number().finite().min(0).max(256),
  }).strict().optional(),
}).strict().superRefine((mission, context) => {
  const bounds = {
    'resolution-scale': [0.5, 2],
    'working-set-gb': [1, 64],
    'texture-workset-gb': [0.5, 64],
    'storage-free-space-gb': [0, 10_000],
    'fan-curve': [0, 100],
    'network-distance-km': [1, 5_000],
  };
  if (mission.variable) {
    const [min, max] = bounds[mission.variable.name];
    if (mission.variable.value < min || mission.variable.value > max) {
      context.addIssue({ code: 'custom', path: ['variable', 'value'], message: 'variable is outside simulation bounds' });
    }
  }
  if (mission.cpuCache && (mission.world !== 'cpu' || mission.component !== 'cpu' || mission.expected !== 'CPU' ||
      mission.faultAmount !== 0 || mission.workload !== 'game-1080p' ||
      !mission.scanRoute?.includes('cpu') || !mission.scanRoute?.includes('memory'))) {
    context.addIssue({ code: 'custom', path: ['cpuCache'], message: 'CPU cache training must target the CPU campaign and scan CPU plus memory.' });
  }
  if (mission.virtualMemory) {
    const vm = mission.virtualMemory;
    if (mission.world !== 'operatingSystem' || mission.component !== 'operatingSystem' || mission.expected !== '操作系统' || mission.faultAmount !== 0 || mission.workload !== 'game-1080p') {
      context.addIssue({ code: 'custom', path: ['virtualMemory'], message: 'virtual-memory encounter must target the OS campaign on the game workload.' });
    }
    if (vm.commitChargeGb <= vm.physicalMemoryGb + vm.pagingFileCapacityGb || vm.commitChargeGb >= vm.physicalMemoryGb + vm.fieldPatchCapacityGb || vm.recoveredCapacityGb < vm.fieldPatchCapacityGb) {
      context.addIssue({ code: 'custom', path: ['virtualMemory'], message: 'virtual-memory encounter capacities do not produce a valid recovery path.' });
    }
  }
});
const actionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('move'), atTick: z.number().int().nonnegative(), x: z.number().finite(), z: z.number().finite() }).strict(),
  z.object({ kind: z.literal('scan'), atTick: z.number().int().nonnegative(), component: z.string().min(1).max(24), reading: z.string().max(240) }).strict(),
  z.object({ kind: z.literal('lock'), atTick: z.number().int().nonnegative(), target: z.string().min(1).max(64) }).strict(),
  z.object({ kind: z.literal('observation'), atTick: z.number().int().nonnegative(), cause: z.string().max(64), correct: z.boolean() }).strict(),
  z.object({ kind: z.literal('repair'), atTick: z.number().int().nonnegative(), approach: z.enum(['full', 'field-patch']) }).strict(),
]);
const actionLogSchema = z.array(actionSchema).min(1).max(512);

function fail(reason) {
  throw new Error(reason);
}

function closeEnough(left, right) {
  return Math.abs(left - right) < 0.00001;
}

function advanceAndCheck(state, ticks, action, label) {
  const next = advanceSimulation(state, ticks);
  if (action.atTick !== next.tick) fail(label + '_tick_mismatch');
  return next;
}

export function createAdventureChallenge(worldId, seed, missionOverride) {
  const mission = missionOverride ?? adventureMissions.find((entry) => entry.world === worldId);
  const parsedMission = missionSchema.safeParse(mission);
  if (!parsedMission.success || parsedMission.data.world !== worldId ||
      !Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff) {
    throw new Error('invalid_adventure_challenge');
  }
  return {
    mission: parsedMission.data,
    seed,
    rulesVersion: ADVENTURE_RULES_VERSION,
    baseState: createComputerState(seed, 'game-1080p'),
  };
}

export function verifyAdventureActionLog({ baseState, mission, actions }) {
  const parsed = actionLogSchema.safeParse(actions);
  if (!parsed.success) return { valid: false, reason: 'invalid_action_log' };
  const parsedMission = missionSchema.safeParse(mission);
  if (!parsedMission.success) {
    return { valid: false, reason: 'invalid_challenge_rules' };
  }
  mission = parsedMission.data;

  try {
    const route = mission.scanRoute ?? [mission.component];
    const windowTicks = missionWindowTicksForRoute(route);
    const baselineTick = baseState.tick;
    let state = startAdventureMission(baseState, mission);
    let position = [0, 0];
    const receipts = [];
    let lockedTarget = null;
    let lastObservationCorrect = false;
    let wrongPredictions = 0;
    let observations = 0;
    let completed = false;
    let approach = null;

    for (const action of parsed.data) {
      if (completed) fail('action_after_repair');
      const remaining = Math.max(0, windowTicks - (state.tick - baselineTick));
      if (remaining <= 0) fail('window_expired');

      if (action.kind === 'move') {
        if (lockedTarget !== null || action.atTick !== state.tick + droneMoveTicks) fail('illegal_move_state');
        const legalDirections = [[0, -1], [-1, 0], [0, 1], [1, 0]];
        const legalDestination = legalDirections.some(([dx, dz]) => {
          const nextX = position[0] + dx * droneStepSize;
          const nextZ = position[1] + dz * droneStepSize;
          const radius = Math.hypot(nextX, nextZ);
          const scale = radius > 0.63 ? 0.63 / radius : 1;
          return closeEnough(action.x, nextX * scale) && closeEnough(action.z, nextZ * scale);
        });
        if (!legalDestination) fail('illegal_move_distance');
        if (receipts.length < route.length) {
          const remainingRoute = route.slice(receipts.length);
          const movesNeeded = droneMovesAlongRoute(position, remainingRoute);
          const scansNeeded = route.length - receipts.length;
          const reserve = simulationStepTicks * 2 + fieldPatchTicks + scansNeeded * simulationStepTicks + movesNeeded * droneMoveTicks;
          if (remaining < reserve + droneMoveTicks) fail('move_exceeds_reserved_window');
        }
        state = advanceAndCheck(state, droneMoveTicks, action, 'move');
        position = [action.x, action.z];
        continue;
      }

      if (action.kind === 'scan') {
        if (lockedTarget !== null || !scanCandidates.includes(action.component)) fail('illegal_scan_state');
        if (receipts.some((receipt) => receipt.component === action.component)) fail('duplicate_scan');
        if (receipts.length < route.length && action.component !== route[receipts.length]) fail('scan_route_mismatch');
        const beacon = scanBeaconPosition(action.component);
        if (Math.hypot(position[0] - beacon[0], position[1] - beacon[1]) > scanInteractionRadius) fail('scan_out_of_range');
        if (remaining < simulationStepTicks * 3) fail('scan_exceeds_reserved_window');
        const advanced = advanceAndCheck(state, simulationStepTicks, action, 'scan');
        const inspected = applySimulationCommand(advanced, { type: 'inspect', component: action.component });
        if (!inspected.accepted) fail('scan_command_rejected');
        const expectedReading = readMissionScan(action.component, inspected.state);
        if (action.reading !== expectedReading) fail('scan_evidence_mismatch');
        state = inspected.state;
        receipts.push({ component: action.component, reading: expectedReading });
        continue;
      }

      if (action.kind === 'lock') {
        if (lockedTarget !== null || receipts.length < route.length || remaining < simulationStepTicks * 2 ||
            action.atTick !== state.tick || !predictionTargets.has(action.target)) fail('illegal_target_lock');
        lockedTarget = action.target;
        lastObservationCorrect = false;
        continue;
      }

      if (action.kind === 'observation') {
        if (lockedTarget === null || lastObservationCorrect || remaining < simulationStepTicks * 2) fail('illegal_observation');
        state = advanceAndCheck(state, simulationStepTicks, action, 'observation');
        const cause = identifyMissionCause(state);
        const correct = lockedTarget === mission.expected && cause === mission.expected;
        if (action.cause !== cause || action.correct !== correct) fail('observation_evidence_mismatch');
        observations += 1;
        if (!correct) {
          wrongPredictions += 1;
          lockedTarget = null;
        } else {
          lastObservationCorrect = true;
        }
        continue;
      }

      if (action.kind === 'repair') {
        const repairTicks = action.approach === 'field-patch' ? fieldPatchTicks : fullRepairTicks;
        if (lockedTarget !== mission.expected || !lastObservationCorrect || action.atTick !== state.tick || remaining < repairTicks) {
          fail('illegal_repair');
        }
        approach = action.approach;
        let repaired = state;
        for (const command of missionApproachCommands(mission, approach)) {
          const result = applySimulationCommand(repaired, command);
          if (!result.accepted) fail('repair_command_rejected');
          repaired = result.state;
        }
        state = advanceSimulation(repaired, repairTicks);
        if (!missionSignalsCleared(state) || !evaluateMissionContract(mission, state).passed) fail('mission_contract_failed');
        completed = true;
      }
    }

    if (!completed || !approach) fail('mission_not_completed');
    const score = scoreAdventureMission(approach, wrongPredictions, observations, receipts.length - route.length);
    return {
      valid: true,
      score,
      approach,
      finalTick: state.tick,
      finalFingerprint: simulationFingerprint(state),
      scans: receipts.length,
      wrongPredictions,
      observations,
      missionId: mission.world,
      rulesVersion: ADVENTURE_RULES_VERSION,
    };
  } catch (error) {
    return { valid: false, reason: error instanceof Error ? error.message : 'replay_failed' };
  }
}
