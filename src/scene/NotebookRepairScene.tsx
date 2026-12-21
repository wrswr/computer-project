import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { useLoader, useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PropertyBinding, Vector3 } from 'three';
import { GameCanvas } from './GameCanvas';
import { getCpuMountPose } from '../components/NotebookCpuMountSteps';

const IntegratedAssembly = lazy(() => import('./NotebookIntegratedAssembly').then((module) => ({ default: module.NotebookIntegratedAssembly })));

export type NotebookDisplayView = 'display-shell' | 'lcd' | 'edp' | 'display-fit';
export type NotebookView = 'shell' | 'base' | 'palmrest' | 'board' | 'cooling' | 'battery' | 'base-fit' | 'usbc-fit' | 'battery-fit' | 'cooling-fit' | 'exhaust-fit' | 'cpu-mount-fit' | 'battery-connector-fit' | 'integrated' | NotebookDisplayView;
export type NotebookCamera = 'angle' | 'top' | 'bottom' | 'rear';

const rootUrl = `${import.meta.env.BASE_URL}hardware-studio/notebook/`;

function ShellPart({ part, step }: { part: 'notebook-base-cover' | 'notebook-palmrest'; step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + part + '.glb');
  const model = useMemo(() => {
    const copy = scene.clone(true);
    if (part === 'notebook-base-cover' && step >= 2) {
      for (let index = 1; index <= 8; index += 1) {
        const node = copy.getObjectByName(index <= 2 ? 'base_captive_screw_' + index : 'base_screw_' + index);
        if (node) {
          node.rotation.y += Math.PI;
          node.position.y += index <= 2 ? 0.002 : 0.012;
          if (step >= 3 && index > 2) node.visible = false;
        }
      }
    }
    return copy;
  }, [scene, part, step]);
  return <primitive object={model} />;
}

function BoardSample() {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-mainboard.glb');
  return <primitive object={scene} />;
}

function CoolingSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-cooling.glb');
  const model = useMemo(() => {
    const copy = scene.clone(true);
    const housing = copy.getObjectByName('cooling_fan_housing');
    const sink = copy.getObjectByName('cooling_heat_sink');
    const plug = copy.getObjectByName('cooling_fan_plug');
    const cable = copy.getObjectByName('cooling_fan_cable');
    if (step >= 2) {
      // This isolated asset has no mating motherboard header. Separate the
      // connector for inspection and hide its static cable to avoid a false join.
      if (plug) plug.position.y += 0.008;
      if (cable) cable.visible = false;
    }
    if (step >= 3) {
      for (let index = 1; index <= 4; index += 1) {
        const screw = copy.getObjectByName('cooling_screw_' + index);
        if (screw) {
          screw.rotation.y += Math.PI;
          screw.position.y += 0.003;
        }
      }
    }
    if (step >= 4) {
      if (housing) housing.position.y += 0.03;
      if (sink) sink.position.y += 0.03;
    }
    return copy;
  }, [scene, step]);
  return <group scale={1.65}><primitive object={model} /></group>;
}

function BatterySample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-battery.glb');
  const model = useMemo(() => {
    const copy = scene.clone(true);
    const battery = copy.getObjectByName('notebook_battery');
    const plug = copy.getObjectByName('notebook_battery_plug');
    const harness = copy.getObjectByName('notebook_harness');
    if (step >= 2) {
      if (plug) plug.position.z += 0.011;
      if (harness) harness.visible = false;
    }
    if (step >= 3) {
      for (let index = 1; index <= 5; index += 1) {
        const screw = copy.getObjectByName('notebook_screw_' + index);
        if (screw) {
          screw.rotation.y += Math.PI;
          screw.position.y += 0.014;
          if (step >= 4) screw.visible = false;
        }
      }
    }
    if (step >= 4) {
      if (battery) battery.position.y += 0.033;
      if (plug) plug.position.y += 0.033;
    }
    return copy;
  }, [scene, step]);
  return <primitive object={model} />;
}

const displayAssets: Record<NotebookDisplayView, string> = {
  'display-shell': 'notebook-display-shell',
  lcd: 'notebook-lcd-panel',
  edp: 'edp-connector',
  'display-fit': 'notebook-display-fit-transforms',
};

const displayMarkers = [
  { name: 'fit_left_hinge_adapter', color: '#f3bb64', step: 1 },
  { name: 'fit_right_hinge_adapter', color: '#f3bb64', step: 1 },
  { name: 'fit_edp_base_route_anchor', color: '#55d9f3', step: 2 },
  { name: 'fit_main_base_route_anchor', color: '#f5f4ed', step: 2 },
  { name: 'fit_aux_base_route_anchor', color: '#c39af7', step: 2 },
];

const lcdLayers = [
  'reflector', 'light_guide', 'diffuser', 'prism_film', 'rear_polarizer',
  'tft_glass', 'liquid_crystal', 'color_filter', 'front_polarizer',
];

function DisplaySample({ view, step }: { view: NotebookDisplayView; step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + displayAssets[view] + '.glb');
  const { model, markers } = useMemo(() => {
    const copy = scene.clone(true);
    if (view === 'display-fit') {
      const pivot = copy.getObjectByName('fit_lid_pivot');
      if (pivot && step === 1) pivot.rotation.x -= Math.PI / 9;
      if (step >= 3) {
        for (const hinge of ['left', 'right']) {
          for (const side of ['left', 'right']) {
            const screw = copy.getObjectByName(`fit_${hinge}_display-hinge_base_screw_${side}`);
            if (screw) screw.visible = false;
          }
        }
      }
      if (step >= 4) {
        const lid = copy.getObjectByName('mobile_display_fit_asset');
        if (lid) lid.position.y += 0.035;
      }
      if (step === 5) {
        const bezel = copy.getObjectByName(PropertyBinding.sanitizeNodeName('front_bezel.001'));
        // The bezel is inside the exported centimeter basis.
        if (bezel) bezel.position.y += 4;
      }
      copy.updateMatrixWorld(true);
      const markers = displayMarkers.filter((marker) => marker.step === step).flatMap((marker) => {
        const node = copy.getObjectByName(marker.name);
        return node ? [{ ...marker, position: node.getWorldPosition(new Vector3()) }] : [];
      });
      return { model: copy, markers };
    }
    if (view === 'display-shell' && step >= 1) {
      const bezel = copy.getObjectByName('lid_front_bezel');
      if (bezel) bezel.position.y += 0.055;
    }
    if (view === 'lcd' && step === 1) {
      lcdLayers.forEach((name, index) => {
        const layer = copy.getObjectByName('lcd_' + name);
        if (layer) layer.position.y += (index + 1) * 0.014;
      });
      const frame = copy.getObjectByName('lcd_front_edge_frame');
      if (frame) frame.position.y += 0.14;
    }
    if (view === 'edp' && step >= 2) {
      const lock = copy.getObjectByName('edp-connector_locking_bar');
      if (lock) lock.rotation.x -= Math.PI / 4;
      if (step >= 3) {
        const plug = copy.getObjectByName('edp-connector_plug');
        if (plug) plug.position.z += 0.012;
      }
    }
    return { model: copy, markers: [] };
  }, [scene, step, view]);
  return <group scale={view === 'edp' ? 7 : 1}>
    <primitive object={model} />
    {markers.map(({ name, color, position }) => <mesh key={name} position={position} renderOrder={2}>
      <sphereGeometry args={[0.0035, 10, 8]} />
      <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
    </mesh>)}
  </group>;
}

function BaseFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-base-fit-transforms.glb');
  const { model, supports } = useMemo(() => {
    const copy = scene.clone(true);
    const cover = copy.getObjectByName('fit_base_cover_release');
    const board = copy.getObjectByName('fit_mainboard_release');
    if (step >= 2) {
      for (let index = 1; index <= 8; index += 1) {
        const screw = copy.getObjectByName((index <= 2 ? 'base_captive_screw_' : 'base_screw_') + index);
        if (!screw) continue;
        if (index <= 2) screw.position.y += 0.002;
        else screw.visible = false;
      }
    }
    if (cover && step >= 3) cover.position.setX(cover.position.x + 0.19).setY(cover.position.y - 0.065);
    if (step >= 5) {
      const fasteners = copy.getObjectByName('fit_mainboard_fasteners');
      if (fasteners) fasteners.visible = false;
      if (board) {
        board.position.y -= 0.065;
        board.position.x -= 0.15;
      }
    }
    copy.updateMatrixWorld(true);
    const supports: { id: string; position: Vector3 }[] = [];
    if (step === 5) {
      for (let index = 1; index <= 7; index += 1) {
        const id = 'fit_pcb_socket_0' + index;
        const socket = copy.getObjectByName(id);
        if (socket) supports.push({ id, position: socket.getWorldPosition(new Vector3()) });
      }
    }
    return { model: copy, supports };
  }, [scene, step]);

  return <group scale={step >= 3 ? 0.7 : 1} position={step >= 3 ? [-0.055, 0, 0] : [0, 0, 0]}>
    <primitive object={model} />
    {supports.map(({ id, position }) => <mesh key={id} position={position} renderOrder={2}>
      <sphereGeometry args={[0.0035, 10, 8]} />
      <meshBasicMaterial color="#f3bb64" depthTest={false} depthWrite={false} />
    </mesh>)}
  </group>;
}

function UsbCFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-usbc-fit.glb');
  const { model, anchors } = useMemo(() => {
    const copy = scene.clone(true);
    const names: string[] = [];
    for (const side of ['left', 'right']) {
      const prefix = 'usbc_' + side;
      const module = copy.getObjectByName(prefix + '_module');
      if (module) module.visible = step >= 1;
      for (const port of [1, 2]) {
        const harness = copy.getObjectByName(prefix + '_harness_' + port);
        if (harness) harness.visible = step >= 2;
        if (step !== 1) names.push(prefix + (step === 0 ? '_external_anchor_' : '_board_anchor_') + port);
      }
    }
    copy.updateMatrixWorld(true);
    const anchors = names.flatMap((name) => {
      const node = copy.getObjectByName(name);
      return node ? [{ name, position: node.getWorldPosition(new Vector3()) }] : [];
    });
    return { model: copy, anchors };
  }, [scene, step]);

  return <>
    <primitive object={model} />
    {anchors.map(({ name, position }) => <mesh key={name} position={position} renderOrder={2}>
      <sphereGeometry args={[0.003, 10, 8]} />
      <meshBasicMaterial color={step === 0 ? '#55d9f3' : '#f3bb64'} depthTest={false} depthWrite={false} />
    </mesh>)}
  </>;
}

function BatteryFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-battery-fit.glb');
  const { model, marker } = useMemo(() => {
    const copy = scene.clone(true);
    const plug = copy.getObjectByName('fit_battery_line_plug');
    if (step >= 2) {
      if (plug) plug.position.z += 0.009;
      const harness = copy.getObjectByName('fit_battery_line_harness');
      if (harness) harness.visible = false;
    }
    for (let index = 1; index <= 5; index += 1) {
      const screw = copy.getObjectByName('fit_battery_screw_' + index);
      if (screw) screw.visible = step < index + 2;
    }
    if (step >= 8) {
      for (const name of ['fit_narrow_battery_pack', 'fit_battery_mount_ears', 'fit_battery_line_plug']) {
        const part = copy.getObjectByName(name);
        if (part) {
          part.position.y -= 0.045;
          part.position.z += 0.04;
        }
      }
    }
    copy.updateMatrixWorld(true);
    const target = step === 1 ? copy.getObjectByName('fit_battery_board_socket')
      : step >= 2 && step <= 6 ? copy.getObjectByName('fit_battery_screw_' + (step - 1)) : undefined;
    return { model: copy, marker: target?.getWorldPosition(new Vector3()) };
  }, [scene, step]);

  return <group position={[0, 0.035, -0.09]}>
    <primitive object={model} />
    {marker && <mesh position={marker} renderOrder={2}>
      <sphereGeometry args={[0.003, 10, 8]} />
      <meshBasicMaterial color={step === 1 ? '#55d9f3' : '#f3bb64'} depthTest={false} depthWrite={false} />
    </mesh>}
  </group>;
}

function CoolingFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-cooling-fit-transforms.glb');
  const { model, markers } = useMemo(() => {
    const copy = scene.clone(true);
    const prefix = 'fit_cooling_';
    const names: { id: string; color: string }[] = [];
    if (step === 0) names.push({ id: 'cpu_contact_anchor', color: '#f3bb64' });
    if (step === 1) names.push(
      { id: 'fan_intake_anchor', color: '#55d9f3' },
      { id: 'rear_exhaust_anchor', color: '#ffa77f' },
    );
    if (step === 2) names.push({ id: 'fan_board_header_anchor', color: '#55d9f3' });
    if (step >= 3) {
      const plug = copy.getObjectByName(prefix + 'connector');
      const harness = copy.getObjectByName(prefix + 'harness');
      if (plug) plug.position.y -= 0.006;
      if (harness) harness.visible = false;
      for (let index = 1; index <= 4; index += 1) {
        const screw = copy.getObjectByName(prefix + 'screw_' + index);
        if (screw && step >= index + 3) {
          screw.position.y -= 0.004;
          screw.rotation.y += Math.PI;
        }
      }
      if (step <= 6) names.push({ id: 'mount_' + (step - 2), color: '#f3bb64' });
    }
    if (step === 8) {
      const sink = copy.getObjectByName(prefix + 'heat_sink');
      if (sink) {
        sink.position.y -= 0.032;
        sink.position.z += 0.018;
      }
    }
    copy.updateMatrixWorld(true);
    const markers = names.flatMap(({ id, color }) => {
      const node = copy.getObjectByName(prefix + id);
      return node ? [{ id, color, position: node.getWorldPosition(new Vector3()) }] : [];
    });
    return { model: copy, markers };
  }, [scene, step]);

  return <group scale={1.4} position={[0, 0.025, 0.08]}>
    <primitive object={model} />
    {markers.map(({ id, color, position }) => <mesh key={id} position={position} renderOrder={2}>
      <sphereGeometry args={[0.0035, 10, 8]} />
      <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
    </mesh>)}
  </group>;
}

function ExhaustFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-exhaust-fit.glb');
  const { model, marks } = useMemo(() => {
    const copy = scene.clone(true);
    const cover = copy.getObjectByName('exhaust_replacement_cover');
    if (cover && step === 1) {
      cover.position.y -= 0.045;
      cover.position.z += 0.035;
    }
    copy.updateMatrixWorld(true);
    const references = step === 2
      ? [{ name: 'exhaust_receiver_rear_5', color: '#f3bb64' }, { name: 'exhaust_base_clip_rear_5', color: '#c39af7' }]
      : ['left', 'center', 'right'].map((edge) => ({ name: 'exhaust_opening_' + edge, color: '#55d9f3' }));
    const marks = references.flatMap(({ name, color }) => {
      const node = copy.getObjectByName(name);
      return node ? [{ name, color, position: node.getWorldPosition(new Vector3()) }] : [];
    });
    return { model: copy, marks };
  }, [scene, step]);

  return <>
    <primitive object={model} />
    {marks.map(({ name, color, position }) => <mesh key={name} position={position} renderOrder={2}>
      <sphereGeometry args={[0.0025, 10, 8]} />
      <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
    </mesh>)}
  </>;
}

function CpuMountFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-cpu-mount-fit.glb');
  const { model, markers } = useMemo(() => {
    const copy = scene.clone(true);
    const pose = getCpuMountPose(step);
    const retainer = copy.getObjectByName('cpu_mount_coldplate_retainer');
    if (retainer && pose.opened) {
      retainer.position.y -= 0.036;
      retainer.position.z += 0.057;
    }
    for (const id of pose.looseScrews) {
      const screw = copy.getObjectByName('cpu_mount_screw_' + id);
      if (screw) {
        screw.position.y -= 0.003;
        screw.rotation.y += Math.PI;
      }
    }
    copy.updateMatrixWorld(true);
    const targets = pose.showAxes ? [1, 2, 3, 4].map((id) => 'cpu_mount_axis_' + id)
      : pose.nextScrew ? ['cpu_mount_screw_' + pose.nextScrew] : [];
    const markers = targets.flatMap((id) => {
      const node = copy.getObjectByName(id);
      return node ? [{ id, position: node.getWorldPosition(new Vector3()) }] : [];
    });
    return { model: copy, markers };
  }, [scene, step]);

  return <group position={[-0.03, 0.025, 0.045]}>
    <primitive object={model} />
    {markers.map(({ id, position }) => <mesh key={id} position={position} renderOrder={2}>
      <sphereGeometry args={[0.0024, 10, 8]} />
      <meshBasicMaterial color="#f3bb64" depthTest={false} depthWrite={false} />
    </mesh>)}
  </group>;
}

function BatteryConnectorFitSample({ step }: { step: number }) {
  const { scene } = useLoader(GLTFLoader, rootUrl + 'notebook-battery-connector-fit.glb');
  const { model, marker } = useMemo(() => {
    const copy = scene.clone(true);
    const plug = copy.getObjectByName('battery_dock_line_plug');
    const released = copy.getObjectByName('battery_dock_plug_released_anchor');
    const strap = copy.getObjectByName('battery_dock_service_strap');
    const harness = copy.getObjectByName('battery_dock_harness');
    copy.updateMatrixWorld(true);
    if (step >= 2 && step <= 4 && strap) strap.position.y -= 0.005;
    if (step === 3 && plug?.parent && released) {
      plug.position.copy(plug.parent.worldToLocal(released.getWorldPosition(new Vector3())));
      if (harness) harness.visible = false;
    }
    const anchorName = step <= 1 ? 'board_footprint' : step === 3 ? 'plug_released' : 'guide_center';
    const anchor = copy.getObjectByName('battery_dock_' + anchorName + '_anchor');
    return { model: copy, marker: anchor?.getWorldPosition(new Vector3()) };
  }, [scene, step]);

  return <group scale={5}>
    <group position={[0.03, 0.017, -0.04]}>
      <primitive object={model} />
      {marker && <mesh position={marker} renderOrder={2}>
        <sphereGeometry args={[0.00085, 10, 8]} />
        <meshBasicMaterial color={step === 2 || step >= 4 ? '#f3bb64' : '#55d9f3'} depthTest={false} depthWrite={false} />
      </mesh>}
    </group>
  </group>;
}

function NotebookModel({ view, step }: { view: NotebookView; step: number }) {
  return <group scale={10}>
    {view === 'shell' ? <>
      <group position={[0, 0.037, 0]}><ShellPart part="notebook-palmrest" step={step} /></group>
      {/* Exploded reference spacing demonstrates facing surfaces, with no claim of fitted clearance. */}
      <group rotation={[0, 0, Math.PI]} position={[0, step >= 4 ? -0.12 : -0.035, 0]}>
        <ShellPart part="notebook-base-cover" step={step} />
      </group>
    </> : view === 'base' ? <ShellPart part="notebook-base-cover" step={step} />
      : view === 'palmrest' ? <ShellPart part="notebook-palmrest" step={step} />
        : view === 'cooling' ? <CoolingSample step={step} />
          : view === 'battery' ? <BatterySample step={step} />
            : view === 'board' ? <BoardSample />
              : view === 'base-fit' ? <BaseFitSample step={step} />
                : view === 'usbc-fit' ? <UsbCFitSample step={step} />
                  : view === 'battery-fit' ? <BatteryFitSample step={step} />
                    : view === 'cooling-fit' ? <CoolingFitSample step={step} />
                      : view === 'exhaust-fit' ? <ExhaustFitSample step={step} />
                        : view === 'cpu-mount-fit' ? <CpuMountFitSample step={step} />
                          : view === 'battery-connector-fit' ? <BatteryConnectorFitSample step={step} />
                            : view === 'integrated' ? <IntegratedAssembly step={step} />
                              : <DisplaySample key={view} view={view} step={step} />}
  </group>;
}

function NotebookOrbit({ preset }: { preset: NotebookCamera }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.enableDamping = false;
    orbit.enablePan = false;
    orbit.minDistance = 2.9;
    orbit.maxDistance = 9;
    const requestFrame = () => invalidate();
    orbit.addEventListener('change', requestFrame);
    controls.current = orbit;
    return () => {
      orbit.removeEventListener('change', requestFrame);
      orbit.dispose();
      controls.current = null;
    };
  }, [camera, gl, invalidate]);
  useEffect(() => {
    if (preset === 'top') camera.position.set(0, 5.6, 0.01);
    else if (preset === 'bottom') camera.position.set(0, -5.6, 0.01);
    else if (preset === 'rear') camera.position.set(-0.8, -0.8, -5.2);
    else camera.position.set(3.6, 3.5, 4.6);
    camera.lookAt(0, 0, 0);
    controls.current?.update();
    invalidate();
  }, [camera, invalidate, preset]);
  return null;
}

export function NotebookRepairScene({ view, step, preset }: { view: NotebookView; step: number; preset: NotebookCamera }) {
  return <GameCanvas dpr={1} frameloop="demand"
    aria-label="笔记本教学机身及独立部件模型"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 40, position: [3.6, 3.5, 4.6] }}>
    <color attach="background" args={['#0d1d24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.7} />
    <directionalLight position={[-2, -3, -3]} intensity={1.8} />
    {(view === 'cooling' || view === 'battery' || view === 'display-fit') && <gridHelper args={[4.5, 18, '#365f60', '#224048']} position={[0, -0.06, 0]} />}
    <NotebookOrbit preset={preset} />
    <Suspense fallback={null}><NotebookModel view={view} step={step} /></Suspense>
  </GameCanvas>;
}
