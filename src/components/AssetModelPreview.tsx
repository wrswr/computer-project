import { useEffect, useRef, useState } from 'react';
import { Box3, DirectionalLight, Group, GridHelper, Mesh, PerspectiveCamera, Scene, SRGBColorSpace, Texture, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type PreviewProps = { file: File };
type ModelStats = { meshes: number; triangles: number };

function disposeObject(root: Group | Scene) {
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
  });
  textures.forEach((texture) => texture.dispose());
}

export function AssetModelPreview({ file }: PreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [stats, setStats] = useState<ModelStats | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = host?.querySelector('canvas');
    if (!host || !canvas) return;
    let disposed = false;
    let animationFrame = 0;
    let modelRoot: Group | null = null;
    let renderer: WebGLRenderer;
    const scene = new Scene();
    const camera = new PerspectiveCamera(36, 1, 0.01, 100);
    camera.position.set(2.7, 1.9, 3.2);
    camera.lookAt(0, 0, 0);

    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
      renderer.outputColorSpace = SRGBColorSpace;
      const ambient = new DirectionalLight('#d9fff2', 2.2);
      ambient.position.set(3, 5, 4);
      const fill = new DirectionalLight('#73d9c4', 1.4);
      fill.position.set(-4, 2, -3);
      scene.add(ambient, fill);
      const grid = new GridHelper(3.6, 12, '#347f76', '#20363c');
      grid.position.y = -0.83;
      scene.add(grid);
    } catch {
      const errorTimer = window.setTimeout(() => { if (!disposed) setStatus('error'); }, 0);
      return () => { disposed = true; window.clearTimeout(errorTimer); };
    }

    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const render = () => {
      if (modelRoot) modelRoot.rotation.y += 0.003;
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    animationFrame = window.requestAnimationFrame(render);

    void file.arrayBuffer().then((bytes) => {
      if (disposed) return;
      new GLTFLoader().parse(bytes, '', (gltf) => {
        if (disposed) { disposeObject(gltf.scene); return; }
        const bounds = new Box3().setFromObject(gltf.scene);
        const size = bounds.getSize(new Vector3());
        const center = bounds.getCenter(new Vector3());
        const scale = 1.55 / Math.max(size.x, size.y, size.z, 0.001);
        gltf.scene.position.sub(center);
        modelRoot = new Group();
        modelRoot.scale.setScalar(scale);
        modelRoot.add(gltf.scene);
        scene.add(modelRoot);
        let meshes = 0;
        let triangles = 0;
        gltf.scene.traverse((object) => {
          if (!(object instanceof Mesh)) return;
          meshes += 1;
          triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position')?.count ?? 0) / 3;
        });
        setStats({ meshes, triangles: Math.round(triangles) });
        setStatus('ready');
      }, () => { if (!disposed) setStatus('error'); });
    }).catch(() => { if (!disposed) setStatus('error'); });

    return () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      disposeObject(scene);
      renderer.dispose();
    };
  }, [file]);

  return <div className="studio-asset-model" data-model-state={status} data-model-mesh-count={stats?.meshes ?? 0} aria-label="GLB 三维模型预览">
    <div className="studio-asset-model-canvas" ref={hostRef}><canvas aria-hidden="true" /></div>
    {status === 'loading' && <span className="studio-asset-model-state">正在解析模型网格…</span>}
    {status === 'error' && <span className="studio-asset-model-state studio-asset-model-error">模型无法预览。请检查 GLB 结构以及纹理是否嵌入文件。</span>}
    {status === 'ready' && stats && <span className="studio-asset-model-state">{stats.meshes} 个网格 · {stats.triangles.toLocaleString()} 个三角面 · 自动旋转</span>}
  </div>;
}
