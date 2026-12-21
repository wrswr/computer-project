import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const DEADLINE_MS = 25_000;
type Entry = {
  state: 'pending' | 'ready' | 'failed';
  promise: Promise<void>;
  assets?: GLTF[];
  error?: Error;
  cancel: () => void;
};

function dispose(assets: GLTF[]) {
  const seen = new Set<object>();
  const once = (item: { dispose: () => void }) => {
    if (!seen.has(item)) { seen.add(item); item.dispose(); }
  };
  for (const asset of assets) asset.scene.traverse(object => {
    const mesh = object as import('three').Mesh;
    if (!mesh.isMesh) return;
    once(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as { isTexture?: boolean }).isTexture) {
          once(value as import('three').Texture);
        }
      }
      once(material);
    }
  });
}

function start(urls: string[], deadlineMs: number): Entry {
  const controller = new AbortController();
  const loaded: GLTF[] = [];
  let active = true;
  let rejectDeadline: (error: Error) => void = () => {};
  const deadline = new Promise<never>((_, reject) => { rejectDeadline = reject; });
  const stop = (reason: string) => {
    if (!active) return;
    active = false;
    controller.abort();
    dispose(loaded);
    rejectDeadline(new Error(reason));
  };
  const timer = setTimeout(() => stop('模型加载超时'), deadlineMs);
  const work = Promise.all(urls.map(async url => {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error('模型资源加载失败');
    const bytes = await response.arrayBuffer();
    if (!active) throw new Error('模型请求已取消');
    const base = new URL('.', new URL(url, document.baseURI)).href;
    const asset = await new GLTFLoader().parseAsync(bytes, base);
    if (!active) { dispose([asset]); throw new Error('模型请求已取消'); }
    loaded.push(asset);
    return asset;
  }));
  const entry: Entry = {
    state: 'pending',
    promise: Promise.resolve(),
    cancel: () => stop('画布已关闭'),
  };
  // The suspense promise resolves on failure so the next read throws to the boundary.
  entry.promise = Promise.race([work, deadline]).then(assets => {
    clearTimeout(timer);
    if (!active) return;
    active = false;
    entry.assets = assets;
    entry.state = 'ready';
  }, error => {
    clearTimeout(timer);
    if (active) {
      active = false;
      controller.abort();
      dispose(loaded);
    }
    entry.error = error instanceof Error ? error : new Error(String(error));
    entry.state = 'failed';
  });
  return entry;
}

export type ModelAttempt = ReturnType<typeof createModelAttempt>;
type ResourceKind = 'current' | 'legacy' | 'board' | 'gpu' | 'cpu' | 'memory' | 'storage' | 'psu' | 'cooler' | 'case' | 'sidePanel' | 'backPanel' | 'powerCabling' | 'boardCandidate' | 'gpuCandidate' | 'cpuCandidate' | 'memoryCandidate' | 'storageCandidate' | 'psuCandidate' | 'coolerCandidate' | 'caseCandidate' | 'sidePanelCandidate' | 'backPanelCandidate' | 'powerCablingCandidate';

export function createModelAttempt(key: string) {
  const entries = new Map<ResourceKind, Entry>();
  const clones = new Set<import('three').Material>();
  let disposed = false;
  function entryFor(kind: ResourceKind, urls: string[]) {
    if (disposed) throw new Error('模型已卸载');
    let entry = entries.get(kind);
    if (!entry) {
      const deadline = kind === 'legacy' ? 8_000 : kind.endsWith('Candidate') ? 12_000 : DEADLINE_MS;
      entry = start(urls, deadline);
      entries.set(kind, entry);
    }
    return entry;
  }
  function unwrap(entry: Entry): GLTF[] {
    if (entry.state === 'pending') throw entry.promise;
    if (entry.state === 'failed') throw entry.error;
    return entry.assets!;
  }
  return {
    key,
    cloneMaterial(source: import('three').Material) {
      const material = source.clone();
      clones.add(material);
      return material;
    },
    read(kind: ResourceKind, urls: string[]): GLTF[] {
      return unwrap(entryFor(kind, urls));
    },
    variantFallbacks() {
      return {
        motherboard: entries.get('boardCandidate')?.state === 'failed',
        gpu: entries.get('gpuCandidate')?.state === 'failed',
        cpu: entries.get('cpuCandidate')?.state === 'failed',
        memory: entries.get('memoryCandidate')?.state === 'failed',
        storage: entries.get('storageCandidate')?.state === 'failed',
        psu: entries.get('psuCandidate')?.state === 'failed',
        cooler: entries.get('coolerCandidate')?.state === 'failed',
        case: entries.get('caseCandidate')?.state === 'failed',
        sidePanel: entries.get('sidePanelCandidate')?.state === 'failed',
        backPanel: entries.get('backPanelCandidate')?.state === 'failed',
        powerCabling: entries.get('powerCablingCandidate')?.state === 'failed',
      };
    },
    readVariants(urls: { board: string; gpu: string; cpu: string; memory: string; storage: string; psu: string; cooler: string; case: string; sidePanel: string; backPanel: string; powerCabling: string; boardCandidate?: string; gpuCandidate?: string; cpuCandidate?: string; memoryCandidate?: string; storageCandidate?: string; psuCandidate?: string; coolerCandidate?: string; caseCandidate?: string; sidePanelCandidate?: string; backPanelCandidate?: string; powerCablingCandidate?: string }): GLTF[] {
      let board = urls.boardCandidate ? entryFor('boardCandidate', [urls.boardCandidate]) : entryFor('board', [urls.board]);
      let gpu = urls.gpuCandidate ? entryFor('gpuCandidate', [urls.gpuCandidate]) : entryFor('gpu', [urls.gpu]);
      let cpu = urls.cpuCandidate ? entryFor('cpuCandidate', [urls.cpuCandidate]) : entryFor('cpu', [urls.cpu]);
      let memory = urls.memoryCandidate ? entryFor('memoryCandidate', [urls.memoryCandidate]) : entryFor('memory', [urls.memory]);
      let storage = urls.storageCandidate ? entryFor('storageCandidate', [urls.storageCandidate]) : entryFor('storage', [urls.storage]);
      let psu = urls.psuCandidate ? entryFor('psuCandidate', [urls.psuCandidate]) : entryFor('psu', [urls.psu]);
      let cooler = urls.coolerCandidate ? entryFor('coolerCandidate', [urls.coolerCandidate]) : entryFor('cooler', [urls.cooler]);
      let chassis = urls.caseCandidate ? entryFor('caseCandidate', [urls.caseCandidate]) : entryFor('case', [urls.case]);
      let side = urls.sidePanelCandidate ? entryFor('sidePanelCandidate', [urls.sidePanelCandidate]) : entryFor('sidePanel', [urls.sidePanel]);
      let back = urls.backPanelCandidate ? entryFor('backPanelCandidate', [urls.backPanelCandidate]) : entryFor('backPanel', [urls.backPanel]);
      let cabling = urls.powerCablingCandidate ? entryFor('powerCablingCandidate', [urls.powerCablingCandidate]) : entryFor('powerCabling', [urls.powerCabling]);
      // Retry only the failed asset. Other parts remain owned.
      if (board.state === 'failed' && urls.boardCandidate) board = entryFor('board', [urls.board]);
      if (gpu.state === 'failed' && urls.gpuCandidate) gpu = entryFor('gpu', [urls.gpu]);
      if (cpu.state === 'failed' && urls.cpuCandidate) cpu = entryFor('cpu', [urls.cpu]);
      if (memory.state === 'failed' && urls.memoryCandidate) memory = entryFor('memory', [urls.memory]);
      if (storage.state === 'failed' && urls.storageCandidate) storage = entryFor('storage', [urls.storage]);
      if (psu.state === 'failed' && urls.psuCandidate) psu = entryFor('psu', [urls.psu]);
      if (cooler.state === 'failed' && urls.coolerCandidate) cooler = entryFor('cooler', [urls.cooler]);
      if (chassis.state === 'failed' && urls.caseCandidate) chassis = entryFor('case', [urls.case]);
      if (side.state === 'failed' && urls.sidePanelCandidate) side = entryFor('sidePanel', [urls.sidePanel]);
      if (back.state === 'failed' && urls.backPanelCandidate) back = entryFor('backPanel', [urls.backPanel]);
      if (cabling.state === 'failed' && urls.powerCablingCandidate) cabling = entryFor('powerCabling', [urls.powerCabling]);
      const all = [board, gpu, cpu, memory, storage, psu, cooler, chassis, side, back, cabling];
      const failed = all.find(entry => entry.state === 'failed');
      if (failed) throw failed.error;
      const pending = all.filter(entry => entry.state === 'pending');
      if (pending.length) throw Promise.all(pending.map(entry => entry.promise));
      return [...unwrap(board), ...unwrap(gpu), ...unwrap(cpu), ...unwrap(memory), ...unwrap(storage), ...unwrap(psu), ...unwrap(cooler), ...unwrap(chassis), ...unwrap(side), ...unwrap(back), ...unwrap(cabling)];
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const material of clones) material.dispose();
      clones.clear();
      for (const entry of entries.values()) {
        entry.cancel();
        if (entry.assets) dispose(entry.assets);
      }
      entries.clear();
    },
  };
}
