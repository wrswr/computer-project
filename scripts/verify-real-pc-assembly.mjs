import assert from 'node:assert/strict';
import {
  applyRealPcAction,
  advanceRealPcWorkshop,
  buildRealPcAutoplayPlan,
  checkRealPcAction,
  createRealPcAction,
  createRealPcProgress,
  createRealPcWorkshopState,
  createRealPcUndoAction,
  disconnectRealPcExternalPower,
  pauseRealPcWorkshop,
  reverseActiveRealPcAction,
  reverseRealPcAction,
  resetRealPcWorkshop,
  reconnectRealPcExternalPower,
  resumeRealPcWorkshop,
  selectRealPcPart,
  startRealPcAutoplay,
  startRealPcManualAction,
  takeOverRealPcWorkshop,
  undoRealPcWorkshop,
} from '../src/game/real-pc-assembly.ts';

const startBuilt = createRealPcProgress();
assert.ok(Object.values(startBuilt).every((value) => value === 1), 'workshop starts with a complete assembled model');
assert.equal(createRealPcWorkshopState(true).externalPowerDisconnected, false, 'initial built machine begins connected to external power');
assert.equal(resetRealPcWorkshop().externalPowerDisconnected, false, 'reset restores the isolated starting model without changing game progress');
assert.match(startRealPcAutoplay(createRealPcWorkshopState(true), 'install').message, /拔掉外接电源线/);

const removePlan = buildRealPcAutoplayPlan(startBuilt, 'remove');
assert.equal(removePlan.length, 10, 'autoplay removal covers every movable part');
assert.equal(removePlan[0].partId, 'sidePanel', 'side panel opens the service bay');
assert.equal(removePlan[1]?.partId, 'backPanel', 'the cable-side panel opens before disconnecting internal power cables');
assert.equal(checkRealPcAction(startBuilt, 'backPanel', 'remove').allowed, true, 'the cable-side panel can be opened independently');

let empty = startBuilt;
for (const action of removePlan) {
  assert.equal(checkRealPcAction(empty, action.partId, 'remove').allowed, true, `${action.partId} must be removable in route order`);
  empty = applyRealPcAction(empty, action);
}
assert.ok(Object.values(empty).every((value) => value === 0), 'autoplay removal reaches a fully dismantled state');

const installPlan = buildRealPcAutoplayPlan(empty, 'install');
assert.equal(installPlan.length, 10, 'autoplay assembly covers every movable part');
assert.equal(installPlan[0].partId, 'psu', 'the PSU can be installed in the bare chassis');
assert.equal(installPlan.at(-2)?.partId, 'backPanel', 'the cable-side panel closes after cable routing');
assert.equal(installPlan.at(-1)?.partId, 'sidePanel', 'side panel closes the build');
let rebuilt = empty;
for (const action of installPlan) {
  assert.equal(checkRealPcAction(rebuilt, action.partId, 'install').allowed, true, `${action.partId} must be installable in route order`);
  rebuilt = applyRealPcAction(rebuilt, action);
}
assert.deepEqual(rebuilt, startBuilt, 'assembly and dismantling are reversible');

const invalidGpu = checkRealPcAction(empty, 'gpu', 'install');
assert.equal(invalidGpu.allowed, false, 'GPU cannot be installed before the motherboard and cooler');
assert.match(invalidGpu.reason, /主板.*散热器/);
const invalidBoardRemoval = checkRealPcAction(startBuilt, 'motherboard', 'remove');
assert.equal(invalidBoardRemoval.allowed, false, 'motherboard cannot be removed while installed components depend on it');
assert.match(invalidBoardRemoval.reason, /CPU|内存|SSD/);
assert.equal(checkRealPcAction(empty, 'motherboard', 'install').allowed, false, 'the PSU is a prerequisite for the board');

let manual = empty;
for (const partId of ['psu', 'motherboard', 'memory', 'cpu']) {
  const action = createRealPcAction(manual, partId, 'install');
  assert.ok('partId' in action, `${partId} is allowed as a manual branch step`);
  manual = applyRealPcAction(manual, action);
}
const undo = createRealPcUndoAction(manual, { partId: 'cpu', direction: 'install', from: 0, to: 1 });
assert.ok('partId' in undo && undo.direction === 'remove', 'undo returns the inverse of the last completed manual step');

const midInstall = { ...manual, storage: 0.42 };
const reverseToInstall = reverseRealPcAction(midInstall, { partId: 'storage', direction: 'install', from: 0, to: 1 });
assert.deepEqual(reverseToInstall, { allowed: true, direction: 'remove' }, 'an installing part reverses toward its original removed state');
const midRemoval = { ...startBuilt, sidePanel: 0, powerCabling: 0, gpu: 0, cooler: 0, storage: 0, memory: 0, cpu: 0.62 };
const reverseToRemove = reverseRealPcAction(midRemoval, { partId: 'cpu', direction: 'remove', from: 1, to: 0 });
assert.deepEqual(reverseToRemove, { allowed: true, direction: 'install' }, 'a removing part reverses toward its original installed position');
assert.equal(reverseRealPcAction(startBuilt, null).allowed, false, 'a stable model has nothing to reverse');

const mid = applyRealPcAction(empty, { partId: 'backPanel', direction: 'install', from: 0, to: 1 }, 0.37);
assert.equal(mid.backPanel, 0.37, 'animation progress is clamped and represented independently from game scoring');
assert.equal(applyRealPcAction(empty, { partId: 'backPanel', direction: 'install', from: 0, to: 1 }, 1.2).backPanel, 1, 'progress never exceeds the slot');
const refusedAuto = startRealPcAutoplay({ ...createRealPcWorkshopState(false), progress: mid }, 'install');
assert.match(refusedAuto.message, /中间位置/);

let auto = startRealPcAutoplay(createRealPcWorkshopState(true), 'remove', 1_000);
assert.equal(auto.mode, 'auto');
assert.equal(auto.activeAction?.partId, 'sidePanel');
assert.equal(auto.externalPowerDisconnected, true, 'automatic teardown safely disconnects external power first');
auto = advanceRealPcWorkshop(auto, 350);
assert.ok(auto.progress.sidePanel > 0 && auto.progress.sidePanel < 1, 'autoplay interpolates the current part instead of teleporting');
auto = pauseRealPcWorkshop(auto);
const pausedAt = auto.progress.sidePanel;
assert.equal(auto.playing, false, 'autoplay can pause between endpoints');
auto = takeOverRealPcWorkshop(auto);
assert.equal(auto.mode, 'manual');
assert.equal(auto.queue.length, 0, 'manual takeover clears the unplayed automatic queue');
assert.equal(auto.selected, 'sidePanel');
auto = reverseActiveRealPcAction(auto, 300);
assert.equal(auto.activeAction?.direction, 'install', 'takeover can reverse the part toward its original position');
auto = advanceRealPcWorkshop(auto, 300);
assert.equal(auto.progress.sidePanel, 1, 'reversed part returns to its original position');
assert.equal(auto.activeAction, null);
assert.equal(auto.history.length, 0, 'reversing an unfinished action does not create a completed-history entry');
assert.ok(pausedAt < 1 && pausedAt > 0);

let resumable = startRealPcAutoplay(createRealPcWorkshopState(true), 'remove', 100);
resumable = advanceRealPcWorkshop(resumable, 40);
resumable = pauseRealPcWorkshop(resumable);
const resumeProgress = resumable.progress.sidePanel;
resumable = advanceRealPcWorkshop(resumable, 500);
assert.equal(resumable.progress.sidePanel, resumeProgress, 'paused automatic motion does not advance');
resumable = resumeRealPcWorkshop(resumable);
resumable = advanceRealPcWorkshop(resumable, 60);
assert.equal(resumable.progress.sidePanel, 0, 'resumed automatic motion completes the same in-flight part');
assert.equal(resumable.history.length, 1);

let manualController = createRealPcWorkshopState(false);
manualController = selectRealPcPart(manualController, 'motherboard');
manualController = startRealPcManualAction(manualController, 'install', 100);
assert.match(manualController.message, /先安装电源/);
for (const partId of ['psu', 'motherboard', 'memory', 'cpu']) {
  manualController = selectRealPcPart(manualController, partId);
  manualController = startRealPcManualAction(manualController, 'install', 100);
  assert.equal(manualController.activeAction?.partId, partId);
  manualController = advanceRealPcWorkshop(manualController, 100);
}
assert.equal(manualController.progress.cpu, 1);
manualController = undoRealPcWorkshop(manualController, 100);
assert.equal(manualController.activeAction?.direction, 'remove');
manualController = advanceRealPcWorkshop(manualController, 100);
assert.equal(manualController.progress.cpu, 0, 'undo removes exactly the last manually installed part');
assert.equal(manualController.history.length, 3, 'undo consumes the last history entry instead of adding an inverse action');
manualController = undoRealPcWorkshop(manualController, 100);
manualController = advanceRealPcWorkshop(manualController, 100);
assert.equal(manualController.progress.memory, 0, 'consecutive undo steps walk back through the build');

let powerSafeManual = createRealPcWorkshopState(true);
powerSafeManual = selectRealPcPart(powerSafeManual, 'sidePanel');
powerSafeManual = startRealPcManualAction(powerSafeManual, 'remove', 100);
assert.match(powerSafeManual.message, /关机并拔下外接电源线/);
powerSafeManual = disconnectRealPcExternalPower(powerSafeManual);
powerSafeManual = selectRealPcPart(powerSafeManual, 'sidePanel');
powerSafeManual = startRealPcManualAction(powerSafeManual, 'remove', 100);
assert.equal(powerSafeManual.activeAction?.partId, 'sidePanel', 'manual teardown is available after external power is disconnected');
powerSafeManual = advanceRealPcWorkshop(powerSafeManual, 100);
const prematureReconnect = reconnectRealPcExternalPower(powerSafeManual);
assert.equal(prematureReconnect.externalPowerDisconnected, true);
assert.match(prematureReconnect.message, /先安装/);

let autoplayController = startRealPcAutoplay(createRealPcWorkshopState(true), 'remove', 100);
autoplayController = advanceRealPcWorkshop(autoplayController, 1_000);
assert.ok(Object.values(autoplayController.progress).every((value) => value === 0), 'controller auto teardown reaches every part');
autoplayController = startRealPcAutoplay(autoplayController, 'install', 100);
autoplayController = advanceRealPcWorkshop(autoplayController, 1_000);
assert.deepEqual(autoplayController.progress, startBuilt, 'controller auto rebuild restores the initial assembled state');
assert.equal(autoplayController.externalPowerDisconnected, true, 'automatic assembly remains unplugged until an explicit final check');
autoplayController = reconnectRealPcExternalPower(autoplayController);
assert.equal(autoplayController.externalPowerDisconnected, false, 'external power can reconnect only after the full build is closed');

console.log(JSON.stringify({
  status: 'passed',
  parts: 10,
  autoplayRemoval: removePlan.map(({ partId }) => partId),
  autoplayAssembly: installPlan.map(({ partId }) => partId),
  manualBranch: ['psu', 'motherboard', 'memory', 'cpu'],
  blockedOutOfOrderActions: 3,
  pausedTakeoverAndReverse: true,
  manualStepAndUndo: true,
  controllerAutoplayRoundTrip: true,
  externalPowerSafetyGate: true,
}, null, 2));
