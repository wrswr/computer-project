import { useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { Group, PropertyBinding, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const files = [
  'notebook-base-fit-transforms', 'notebook-exhaust-fit', 'notebook-cpu-mount-fit',
  'notebook-cooling-fit-transforms', 'notebook-battery-fit', 'notebook-battery-connector-fit',
  'notebook-display-fit-transforms',
];
const counts = [2, 3, 4, 6, 7, 7];
const oldCoolingNodes = ['Fixed spring ear return', 'Open spring screw ear', 'Stamped cold-plate arm']
  .flatMap((name) => ['', '.001', '.002', '.003'].map((suffix) => PropertyBinding.sanitizeNodeName(name + suffix)));

function hide(root: Object3D, ...names: string[]) {
  for (const name of names) {
    const part = root.getObjectByName(name);
    if (part) part.visible = false;
  }
}

export function NotebookIntegratedAssembly({ step }: { step: number }) {
  const sources = useLoader(GLTFLoader, files.slice(0, counts[step]).map(
    (name) => `${import.meta.env.BASE_URL}hardware-studio/notebook/${name}.glb`,
  ));
  const assembly = useMemo(() => {
    const root = new Group();
    const [base, shell, pcb, cooling, battery, dock, display] = sources.map(({ scene }) => scene.clone(true));
    root.add(base, shell);
    hide(base, 'fit_base_cover_release', 'palmrest_bottom_cover_mating_rim', 'fit_receiver_rear_5', 'notebook_mainboard_asset');
    if (!pcb) hide(base, 'fit_mainboard_fasteners');
    const cover = shell.getObjectByName('exhaust_replacement_cover');
    if (cover && step > 0 && step < 5) {
      cover.position.y -= 0.045;
      cover.position.x += 0.175;
    }

    if (pcb) {
      root.add(pcb);
      const board = pcb.getObjectByName('cpu_mount_pcb_variant');
      const backing = pcb.getObjectByName('cpu_mount_insulated_backing');
      const release = base.getObjectByName('fit_mainboard_release');
      if (board && release) release.attach(board);
      if (board && backing) board.attach(backing);

      const retainer = pcb.getObjectByName('cpu_mount_coldplate_retainer');
      if (cooling) {
        root.add(cooling);
        hide(cooling, ...oldCoolingNodes);
        for (let index = 1; index <= 4; index += 1) {
          hide(cooling, 'fit_cooling_mount_' + index, 'fit_cooling_screw_' + index);
        }
        const coldAssembly = cooling.getObjectByName('fit_cooling_heat_sink');
        if (retainer && coldAssembly) coldAssembly.attach(retainer);
      } else if (retainer) retainer.visible = false;

      if (battery && dock) {
        root.add(battery, dock);
        hide(battery, 'fit_battery_board_socket', 'fit_battery_line_plug', 'fit_battery_line_harness');
        hide(pcb, 'cpu_mount_mobile_battery_connector');
        // The variant board now sits under the base release group.
        if (board) hide(board, 'cpu_mount_mobile_battery_connector');
        const socket = dock.getObjectByName('battery_dock_board_socket');
        const cradle = dock.getObjectByName('battery_dock_socket_cradle');
        if (board && socket) board.attach(socket);
        if (board && cradle) board.attach(cradle);
      }
    }

    if (display) {
      root.add(display);
      const target = base.getObjectByName('fit_display_axis_center_anchor');
      const pivot = display.getObjectByName('fit_lid_pivot');
      if (target && pivot) {
        const shift = target.getWorldPosition(new Vector3()).sub(pivot.getWorldPosition(new Vector3()));
        display.position.add(shift);
        for (const side of ['left', 'right']) {
          const fixed = display.getObjectByName(`fit_${side}_hinge_base`);
          if (fixed) root.attach(fixed);
        }
        // A reference viewing pose. No closing angle or motion sweep is inferred.
        pivot.rotation.x += Math.PI * 0.47;
      }
    }
    return root;
  }, [sources, step]);

  return <group scale={step > 0 && step < 5 ? 0.78 : 1}
    position={step > 0 && step < 5 ? [-0.06, 0, 0] : [0, 0, 0]}>
    <primitive object={assembly} />
  </group>;
}
