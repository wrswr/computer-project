import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Vector2, Vector4 } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { useRenderProfile } from './render-quality';

const vignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    offset: { value: 0.9 },
    darkness: { value: 0.42 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float offset;
    uniform float darkness;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 centered = vUv * (1.0 - vUv.yx);
      float vignette = centered.x * centered.y * 15.0;
      vignette = pow(clamp(vignette, 0.0, 1.0), offset);
      color.rgb *= mix(1.0 - darkness, 1.0, vignette);
      gl_FragColor = color;
    }
  `,
};

/**
 * Optional post-processing prototype. It is intentionally not mounted by any
 * scene yet. Transparent canvases and the performance profile bypass the
 * composer so alpha composition and the low-cost fallback remain unchanged.
 */
export function StudioPostEffects({ enabled = false, transparentCanvas = false, bloom = true, vignette = true }: {
  enabled?: boolean;
  transparentCanvas?: boolean;
  bloom?: boolean;
  vignette?: boolean;
}) {
  const renderer = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);
  const profile = useRenderProfile();
  const composer = useRef<EffectComposer | null>(null);
  const failed = useRef(false);
  const savedRendererState = useRef({ color: new Color(), viewport: new Vector4(), scissor: new Vector4() });
  const layout = useRef({ width: 0, height: 0, dpr: 0 });
  const active = enabled && profile.resolved !== 'performance' && !transparentCanvas && (bloom || vignette);

  useEffect(() => {
    if (!active) return;
    const resources: Array<{ dispose(): void }> = [];
    function track<T extends { dispose(): void }>(resource: T): T {
      resources.push(resource);
      return resource;
    }
    function release() {
      composer.current = null;
      while (resources.length) resources.pop()?.dispose();
    }
    try {
      const instance = track(new EffectComposer(renderer));
      instance.addPass(track(new RenderPass(scene, camera)));
      if (bloom) {
        const strength = profile.resolved === 'cinematic' ? 0.35 : 0.2;
        instance.addPass(track(new UnrealBloomPass(new Vector2(1, 1), strength, 0.6, 0.85)));
      }
      if (vignette) instance.addPass(track(new ShaderPass(vignetteShader)));
      instance.addPass(track(new OutputPass()));
      composer.current = instance;
      failed.current = false;
      layout.current = { width: 0, height: 0, dpr: 0 };
    } catch {
      failed.current = true;
      release();
    }
    invalidate();
    return release;
  }, [active, bloom, camera, invalidate, profile.resolved, renderer, scene, vignette]);

  useEffect(() => {
    const instance = composer.current;
    if (!instance) return;
    const pixelRatioChanged = layout.current.dpr !== dpr;
    const sizeChanged = layout.current.width !== size.width || layout.current.height !== size.height;
    try {
      if (pixelRatioChanged) instance.setPixelRatio(dpr);
      if (sizeChanged) instance.setSize(Math.max(1, size.width), Math.max(1, size.height));
    } catch {
      failed.current = true;
    }
    layout.current = { width: size.width, height: size.height, dpr };
    if (active) invalidate();
  }, [active, dpr, invalidate, size.height, size.width]);

  useFrame(() => {
    // At priority zero R3F already draws the frame.
    if (!active) return;
    const instance = composer.current;
    if (instance && !failed.current) {
      const saved = savedRendererState.current;
      const target = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace();
      const mipLevel = renderer.getActiveMipmapLevel();
      const autoClear = renderer.autoClear;
      const clearAlpha = renderer.getClearAlpha();
      const scissorTest = renderer.getScissorTest();
      const overrideMaterial = scene.overrideMaterial;
      renderer.getClearColor(saved.color);
      renderer.getViewport(saved.viewport);
      renderer.getScissor(saved.scissor);
      try {
        instance.render();
        return;
      } catch {
        // A pass can throw before restoring the renderer state it changed.
        renderer.setRenderTarget(target, cubeFace, mipLevel);
        renderer.autoClear = autoClear;
        renderer.setClearColor(saved.color, clearAlpha);
        renderer.setViewport(saved.viewport);
        renderer.setScissor(saved.scissor);
        renderer.setScissorTest(scissorTest);
        scene.overrideMaterial = overrideMaterial;
        failed.current = true;
      }
    }
    renderer.render(scene, camera);
  }, active ? 1 : 0);

  return null;
}
