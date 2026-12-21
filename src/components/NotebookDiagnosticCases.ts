type Evidence = { id: string; label: string; finding: string; after?: string[] };
type Decision = { label: string; feedback: string; correct?: boolean };
export type DiagnosticCase = {
  symptom: string; evidence: Evidence[]; required: string[]; diagnoses: Decision[];
  repair: string; retests: Decision[]; limitation: string;
};

// Simulated observations for the independent workshop; no formal case IDs or scores.
export const notebookDiagnosticCases: Record<string, DiagnosticCase> = {
  cooling: {
    symptom: '空闲正常，持续负载后温度上升并降频。风扇转速有反馈。',
    evidence: [
      { id: 'load', label: '比较负载、温度、频率和转速', finding: '同一负载下温度升高、频率下降，风扇仍有转速反馈。' },
      { id: 'air', label: '查看排风路径', finding: '本情景的格栅与排风路径未见堵塞。' },
      { id: 'contact', label: '隔离供电后观察冷板接触痕迹', after: ['load'], finding: '按模拟维修流程隔离供电并移开散热件后，接触痕迹不均匀。' },
    ], required: ['load', 'air', 'contact'],
    diagnoses: [
      { label: '冷板接触不均', correct: true, feedback: '接触痕迹与负载降频共同支持传热受限。转速反馈不能证明冷板贴合。' },
      { label: '风扇完全停转', feedback: '已有转速反馈，与完全停转不符。' },
      { label: '排风口堵塞', feedback: '本情景排风路径未见堵塞，需结合接触证据。' },
    ],
    repair: '按设备说明隔离供电，检查接触面与导热材料，按规定恢复材料并逐步固定冷板，接回风扇。',
    retests: [
      { label: '用相同持续负载比较温度和频率', correct: true, feedback: '模拟复测中降频解除。相同负载下的温度和频率变化支持维修有效。' },
      { label: '只看风扇能否转动', feedback: '维修前风扇也转动，无法证明传热恢复。' },
    ], limitation: '接触压力、材料厚度和扭矩无法由模型测定。',
  },
  battery: {
    symptom: '接适配器可以运行，电池状态正常，但离开适配器后无法运行。',
    evidence: [
      { id: 'adapter', label: '比较接电与离电表现', finding: '适配器供电时系统运行；模拟离电检查无法启动。' },
      { id: 'battery', label: '查看电池本体状态', finding: '本情景电池本体状态正常，主板未识别有效连接。' },
      { id: 'plug', label: '隔离供电后观察板端连接', after: ['adapter', 'battery'], finding: '底盖打开后，插头未完全就位，锁扣未闭合，线束仍在导槽中。' },
    ], required: ['adapter', 'battery', 'plug'],
    diagnoses: [
      { label: '电池板端连接未就位', correct: true, feedback: '本体状态与连接状态不同。未就位的插头能解释主板未识别。' },
      { label: '电池老化', feedback: '本情景本体状态正常，且已有连接未就位的证据。' },
      { label: '操作系统损坏', feedback: '重装系统无法解释物理插头和锁扣未就位。' },
    ],
    repair: '保持供电隔离，按机型说明释放线束约束，对齐插头、复位锁扣并恢复走线，再按流程恢复供电。',
    retests: [
      { label: '复查电池识别与离电运行', correct: true, feedback: '模拟识别恢复且可离电运行，支持连接恢复。' },
      { label: '只看适配器供电', feedback: '维修前适配器已能供电，不能确认电池路径恢复。' },
    ], limitation: '插拔方向和锁扣仅适用于样件；接触电阻与实际净空未知。禁止拉扯导线。',
  },
  display: {
    symptom: '系统持续运行，外接显示正常，内屏在特定开合姿态间歇熄灭。',
    evidence: [
      { id: 'settings', label: '核对亮度与显示输出设置', finding: '亮度和输出设置正常。' },
      { id: 'external', label: '比较内屏与外接画面', finding: '外接画面持续正常，内屏异常与开合姿态相关。' },
      { id: 'connector', label: '断电隔离后检查锁定与走线', after: ['settings', 'external'], finding: '本情景 eDP 连接松动，线束经过转轴；跨轴段实际净空未知。' },
    ], required: ['settings', 'external', 'connector'],
    diagnoses: [
      { label: 'eDP 连接间歇中断', correct: true, feedback: '姿态相关现象结合连接松动证据支持该判断。仅外接正常不足以排除面板故障。' },
      { label: '整个系统停止运行', feedback: '外接画面持续正常，系统仍在运行。' },
      { label: '亮度设置过低', feedback: '设置正常，且存在连接松动证据。' },
    ],
    repair: '隔离外部电源与内置电池后，按手册检查两端插接、锁扣及走线，复位并固定。',
    retests: [
      { label: '恢复供电后观察内屏与轻缓开合', correct: true, feedback: '模拟内屏恢复。若仍异常，继续检查线损、面板或板端。' },
      { label: '只检查外接显示', feedback: '外接原本正常，无法验证内屏链路。' },
    ], limitation: '跨轴弯折和线损未由模型验证。禁止带电插拔或扭动屏幕寻找故障。',
  },
  usb: {
    symptom: '一个 USB-C 侧口插入受阻，同一线缆在另一侧口可用。',
    evidence: [
      { id: 'compare', label: '比较同线缆在两侧的表现', finding: '另一侧可用，受阻集中在一个侧口。' },
      { id: 'opening', label: '断电后观察开窗与金属口壳', after: ['compare'], finding: '本情景中开窗与口壳错位，插头外壳碰到机身边缘。' },
      { id: 'tongue', label: '观察舌片和插拔方向', after: ['compare'], finding: '舌片未见明显损伤。禁止强插或用金属工具探测。' },
    ], required: ['compare', 'opening', 'tongue'],
    diagnoses: [
      { label: '侧口开窗与口壳错位', correct: true, feedback: '机械干涉解释插入受阻。该证据无法证明电气功能。' },
      { label: '充电器功率不足', feedback: '功率不足无法解释插头被机壳挡住。' },
    ],
    repair: '隔离供电后按样件关系复位侧梁并检查开窗净空，再恢复装配。',
    retests: [
      { label: '确认自然插入并复测该口支持的数据功能', correct: true, feedback: '模拟插入和数据功能恢复。端口的视频或充电能力仍需单独确认。' },
      { label: '仅检查充电器额定功率', feedback: '无法确认机械避让和数据连接。' },
    ], limitation: '模型对位不能证明电气连通、PD 或视频支持。',
  },
};
