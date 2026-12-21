import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';
import { buildChallenges } from '../src/content/hardware.ts';


const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { precisionScenarios, defenseWaves, bootEscapeScenarios } = await (async () => {
  const loader = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const [arena, defense, boot] = await Promise.all([
      loader.ssrLoadModule('/src/game/precision-challenge.ts'),
      loader.ssrLoadModule('/src/simulation/tower-defense.ts'),
      loader.ssrLoadModule('/src/simulation/boot-escape.ts'),
    ]);
    return {
      precisionScenarios: arena.precisionScenarios,
      defenseWaves: defense.defenseWaves,
      bootEscapeScenarios: boot.bootEscapeScenarios,
    };
  } finally {
    await loader.close();
  }
})();
const sourceRoot = path.join(root, 'content', 'adventure', 'campaign-1');
const contentVersion = process.argv[2];
const releaseNotes = process.argv[3] ?? 'Versioned PC WORLD campaign content.';
if (!contentVersion || !/^campaign-[0-9]+\.[0-9]+\.[0-9]+$/.test(contentVersion)) throw new Error('Pass a new content version such as campaign-1.4.0.');
const outputRoot = path.join(root, 'content', contentVersion);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sourceManifest = JSON.parse(await readFile(path.join(sourceRoot, 'manifest.json'), 'utf8'));
const catalog = JSON.parse(await readFile(path.join(root, 'src', 'content', 'cases-data.json'), 'utf8'));
const clinicIds = new Set();
const worldEntries = [];
const documents = [];

for (const world of sourceManifest.worlds) {
  const bytes = await readFile(path.join(sourceRoot, world.contentFile));
  if (hash(bytes) !== world.sha256) throw new Error(`Adventure source hash mismatch: ${world.id}`);
  const document = JSON.parse(bytes.toString('utf8'));
  const valid = parseWorldDocument('adventure', world.id, document);
  if (!valid.success) throw new Error(`Adventure source is invalid: ${world.id}`);
  const contentFile = `worlds/adventure/${world.id}.json`;
  worldEntries.push({ ...world, contentFile });
  documents.push({ contentFile, bytes });
}

for (const gameCase of catalog.cases) {
  const id = gameCase.id.toLowerCase();
  if (clinicIds.has(id)) throw new Error(`Duplicate clinic case ID: ${id}`);
  clinicIds.add(id);
  const contentFile = `worlds/clinic/${id}.json`;
  const document = { schemaVersion: 1, worldId: id, gameCase };
  const bytes = Buffer.from(JSON.stringify(document, null, 2) + '\n');
  const valid = parseWorldDocument('clinic', id, document);
  if (!valid.success) throw new Error(`Clinic case is invalid: ${gameCase.id} (${valid.error.issues.map((issue) => issue.path.join('.')).join(', ')})`);
  worldEntries.push({
    id,
    type: 'clinic',
    title: gameCase.name,
    objective: gameCase.symptom,
    contentFile,
    sha256: hash(bytes),
  });
  documents.push({ contentFile, bytes });
}

for (const challenge of buildChallenges) {
  const id = challenge.id.toLowerCase();
  const contentFile = `worlds/builder/${id}.json`;
  const document = { schemaVersion: 1, worldId: id, challenge };
  const bytes = Buffer.from(JSON.stringify(document, null, 2) + '\n');
  const valid = parseWorldDocument('builder', id, document);
  if (!valid.success) throw new Error(`Builder challenge is invalid: ${challenge.id} (${valid.error.issues.map((issue) => issue.path.join('.')).join(', ')})`);
  worldEntries.push({
    id,
    type: 'builder',
    title: challenge.title,
    objective: challenge.brief,
    contentFile,
    sha256: hash(bytes),
  });
  documents.push({ contentFile, bytes });
}


for (const scenario of precisionScenarios) {
  const id = 'arena-' + scenario.id;
  const contentFile = 'worlds/arena/' + id + '.json';
  const document = { schemaVersion: 1, worldId: id, scenario };
  const bytes = Buffer.from(JSON.stringify(document, null, 2) + '\n');
  const valid = parseWorldDocument('arena', id, document);
  if (!valid.success) throw new Error('Arena scenario is invalid: ' + scenario.id + ' (' + valid.error.issues.map((issue) => issue.path.join('.')).join(', ') + ')');
  worldEntries.push({ id, type: 'arena', title: scenario.title, objective: scenario.symptom, contentFile, sha256: hash(bytes) });
  documents.push({ contentFile, bytes });
}

const defenseId = 'hardware-defense';
const defenseFile = 'worlds/tower-defense/' + defenseId + '.json';
const defenseDocument = {
  schemaVersion: 1,
  worldId: defenseId,
  challenge: {
    id: defenseId,
    title: '硬件防线 · 五波保卫战',
    intro: '分析每波负载，在有限维护窗口里改装节点并守住核心。',
    waves: defenseWaves,
  },
};
const defenseBytes = Buffer.from(JSON.stringify(defenseDocument, null, 2) + '\n');
const validDefense = parseWorldDocument('tower-defense', defenseId, defenseDocument);
if (!validDefense.success) throw new Error('Tower defense content is invalid: ' + validDefense.error.issues.map((issue) => issue.path.join('.')).join(', '));
worldEntries.push({ id: defenseId, type: 'tower-defense', title: defenseDocument.challenge.title, objective: defenseDocument.challenge.intro, contentFile: defenseFile, sha256: hash(defenseBytes) });
documents.push({ contentFile: defenseFile, bytes: defenseBytes });

for (const scenario of bootEscapeScenarios) {
  const id = 'boot-' + scenario.id;
  const contentFile = 'worlds/boot-escape/' + id + '.json';
  const document = { schemaVersion: 1, worldId: id, scenario };
  const bytes = Buffer.from(JSON.stringify(document, null, 2) + '\n');
  const valid = parseWorldDocument('boot-escape', id, document);
  if (!valid.success) throw new Error('Boot escape scenario is invalid: ' + scenario.id + ' (' + valid.error.issues.map((issue) => issue.path.join('.')).join(', ') + ')');
  worldEntries.push({ id, type: 'boot-escape', title: scenario.title, objective: scenario.intro, contentFile, sha256: hash(bytes) });
  documents.push({ contentFile, bytes });
}

const documentById = new Map(documents.map(({ contentFile, bytes }) => [
  path.basename(contentFile, '.json'), JSON.parse(bytes.toString('utf8')),
]));
const arenaWorldByComponent = new Map(worldEntries
  .filter((world) => world.type === 'arena')
  .map((world) => [documentById.get(world.id).scenario.rootComponent, world.id]));
const buildWorldByComponent = {
  cpu: ['build-1080p-001', 'build-vrm-001'],
  gpu: 'build-vram-003',
  memory: 'build-vram-003',
  storage: ['build-creator-002', 'build-ssd-001', 'build-storage-001'],
  psu: 'build-power-001',
  cooling: 'build-airflow-001',
  case: 'build-sff-001',
  motherboard: ['build-sff-001', 'build-vrm-001', 'build-pcie-001'],
  network: 'build-network-001',
};
const defenseWorldComponents = new Set(['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu']);
const bootWorldByComponent = {
  motherboard: 'boot-blackout-boot',
  firmware: 'boot-blackout-boot',
  operatingSystem: 'boot-silent-override',
};
for (const world of worldEntries.filter((entry) => entry.type === 'adventure')) {
  const document = documentById.get(world.id);
  const references = [];
  const addReference = (relation, worldId) => {
    if (worldEntries.some((candidate) => candidate.id === worldId)) references.push({ relation, worldId });
  };
  const practiceWorldId = arenaWorldByComponent.get(document.component);
  if (practiceWorldId) addReference('practice', practiceWorldId);
  for (const clinicWorld of worldEntries.filter((candidate) => candidate.type === 'clinic')) {
    const clinic = documentById.get(clinicWorld.id).gameCase;
    const causes = new Set([clinic.rootCause, ...(clinic.rootCauses ?? [])]);
    if (causes.has(document.component)) addReference('diagnosis', clinicWorld.id);
  }
  const buildWorldIds = buildWorldByComponent[document.component];
  for (const buildWorldId of Array.isArray(buildWorldIds) ? buildWorldIds : buildWorldIds ? [buildWorldIds] : []) {
    addReference('assembly', buildWorldId);
  }
  if (defenseWorldComponents.has(document.component)) addReference('defense', 'hardware-defense');
  if (bootWorldByComponent[document.component]) addReference('boot-recovery', bootWorldByComponent[document.component]);
  world.references = references;
}

const manifest = contentManifestSchema.parse({
  schemaVersion: 1,
  contentVersion,
  simulationVersion: sourceManifest.simulationVersion,
  releaseNotes,
  worlds: worldEntries,
  assets: sourceManifest.assets ?? [],
});

await mkdir(outputRoot);
for (const document of documents) {
  const destination = path.join(outputRoot, document.contentFile);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, document.bytes);
}
await writeFile(path.join(outputRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ contentVersion, adventureWorlds: sourceManifest.worlds.length, clinicCases: catalog.cases.length, buildChallenges: buildChallenges.length, arenaScenarios: precisionScenarios.length, defenseChallenges: 1, bootScenarios: bootEscapeScenarios.length, manifestWorlds: manifest.worlds.length }));
