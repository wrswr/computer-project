import assert from 'node:assert/strict';
import { adventureMissions } from '../src/game/adventure-mission.ts';
import { adventureBusEdgeKey, getAdventureBusPulsePhase, getAdventureRouteEdges, hardwareBusLinks } from '../src/game/adventure-bus.ts';

const worldNodes = new Set(adventureMissions.map((mission) => mission.world));
const linkedNodes = new Set(hardwareBusLinks.flatMap(({ from, to }) => [from, to]));
const edgeKeys = hardwareBusLinks.map(({ from, to }) => adventureBusEdgeKey(from, to));
assert.equal(new Set(edgeKeys).size, edgeKeys.length, 'bus topology must not contain duplicate undirected links');
assert.deepEqual([...worldNodes].sort(), [...linkedNodes].sort(), 'every campaign world must appear in the x-ray topology');
assert.equal(getAdventureBusPulsePhase(1, 2, false, true), getAdventureBusPulsePhase(20, 2, false, true), 'reduced motion keeps pulses stationary');
assert.notEqual(getAdventureBusPulsePhase(1, 2, false, false), getAdventureBusPulsePhase(2, 2, false, false), 'normal motion advances pulses');

let routeEdgesChecked = 0;
for (const mission of adventureMissions) {
  const route = mission.scanRoute ?? [mission.component];
  for (const edge of getAdventureRouteEdges(route)) {
    assert.ok(edgeKeys.includes(edge), `${mission.world} scan route edge ${edge} must exist in the x-ray topology`);
    routeEdgesChecked += 1;
  }
}

console.log(JSON.stringify({
  status: 'passed',
  campaignNodes: worldNodes.size,
  topologyLinks: edgeKeys.length,
  scanRouteEdges: routeEdgesChecked,
}, null, 2));
