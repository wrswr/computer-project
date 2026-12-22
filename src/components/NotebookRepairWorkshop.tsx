import { lazy, Suspense, useEffect, useState } from 'react';
import type { NotebookCamera, NotebookView } from '../scene/NotebookRepairScene';
import { cpuMountStages } from './NotebookCpuMountSteps';
import { NotebookWorkshopRoute } from './NotebookWorkshopRoute';
import { NotebookFaultPractice } from './NotebookFaultPractice';
import './NotebookRepairWorkshop.css';

const RepairScene = lazy(() => import('../scene/NotebookRepairScene').then((module) => ({ default: module.NotebookRepairScene })));

const views: { id: NotebookView; label: string; images: string[]; note: string }[] = [
  { id: 'integrated', label: '整机分层演示', images: [], note: '这是分层教学演示，不代表真实机械装配已完成或兼容性已验证。各部件按交接坐标显示，照片为各组样件参考近景。底盖扣合、主板支承和螺丝长度、冷板压力及风道间隙、USB-C 插接、电池走线、铰链孔位和合盖扫掠均待整机核对。' },
  { id: 'shell', label: '机身分层', images: ['notebook-palmrest-inside', 'notebook-base-cover-inside'], note: '两件约 320 × 220 mm 的外壳沿同一轮廓展示，分层间距为观察示意。卡扣、孔位和装配深度仍待整机对位。' },
  { id: 'base', label: '底壳与螺丝', images: ['notebook-base-cover', 'notebook-base-cover-inside'], note: '观察散热格栅、防脱件、可取螺丝及周边扣位。' },
  { id: 'palmrest', label: 'C 面承力中框', images: ['notebook-palmrest', 'notebook-palmrest-inside'], note: '观察键盘及触控板开口、固定支架、螺柱和卡扣接收座。' },
  { id: 'board', label: '主板独立样件', images: ['notebook-mainboard'], note: '主板为独立结构样件。原生内存、SSD、WLAN、CPU 与连接器用于辨认；机身固定和线束位置尚未完成适配。' },
  { id: 'cooling', label: '散热模组', images: ['notebook-cooling'], note: '独立单风扇、双热管教学样件。可辨认涡轮蜗壳、排风鳍片、冷板及四点固定。当前未与 Mobile Study 14 的主板或出风口对位。' },
  { id: 'battery', label: '封装电池', images: ['notebook-battery', 'battery-connector'], note: 'OFFICE-4S · 56 Wh 为游戏教学电池规格。机械外形参考另一种 16 英寸设备结构，独立展示；电池舱及主板接口尚未与本机身适配。' },
  { id: 'display-shell', label: '屏幕外壳', images: ['notebook-display-shell'], note: '独立屏幕 A/B 壳样件。外壳宽 324 mm，下机身宽 320 mm，名义相差 4 mm。整机合盖、转轴孔位及线束转弯空间仍待对位。' },
  { id: 'lcd', label: 'LCD 层叠', images: ['notebook-lcd-panel'], note: '14 英寸 LCD 样件的显示区为 310 × 174 mm，后托盘为 318 × 185 mm。外框配合需按后托盘和层叠厚度核对。' },
  { id: 'edp', label: 'eDP 排线', images: ['edp-connector'], note: '独立的 30 触点横插接头样件。LCD 样件自带屏端接头，两个视图分别展示各自的连接结构。实际线束须按设备型号配对。' },
  { id: 'display-fit', label: '屏幕总成', images: ['notebook-display-fit'], note: '3D 使用比例已修正的 LCD、摄像头板和两侧转轴。屏幕外壳宽 324 mm，下机身宽 320 mm。底座孔位、合盖间隙和跨转轴走线仍待核对。' },
  { id: 'base-fit', label: '底座总成', images: ['notebook-base-fit'], note: '3D 使用已校正朝向的底壳和主板，以及重新定位的扣座。底盖扣合量、主板支承接触和内部部件的实际避让待核对。' },
  { id: 'usbc-fit', label: 'USB-C 侧口适配', images: ['notebook-usbc-fit'], note: '独立侧梁候选。板端插接、开口公差、小板固定、侧梁与底盖间隙以及线束弯折空间仍待核对。' },
  { id: 'battery-fit', label: '电池舱适配', images: ['notebook-battery-fit'], note: '独立电池舱样件，窄型封装电池约 248 × 42 × 5.8 mm。底盖参考面的名义余量约 5 mm，仍需核对加强筋、螺丝头和底盖卡扣。触控板按压行程、中央支承避让及电池取出路径也待对位。' },
  { id: 'battery-connector-fit', label: '电池主板端接头', images: ['notebook-battery-connector-fit'], note: '独立接头适配样件。插座最低处距底盖外参考平面名义为 3.25 mm，尚未扣除内筋、插头行程和线束占位。实际净空、线束弯折半径和锁扣行程仍待核对。' },
  { id: 'cooling-fit', label: '散热模组适配', images: ['notebook-cooling-fit'], note: '3D 风扇进气面已朝向底盖。四点固定和排风开口可在各自候选视图查看。进气格栅与风扇的间隙、支耳、出风高度、冷板压合和线束避让仍待核对。' },
  { id: 'exhaust-fit', label: '后缘排风开口', images: ['notebook-exhaust-fit'], note: '后梁和底盖翻边为约 45 mm 宽级出风件预留 50 mm 的名义开口。冷板接触压力、进气间隙、导风件贴合和卡扣压入量仍待核对。近景含散热件作位置参考。' },
  { id: 'cpu-mount-fit', label: 'CPU 四点固定', images: ['notebook-cpu-mount-fit'], note: '独立主板固定样件，四处 3.0 mm 贯通孔的名义孔距为 42 × 24 mm。冷板接触压力、孔缘绝缘、热管与底盖净空仍待核对。写真图中的冷板用于说明接触位置。' },
];
const stages = [
  { label: '确认模拟断电', note: '观察机身底面，先确认模拟关机和外部电源断开。' },
  { label: '松开固定螺丝', note: '上盖与底壳仍保留分层示意。辨认两枚防脱螺丝及六枚可独立取出的螺丝。' },
  { label: '释放周边卡扣', note: '螺丝松开后检查周边扣位。普通螺丝已在模型中提起，防脱件仍留在底壳上。' },
  { label: '移开底壳', note: '普通螺丝已从演示中取出。确认周边卡扣已释放，再移开底盖。' },
  { label: '复位演示', note: '底壳已拉开供观察。实际内部维修需按机型要求完成内置电池断电，主板样件可切换独立查看。' },
];
const coolingStages = [
  { label: '确认模拟断电', note: '先完成模拟关机、外部电源及内置电池断线确认，再观察散热模组。' },
  { label: '观察断开风扇接头', note: '识别风扇线端。此独立资产没有主板端针排，模型以分离姿态示意断线。' },
  { label: '松开散热固定件', note: '插头已移开，静态线尾暂隐藏以便观察。按样板及设备说明确认固定件顺序。' },
  { label: '移出散热组件', note: '四颗固定螺丝已模拟松开。确认其余固定和连接已释放后，再整体抬起散热模组。' },
  { label: '复位演示', note: '散热组件移出示意。风扇、冷板、热管与鳍片仍保持各自的完整组件结构。' },
];
const batteryStages = [
  { label: '确认模拟断电', note: '先确认模拟关机与外部电源断开，并观察电池供电连接器。' },
  { label: '沿接口轴断开线端', note: '按样板插拔方向观察电池插头和主板端插座。' },
  { label: '松开电池固定螺丝', note: '插头已移出插座。静态线尾暂隐藏，便于观察连接区域与固定耳。' },
  { label: '抬起整包电池', note: '五颗固定螺丝已提起，确认所有固定件和连接已释放后，整体抬离封装电池。' },
  { label: '复位演示', note: '完整封装电池已抬起。电芯与保护电路保留在封装内，游戏电池健康和运行读数由原规则提供。' },
];
const displayShellStages = [
  { label: '分离内边框', note: '辨认外盖、内边框、摄像头开孔与周边卡爪。真实拆卸前按设备手册确认断电和固定方式。' },
  { label: '复位演示', note: '内边框已沿正面法向分离。检查后盖内的屏体支撑垫、下侧走线槽和两处铰链加强位。' },
];
const lcdStages = [
  { label: '展开光学层', note: '观察面板总成、底部驱动板及屏端接头。真实设备通常按面板总成更换。' },
  { label: '还原层叠', note: '由背面到正面观察反射片、导光与匀光层、偏光片、液晶和滤色层。层间距已放大，便于观察。' },
];
const edpStages = [
  { label: '确认模拟断电', note: '先确认模拟关机、外接电源断开并按机型要求断开内置电池。' },
  { label: '翻开样件锁条', note: '辨认屏蔽壳与锁条转轴。锁扣操作方向以设备手册为准。' },
  { label: '沿插拔轴移开插头', note: '锁条已打开。沿与主板平行的插拔轴移开插头，线尾随插头移动。' },
  { label: '复位演示', note: '观察露出的双端接合位置。复装时先对齐插头，再恢复固定及线束走向。' },
];
const displayFitStages = [
  { label: '观察共轴转轴', note: '先确认模拟断电。观察左右转轴的固定侧与随屏幕转动的侧叶片。' },
  { label: '定位底座走线', note: '转动姿态用于看清共轴关系。黄色定位点标示左右转接片，连接侧叶片与屏内加强座。' },
  { label: '确认解除底座固定', note: '青色为 eDP 出线点，白色为 MAIN 天线，紫色为 AUX 天线。先按机型说明断开底座端连接、解除线束约束，再处理铰链固定件。' },
  { label: '移出屏幕总成', note: '左右铰链底座的螺丝已从示意中移除。支撑屏幕整件，再从底座移开。' },
  { label: '分离屏幕内边框', note: '总成已按示意抬离参考平面。屏内线尾仍随屏幕保留，便于辨认各自的走线路径。' },
  { label: '复位演示', note: '内边框已沿屏幕正面分离，可观察 LCD 外框、摄像头安装位置和线束导槽。' },
];
const baseFitStages = [
  { label: '确认模拟断电', note: '从底面辨认底壳及八个固定位置。先确认模拟关机和外部供电断开。' },
  { label: '解除底盖螺丝', note: '松开两颗防脱螺丝，移出另外六颗。防脱螺丝仍留在底盖上。' },
  { label: '释放卡扣并移开底盖', note: '沿周边辨认接收座和卡舌。确认各扣位释放后，再移出底盖。' },
  { label: '观察底座走线', note: '对照从后缘进入底座的 eDP 屏线与左右 MAIN、AUX 天线。三条线用于辨认路径，实际端头对位与弯折余量待核对。' },
  { label: '解除固定并查看主板支承', note: '模拟确认内置电池已断开，并解除穿越主板的线束、部件和固定件。接下来可将主板向底盖侧移出。' },
  { label: '复位演示', note: '主板已移到侧方供观察。黄色点标出中框上的七处支承，PCB 的固定孔与支承位置对应。拆装间隙为示意。' },
];
const usbCFitStages = [
  { label: '显示接口小板', note: '先观察两侧替换梁，各有两个开窗。青色点标出外部插头的对位中心。' },
  { label: '显示转接线束', note: '开窗内侧各有一块双口小板。观察金属口壳与固定耳，核对插口和侧梁开窗的位置关系。' },
  { label: '返回侧梁开窗', note: '沿四条转接线观察它们从侧口小板通往哪里。黄色点是主板侧对位点，供电协商和传输能力以原病例读数为准。' },
];
const batteryFitStages = [
  { label: '确认模拟断电', note: '先确认模拟关机和外部供电断开。观察窄型封装电池、五处固定耳和舱内支承。' },
  { label: '分离电池插头', note: '青色点标出板端插座。确认样件锁扣已释放，再朝电池方向沿接口轴移开线端。' },
  ...Array.from({ length: 5 }, (_, index) => ({
    label: '取出第 ' + (index + 1) + ' 颗螺丝',
    note: index === 0
      ? '插头已分离，静态线束暂隐藏。黄色点标出第一处固定点。'
      : '前 ' + index + ' 颗已移除。黄色点标出下一处固定点，观察螺丝、安装耳与固定柱的关系。',
  })),
  { label: '移出整包电池', note: '五处固定已解除。将封装电池连同安装耳、线端一起向底盖侧移出，板端插座与支承留在舱内。' },
  { label: '复位演示', note: '电池已离开安装面并移到一旁，便于观察固定柱和支承。实机拆出空间和布线以对应设备要求为准。' },
];
const batteryConnectorStages = [
  { label: '确认模拟关机与断开外部电源', note: '从青色点观察插座与定位托座。辨认托座两侧定位脚和隔开插座与托座的绝缘垫。' },
  { label: '解除导向槽束带', note: '保持插头就位，先辨认走线方向与束带固定位置。' },
  { label: '沿退出方向移开插头', note: '束带已移开。黄色点标出导向槽与槽底绝缘垫。按样件说明解除插头锁扣，再沿局部 +Z 朝电池侧退出。' },
  { label: '沿相反方向插回', note: '青色点标出退出位置。静态线束暂隐藏，以便观察插头与插座的间距。' },
  { label: '恢复走线固定', note: '插头已沿局部 −Z 对齐复位。观察线束进入导向槽的位置，再恢复束带固定。' },
  { label: '复位演示', note: '束带已复位。真实走线需核对底盖内部空间、邻近线束及弯折余量。' },
];
const coolingFitStages = [
  { label: '追踪热管与气流', note: '黄色点标出冷板与处理器的接触位置。观察两根铜热管如何将热量送往后方鳍片。' },
  { label: '确认模拟断电', note: '青色点为底盖侧进气，橙色点为后缘出风。气流经离心风扇和鳍片排出。准备操作前先确认关机及内外供电已断开。' },
  { label: '分离风扇线端', note: '青色点是板端接头的参考位置。先解除风扇线，再处理散热固定件。' },
  ...Array.from({ length: 4 }, (_, index) => ({
    label: '松开第 ' + (index + 1) + ' 处固定',
    note: index === 0
      ? '风扇插头已移开，静态线尾暂隐藏。黄色点标示样件的第一处固定点。'
      : '黄色点标出下一处固定点。已松开的螺丝仍留在散热件上。实机顺序以对应维修手册为准。',
  })),
  { label: '移开冷板与热管总成', note: '四处固定已松开。沿底盖方向移出样件的冷板、热管和鳍片，风扇与出风口留在原位供对照。' },
  { label: '复位演示', note: '散热件已移开。观察冷板与支承、鳍片与出风口之间的相对位置。' },
];
const exhaustFitStages = [
  { label: '展开底盖通道', note: '从后侧观察出口。三个青色点标出后梁开口的两边与中心，上方跨梁仍保留。' },
  { label: '对照移位卡扣', note: '底盖已拉开供观察。对照底盖内外翻边避让的位置，以及后梁开口与机内导风件预留的通道。' },
  { label: '返回后梁开口', note: '黄色点是移位后的第 5 卡扣接收座，紫色点是底盖对应卡舌。样件将两者从 X = −70 mm 处移至 X = −98 mm，为排风口让位。' },
];
const integratedStages = [
  { label: '观察底座与断电准备', note: '先看 C 面、替换底盖、后缘排风口和四个 USB-C 侧口。内部操作前需关机并隔离外部及内置供电。', images: ['notebook-base-fit', 'notebook-exhaust-fit'] },
  { label: '定位主板与背托', note: '底盖拉开放在一旁。观察四孔主板、七处机身固定点及板背绝缘托架。板体与支承高度待核对。', images: ['notebook-base-fit', 'notebook-cpu-mount-fit'] },
  { label: '加入散热模组', note: '观察冷板、四点固定和热管如何接到鳍片及后缘开口。冷板接触压力、风扇与格栅净空待核对。', images: ['notebook-cooling-fit', 'notebook-exhaust-fit'] },
  { label: '加入电池与主板端接头', note: '观察窄电池、五处固定和主板端详细接头。插接深度、导线弯折和触控板避让待核对。', images: ['notebook-battery-fit', 'notebook-battery-connector-fit'] },
  { label: '对齐屏幕总成', note: '两侧铰链沿同一参考轴展示。屏幕以打开姿态观察，底座固定端留在原位，跨轴的 eDP 与天线余段待配。', images: ['notebook-display-fit'] },
  { label: '回到机身层', note: '底盖回到候选位置，屏幕保留打开示意。扣合深度、闭合角及实际碰撞仍待实测。', images: ['notebook-base-fit', 'notebook-display-fit'] },
];
const assemblyFlows = {
  'display-shell': displayShellStages,
  lcd: lcdStages,
  edp: edpStages,
  'display-fit': displayFitStages,
  'base-fit': baseFitStages,
  'usbc-fit': usbCFitStages,
  'battery-fit': batteryFitStages,
  'battery-connector-fit': batteryConnectorStages,
  'cooling-fit': coolingFitStages,
  'exhaust-fit': exhaustFitStages,
  'cpu-mount-fit': cpuMountStages,
  integrated: integratedStages,
};

function isAssemblyView(view: NotebookView): view is keyof typeof assemblyFlows {
  return Object.hasOwn(assemblyFlows, view);
}

export function NotebookRepairWorkshop({ onBack, initialView = 'shell', backLabel = '返回整机装配舱' }: {
  onBack?: () => void; initialView?: NotebookView; backLabel?: string;
}) {
  type IntegratedPlayback = 'forward' | 'reverse' | null;
  const [view, setView] = useState<NotebookView>(initialView);
  const [showModel, setShowModel] = useState(false);
  const [preset, setPreset] = useState<NotebookCamera>('angle');
  const [shellStep, setShellStep] = useState(0);
  const [coolingStep, setCoolingStep] = useState(0);
  const [batteryStep, setBatteryStep] = useState(0);
  const [assemblySteps, setAssemblySteps] = useState<Partial<Record<keyof typeof assemblyFlows, number>>>({});
  const [failedImages, setFailedImages] = useState<Record<string, true>>({});
  const [integratedPlayback, setIntegratedPlayback] = useState<IntegratedPlayback>(null);
  const [integratedPlaybackStatus, setIntegratedPlaybackStatus] = useState('可逐步查看分层关系，也可播放顺序或逆序演示。');
  const current = views.find((item) => item.id === view) ?? views[0];
  const assemblyView = isAssemblyView(view) ? view : null;
  const flow = assemblyView ? assemblyFlows[assemblyView] : view === 'cooling' ? coolingStages : view === 'battery' ? batteryStages : stages;
  const step = assemblyView ? assemblySteps[assemblyView] ?? 0 : view === 'cooling' ? coolingStep : view === 'battery' ? batteryStep : shellStep;
  const stage = flow[step];
  const images = view === 'integrated' ? integratedStages[step].images : current.images;
  const shellFlow = view === 'shell' || view === 'base' || view === 'palmrest';
  const stepTitle = shellFlow ? '开盖演示' : assemblyView ? current.label : view === 'cooling' ? '散热模组拆卸' : '电池拆卸';

  function updateStep(next: number) {
    if (view === 'integrated') setPreset(next > 0 && next < 4 ? 'bottom' : 'angle');
    if (view === 'cpu-mount-fit' && (next === 1 || step === 1)) {
      setPreset(next === 1 ? 'top' : 'bottom');
    }
    if (assemblyView) setAssemblySteps((previous) => ({ ...previous, [assemblyView]: next }));
    else if (view === 'cooling') setCoolingStep(next);
    else if (view === 'battery') setBatteryStep(next);
    else {
      setShellStep(next);
      setView('shell');
    }
  }

  function startIntegratedPlayback(direction: Exclude<IntegratedPlayback, null>) {
    setShowModel(true);
    const endpoint = integratedStages.length - 1;
    const target = direction === 'forward' ? endpoint : 0;
    const start = direction === 'forward' ? 0 : endpoint;
    const prefersReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setIntegratedPlayback(null);
    if (prefersReducedMotion) {
      updateStep(target);
      setIntegratedPlaybackStatus(direction === 'forward'
        ? '已直接切换到顺序演示末段。系统启用了减少动态效果，仍可用逐步按钮查看各阶段。'
        : '已直接切换到逆序演示末段。系统启用了减少动态效果，仍可用逐步按钮查看各阶段。');
      return;
    }
    if (step === target) updateStep(start);
    setIntegratedPlayback(direction);
    setIntegratedPlaybackStatus(direction === 'forward' ? '顺序装配演示播放中。任意逐步操作都会暂停并交给你接管。' : '逆序拆解演示播放中。任意逐步操作都会暂停并交给你接管。');
  }

  function takeOverIntegratedPlayback(message = '已暂停演示，现在由你逐步操作。') {
    setIntegratedPlayback(null);
    setIntegratedPlaybackStatus(message);
  }

  useEffect(() => {
    if (view !== 'integrated' || integratedPlayback === null) return;
    const timer = window.setInterval(() => {
      const endpoint = integratedStages.length - 1;
      const atEnd = integratedPlayback === 'forward' ? step >= endpoint : step <= 0;
      if (atEnd) {
        setIntegratedPlayback(null);
        setIntegratedPlaybackStatus(integratedPlayback === 'forward' ? '顺序演示完成。可逆序播放、逐步检查或复位。' : '逆序演示完成。可顺序播放、逐步检查或复位。');
        return;
      }
      const next = step + (integratedPlayback === 'forward' ? 1 : -1);
      setAssemblySteps((previous) => ({ ...previous, integrated: next }));
      setPreset(next > 0 && next < 4 ? 'bottom' : 'angle');
    }, 1100);
    return () => window.clearInterval(timer);
  }, [integratedPlayback, step, view]);

  function selectView(id: NotebookView) {
    if (integratedPlayback !== null) setIntegratedPlaybackStatus('视图已切换，自动演示已暂停。返回整机分层演示后可手动操作或重新播放。');
    setIntegratedPlayback(null);
    setView(id);
    if (id === 'integrated') {
      const active = assemblySteps.integrated ?? 0;
      setPreset(active > 0 && active < 4 ? 'bottom' : 'angle');
      return;
    }
    if (id === 'cpu-mount-fit') {
      setPreset(assemblySteps[id] === 1 ? 'top' : 'bottom');
      return;
    }
    if (id === 'base-fit' || id === 'battery-fit' || id === 'battery-connector-fit' || id === 'cooling-fit') setPreset('bottom');
    else if (id === 'exhaust-fit') setPreset('rear');
    else setPreset('angle');
  }

  return <section className="notebook-repair-workshop" aria-label="笔记本维修工作台">
    <header>{onBack && <button type="button" className="secondary-button" onClick={onBack}>← {backLabel}</button>}<h3>笔记本维修工作台</h3><p>Mobile Study 14 · 教学机身结构与独立部件样件</p></header>
    <NotebookWorkshopRoute view={view} onSelect={selectView} />
    <div className="notebook-workshop-tabs" role="group" aria-label="选择观察部件">
      {views.map(({ id, label }) => <button key={id} type="button" aria-pressed={view === id} onClick={() => selectView(id)}>{label}</button>)}
    </div>
    <div className="notebook-workshop-tabs" role="group" aria-label="选择显示方式">
      <button type="button" aria-pressed={!showModel} onClick={() => setShowModel(false)}>写真近景</button>
      <button type="button" aria-pressed={showModel} onClick={() => setShowModel(true)}>3D 旋转观察</button>
      {showModel && (['angle', 'top', 'bottom', 'rear'] as const).map((id) => <button key={id} type="button" aria-pressed={preset === id} onClick={() => setPreset(id)}>{id === 'angle' ? '斜视' : id === 'top' ? '上方' : id === 'bottom' ? '下方' : '后侧'}</button>)}
    </div>
    {showModel ? <div className="notebook-workshop-canvas">
      <Suspense fallback={<p role="status">正在载入笔记本模型…</p>}><RepairScene view={view} step={step} preset={preset} /></Suspense>
    </div> : <div className="notebook-workshop-photos">
      {images.map((image) => !failedImages[image] && <img key={image} src={`${import.meta.env.BASE_URL}hardware-studio/notebook/${image}.png`}
        alt={current.label + (image.endsWith('-inside') ? '内部结构' : '结构近景')}
        loading="lazy" decoding="async" onError={() => setFailedImages((previous) => ({ ...previous, [image]: true }))} />)}
    </div>}
    <p>{current.note}</p>
    {view !== 'board' && <div className="notebook-workshop-steps">
      <strong>{stepTitle} · {step + 1} / {flow.length}</strong>
      <p role="status">{stage.note}</p>
      {view === 'integrated' ? <div className="notebook-integrated-controls" role="group" aria-label="整机分层演示控制">
        <div className="notebook-workshop-tabs">
          <button type="button" onClick={() => startIntegratedPlayback('forward')}>一键顺序装配演示</button>
          <button type="button" onClick={() => startIntegratedPlayback('reverse')}>一键逆序拆解演示</button>
          {integratedPlayback && <button type="button" onClick={() => takeOverIntegratedPlayback()}>暂停并接管</button>}
          <button type="button" onClick={() => { takeOverIntegratedPlayback('演示已复位到起始分层状态。'); updateStep(0); }}>复位到起始状态</button>
        </div>
        <div className="notebook-workshop-tabs">
          <button type="button" disabled={step === 0} onClick={() => { takeOverIntegratedPlayback(); updateStep(step - 1); }}>上一步</button>
          <button type="button" disabled={step >= flow.length - 1} onClick={() => { takeOverIntegratedPlayback(); updateStep(step + 1); }}>{stage.label}</button>
        </div>
        <p className="notebook-integrated-playback-status" role="status" aria-live="polite">{integratedPlaybackStatus}</p>
      </div> : <div className="notebook-workshop-tabs">
        <button type="button" disabled={step === 0} onClick={() => updateStep(step - 1)}>上一步</button>
        <button type="button" onClick={() => updateStep((step + 1) % flow.length)}>{stage.label}</button>
      </div>}
    </div>}
    {view === 'integrated' && <NotebookFaultPractice onObserve={(next) => {
      takeOverIntegratedPlayback('练习操作已接管分层演示。');
      setAssemblySteps((previous) => ({ ...previous, integrated: next }));
      setPreset(next > 0 && next < 4 ? 'bottom' : 'angle');
    }} />}
    <small>拖动旋转、滚轮缩放；也可用视角按钮。工作台操作用于独立教学，本局装机选件与评分仍在原装配舱调整。</small>
  </section>;
}
