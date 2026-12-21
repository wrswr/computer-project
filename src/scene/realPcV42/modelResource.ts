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
type ResourceKind = 'current' | 'candidate' | 'legacy';

export function createModelAttempt(key: string) {
  const entries = new Map<ResourceKind, Entry>();
  const clones = new Set<import('three').Material>();
  let disposed = false;
  return {
    key,
    cloneMaterial(source: import('three').Material) {
      const material = source.clone();
      clones.add(material);
      return material;
    },
    read(kind: ResourceKind, urls: string[]): GLTF[] {
      if (disposed) throw new Error('模型已卸载');
      let entry = entries.get(kind);
      if (!entry) {
        entry = start(urls, kind === 'current' ? DEADLINE_MS : kind === 'candidate' ? 12_000 : 8_000);
        entries.set(kind, entry);
      }
      if (entry.state === 'pending') throw entry.promise;
      if (entry.state === 'failed') throw entry.error;
      return entry.assets!;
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
