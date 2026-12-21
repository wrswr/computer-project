import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';
import { buildChallengeSchema } from '../apps/api/builder-content.mjs';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentVersion = process.argv[2] ?? 'campaign-1.5.60';
const contentRoot = path.join(root, 'content', contentVersion);
const manifest = contentManifestSchema.parse(JSON.parse(await readFile(path.join(contentRoot, 'manifest.json'), 'utf8')));
const builderWorlds = manifest.worlds.filter((world) => world.type === 'builder');
const hasLaptopChallenge = builderWorlds.some((world) => world.id === 'build-laptop-001');
const hasAirflowChallenge = builderWorlds.some((world) => world.id === 'build-airflow-001');
const powerChallengeWorld = builderWorlds.find((world) => world.id === 'build-power-001');
const hasSffChallenge = builderWorlds.some((world) => world.id === 'build-sff-001');
const ssdChallengeWorld = builderWorlds.find((world) => world.id === 'build-ssd-001');
const displayChallengeWorld = builderWorlds.find((world) => world.id === 'build-display-001');
const vrmChallengeWorld = builderWorlds.find((world) => world.id === 'build-vrm-001');
const pcieChallengeWorld = builderWorlds.find((world) => world.id === 'build-pcie-001');
const storageTopologyWorld = builderWorlds.find((world) => world.id === 'build-storage-001');
const networkUplinkWorld = builderWorlds.find((world) => world.id === 'build-network-001');
assert.equal(builderWorlds.length, 3 + Number(hasLaptopChallenge) + Number(hasAirflowChallenge) + Number(Boolean(powerChallengeWorld)) + Number(hasSffChallenge) + Number(Boolean(ssdChallengeWorld)) + Number(Boolean(displayChallengeWorld)) + Number(Boolean(vrmChallengeWorld)) + Number(Boolean(pcieChallengeWorld)) + Number(Boolean(storageTopologyWorld)) + Number(Boolean(networkUplinkWorld)), 'versioned campaign must include the expected desktop, laptop, compact-build, SSD thermal, display-signal, VRM, PCIe, storage-topology, and network-uplink challenges');
if (hasSffChallenge) {
  const world = builderWorlds.find(({ id }) => id === 'build-sff-001');
  const document = JSON.parse((await readFile(path.join(contentRoot, world.contentFile))).toString('utf8'));
  assert.equal(document.challenge.maximumCaseVolumeLiters, 12, 'SFF challenge must pin the 12 L mission limit');
}
if (ssdChallengeWorld) {
  const document = JSON.parse((await readFile(path.join(contentRoot, ssdChallengeWorld.contentFile))).toString('utf8'));
  assert.ok(document.challenge.requiredComponentCategories.includes('ssdCooling'), 'SSD thermal challenge must publish the M.2 cooler selection');
  assert.equal(document.challenge.minimumStorageHeatsinkEfficiencyPercent, 90, 'SSD thermal challenge must pin a reviewable contact-efficiency threshold');
}
if (displayChallengeWorld) {
  const display = JSON.parse((await readFile(path.join(contentRoot, displayChallengeWorld.contentFile))).toString('utf8')).challenge;
  assert.ok(display.requiredComponentCategories.includes('monitor') && display.requiredComponentCategories.includes('videoCable'), 'display challenge must publish both panel and signal-path choices');
  assert.deepEqual([display.minimumDisplayWidthPx, display.minimumDisplayHeightPx, display.minimumDisplayRefreshHz], [2560, 1440, 144], 'display challenge must pin the 1440p/144 Hz target');
  assert.equal('display' in display.workloadWeights, false, 'the display challenge must retain the established four-part workload scoring model');
}
if (vrmChallengeWorld) {
  const vrm = JSON.parse((await readFile(path.join(contentRoot, vrmChallengeWorld.contentFile))).toString('utf8')).challenge;
  assert.deepEqual([vrm.targetCpuLoadPercent, vrm.minimumVrmCoolingEfficiencyPercent], [85, 90], 'VRM challenge must publish complete sustained CPU-load targets');
  assert.equal(vrm.minCpuTier, 3, 'VRM challenge must require a clear effective CPU performance floor');
  assert.equal(buildChallengeSchema.safeParse(vrm).success, true, 'ranked content must accept the paired desktop VRM targets');
  assert.equal(buildChallengeSchema.safeParse({ ...vrm, minimumVrmCoolingEfficiencyPercent: undefined }).success, false, 'ranked content must reject an incomplete VRM model');
  assert.equal(buildChallengeSchema.safeParse({ ...vrm, deviceFormFactor: 'laptop' }).success, false, 'ranked content must not attach desktop VRM targets to a laptop scenario');
}
if (pcieChallengeWorld) {
  const pcie = JSON.parse((await readFile(path.join(contentRoot, pcieChallengeWorld.contentFile))).toString('utf8')).challenge;
  assert.ok(pcie.requiredComponentCategories.includes('captureCard'), 'PCIe challenge must require a typed capture-card selection');
  assert.deepEqual([pcie.minimumGpuPcieLanesWithCaptureCard, pcie.minimumCaptureCardThroughputMbps], [16, 900], 'PCIe challenge must pin lane-topology and synthetic throughput targets');
  assert.equal(buildChallengeSchema.safeParse(pcie).success, true, 'ranked content must accept the paired PCIe topology targets');
  assert.equal(buildChallengeSchema.safeParse({ ...pcie, minimumCaptureCardThroughputMbps: undefined }).success, false, 'ranked content must reject an incomplete PCIe model');
  assert.equal(buildChallengeSchema.safeParse({ ...pcie, requiredComponentCategories: [] }).success, false, 'ranked content must reject PCIe targets without a capture card');
}
if (storageTopologyWorld) {
  const topology = JSON.parse((await readFile(path.join(contentRoot, storageTopologyWorld.contentFile))).toString('utf8')).challenge;
  assert.ok(topology.requiredComponentCategories.includes('secondaryStorage'), 'storage topology challenge must publish a second drive choice');
  assert.deepEqual([topology.minimumSecondaryStorageReadMb, topology.primarySataPort], [4000, 2], 'storage topology challenge must pin the NVMe floor and shared SATA port');
  assert.equal(buildChallengeSchema.safeParse(topology).success, true, 'ranked content must accept the complete M.2/SATA topology targets');
  assert.equal(buildChallengeSchema.safeParse({ ...topology, primarySataPort: undefined }).success, false, 'ranked content must reject incomplete storage-topology targets');
  assert.equal(buildChallengeSchema.safeParse({ ...topology, requiredComponentCategories: [] }).success, false, 'ranked content must reject storage topology targets without a second drive');
}
if (networkUplinkWorld) {
  const network = JSON.parse((await readFile(path.join(contentRoot, networkUplinkWorld.contentFile))).toString('utf8')).challenge;
  assert.ok(network.requiredComponentCategories.includes('networkAdapter') && network.requiredComponentCategories.includes('networkAntenna'), 'network challenge must publish separate NIC and antenna choices');
  assert.deepEqual([network.minimumNetworkThroughputMbps, network.maximumNetworkLatencyMs], [1200, 18], 'network challenge must pin distinct throughput and latency targets');
  assert.equal(buildChallengeSchema.safeParse(network).success, true, 'ranked content must accept complete network targets');
  assert.equal(buildChallengeSchema.safeParse({ ...network, maximumNetworkLatencyMs: undefined }).success, false, 'ranked content must reject an incomplete network model');
  assert.equal(buildChallengeSchema.safeParse({ ...network, requiredComponentCategories: ['networkAdapter'] }).success, false, 'ranked content must reject missing antenna selections');
}

for (const world of builderWorlds) {
  const bytes = await readFile(path.join(contentRoot, world.contentFile));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), world.sha256, `${world.id} content hash must match manifest`);
  const document = JSON.parse(bytes.toString('utf8'));
  const parsed = parseWorldDocument('builder', world.id, document);
  assert.equal(parsed.success, true, `${world.id} must pass the strict builder schema`);
  assert.equal(parsed.data.challenge.id.toLowerCase(), world.id, `${world.id} manifest and challenge IDs must match`);
  assert.equal(Object.values(parsed.data.challenge.workloadWeights).reduce((sum, weight) => sum + weight, 0), 1, `${world.id} scoring weights must total 1`);
}
if (powerChallengeWorld) {
  const powerChallenge = JSON.parse((await readFile(path.join(contentRoot, powerChallengeWorld.contentFile))).toString('utf8')).challenge;
  assert.ok(powerChallenge.requiredComponentCategories.includes('powerCabling'), 'power challenge must require a typed cable-harness selection');
  assert.equal(powerChallenge.minimumPowerCableIntegrityPercent, 90, 'power challenge must publish its contact-integrity floor');
  assert.equal(powerChallenge.minimumDedicatedGpuCables, 1, 'power challenge must publish its dedicated GPU lead floor');
}

const graduationWorld = builderWorlds.find((world) => world.id === 'build-creator-002');
const graduation = graduationWorld
  ? JSON.parse((await readFile(path.join(contentRoot, graduationWorld.contentFile))).toString('utf8'))
  : null;
const laptopWorld = builderWorlds.find((world) => world.id === 'build-laptop-001');
const laptop = laptopWorld
  ? JSON.parse((await readFile(path.join(contentRoot, laptopWorld.contentFile))).toString('utf8'))
  : null;
if (hasLaptopChallenge) {
  assert.equal(laptop?.challenge.deviceFormFactor, 'laptop', 'laptop challenge must declare its device form factor');
  assert.equal(laptop?.challenge.targetBatteryRuntimeMinutes, 60, 'laptop challenge must publish a reviewable runtime target');
}
if (manifest.contentVersion === 'campaign-1.4.0') {
  assert.equal(graduation?.challenge.scoreModelVersion, 2, 'campaign-1.4.0 graduation challenge must publish score model V2');
}

console.log(JSON.stringify({ contentVersion: manifest.contentVersion, buildChallenges: builderWorlds.length, graduationScoreModel: graduation?.challenge.scoreModelVersion ?? 1, verified: true }));
