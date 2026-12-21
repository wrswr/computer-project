import type { NotebookView } from '../scene/NotebookRepairScene';

const routes: { label: string; entry: NotebookView; views: NotebookView[]; before: string }[] = [
  { label: '打开底盖', entry: 'base-fit', views: ['shell', 'base', 'palmrest', 'base-fit'], before: '先关机并断开外接电源。按样件顺序处理防脱螺丝、可取螺丝和周边卡扣。' },
  { label: '断开内置电池', entry: 'battery-connector-fit', views: ['battery', 'battery-fit', 'battery-connector-fit'], before: '先移开底盖才能接触板端插头。只需处理其他部件时，按机型要求断开内置电池即可。更换电池时，再解除电池固定件并抬出整包。' },
  { label: '散热与固定', entry: 'cooling-fit', views: ['cooling', 'cooling-fit', 'exhaust-fit', 'cpu-mount-fit'], before: '底盖和内置电池断开后，再解除风扇线和散热固定件。冷板、热管、鳍片通常作为一组移出。' },
  { label: '主板与侧口', entry: 'board', views: ['board', 'usbc-fit'], before: '断开内置电池后，逐项辨认要释放的排线、固定件和侧口转接线。移出主板前，先解除跨越主板拆出路径的散热件、显示线和其他部件。' },
  { label: '屏幕与走线', entry: 'display-fit', views: ['display-shell', 'lcd', 'edp', 'display-fit'], before: '先断开内置电池，再释放底座侧屏线、天线及走线固定。支撑屏幕整件，最后解除铰链固定。LCD 光学层用于观察，设备维修通常更换面板总成。' },
];

const sampleLabels: Record<NotebookView, string> = {
  shell: '外壳分层示意',
  base: '独立底壳',
  palmrest: '独立 C 面',
  board: '独立主板',
  cooling: '独立散热模组',
  battery: '独立 OFFICE-4S 电池',
  'base-fit': '底座组合候选',
  'usbc-fit': '独立侧口适配候选',
  'battery-fit': '独立电池舱适配候选',
  'battery-connector-fit': '独立接头适配候选',
  'cooling-fit': '独立散热适配候选',
  'exhaust-fit': '壳体排风适配候选',
  'cpu-mount-fit': '独立主板固定候选',
  'display-shell': '独立屏幕外壳',
  lcd: '独立 LCD 样件',
  edp: '独立 eDP 样件',
  'display-fit': '屏幕组合候选',
  integrated: '七件资源的整机组合候选',
};

export function NotebookWorkshopRoute({ view, onSelect }: { view: NotebookView; onSelect: (view: NotebookView) => void }) {
  const active = routes.find((route) => route.views.includes(view)) ?? routes[0];

  return <details className="notebook-workshop-route" open>
    <summary>拆装顺序与准备</summary>
    <ol>
      <li>关机并断开外接电源，移开底盖。</li>
      <li>按机型规定断开内置电池。</li>
      <li>根据维修目标选择内部部件。回装按对应依赖逆向恢复连接和固定。</li>
    </ol>
    <nav className="notebook-workshop-tabs" aria-label="跳到拆装观察">
      {routes.map((route) => <button key={route.entry} type="button" aria-pressed={route === active}
        onClick={() => onSelect(route.entry)}>{route.label}</button>)}
    </nav>
    <p><strong>当前视图准备</strong>　{view === 'integrated' ? '按部件关系逐层观察。单独拆装可从上方入口进入对应样件。' : active.before}</p>
    <p><strong>资源类型</strong>　{sampleLabels[view]}。视图可自由切换，各自保留演示步骤。</p>
  </details>;
}
