import { useState } from 'react';

type ObservationTask = {
  question: string;
  choices: [string, string];
  correct: 0 | 1;
  explanation: string;
};

const tasks: Record<string, ObservationTask> = {
  cpu: { question: '要确认处理器能否装到主板上，先看哪一项？', choices: ['插座与定位结构', '金属顶盖颜色'], correct: 0, explanation: '核对插座、定位结构与主板支持资料，再判断是否可以安装。' },
  Socket: { question: '处理器放入插座前，哪项线索最有意义？', choices: ['插座边缘颜色', '定位标记及防呆结构'], correct: 1, explanation: '观察相应的定位标记、缺口或边角结构，结合平台说明确认方向。' },
  gpu: { question: '要判断独立显存容量，应该查看什么？', choices: ['显卡具体型号的规格', '散热风扇数量'], correct: 0, explanation: '显存容量与 GPU 核心性能是不同的规格。风扇数量主要反映散热结构。' },
  'pcie-latch': { question: '显卡在插槽端的固定点在哪里？', choices: ['插槽末端卡扣', '数据触点本身'], correct: 0, explanation: '定位卡扣及其对应的卡舌，再按具体主板结构处理固定关系。' },
  'gpu-bracket': { question: '哪一部分把显卡固定到机箱后框？', choices: ['显卡的供电线', '挡板固定耳与螺丝'], correct: 1, explanation: '后部挡板提供机箱固定。显卡同时还受主板插槽的固定结构约束。' },
  'gpu-pcie-6plus2': { question: '六针主体加两针副头用在哪里？', choices: ['CPU 辅助供电', '显卡辅助供电'], correct: 1, explanation: 'PCIe 6+2 对应显卡供电，CPU/EPS 4+4 是另一类连接器。' },
  'gpu-12v-2x6': { question: '仅凭这一张插头外形图能否断定所有线缆兼容？', choices: ['需要核对显卡和线缆的明确规格', '外形相似即可'], correct: 0, explanation: '照片可以帮助辨认触点与结构，实际兼容性需要设备的接口规格。' },
  memory: { question: '两条内存的容量相同，就能替换安装吗？', choices: ['先比较代际与缺口', '只比较容量'], correct: 0, explanation: '容量是独立指标。先确认主板支持的内存代际与安装结构。' },
  ddr5: { question: '板上颗粒数量能否直接确定这条内存的容量？', choices: ['可以直接确定', '还需核对模块型号及规格'], correct: 1, explanation: '颗粒容量和组织方式会影响模块总容量，型号资料更适合核对。' },
  'dimm-slot': { question: '装入 DIMM 前应先观察哪两处？', choices: ['缺口与定位键', '散热片的品牌标记'], correct: 0, explanation: '缺口和定位键帮助确定内存代际及方向，卡扣负责固定。' },
  storage: { question: 'M.2 是哪一类信息？', choices: ['外形与连接规格', '一种固定的读取速度'], correct: 0, explanation: 'M.2 描述结构规格，具体协议、长度以及速度仍需核对设备资料。' },
  nvme: { question: 'SSD 的标称速度应该从哪里核对？', choices: ['PCB 的颜色', '该型号及其接口规格'], correct: 1, explanation: '实际传输还取决于控制器、链路和负载条件。' },
  'm2-heatsink': { question: '观察新导热垫时，应该重点核对什么？', choices: ['保护膜和贴合区域', '散热片颜色'], correct: 0, explanation: '核对保护膜、贴合范围、厚度及固定结构，实际安装按对应产品说明。' },
  'sata-drive-io': { question: '较窄的七针接口用于什么？', choices: ['数据传输', 'SSD 供电'], correct: 0, explanation: '七针接口连主板数据路径，十五针接口连电源线束。' },
  ATX: { question: '在主板上定位内存的安装位置，应找什么？', choices: ['DIMM 插槽', 'PCIe 显卡插槽'], correct: 0, explanation: 'DIMM 和 PCIe 有各自的形状、定位结构与功能，不能仅按外形长度判断。' },
  psu: { question: '判断电源能否满足整机功率需求，哪个信息更直接？', choices: ['设备额定规格与整机负载', '电源机身颜色'], correct: 0, explanation: '供电能力要结合额定规格、接口和负载需求。' },
  atx24: { question: '宽大的 ATX 24 针连接器主要连接哪里？', choices: ['显卡', '主板主供电'], correct: 1, explanation: 'ATX 24 针用于主板主供电，CPU 与部分显卡还有独立辅助供电路径。' },
  eps8: { question: 'EPS 4+4 连接器的用途是什么？', choices: ['主板 CPU 辅助供电', '显卡 PCIe 供电'], correct: 0, explanation: 'CPU/EPS 与显卡 PCIe 使用不同的接头标识和配对结构。' },
  cooler: { question: '热管与鳍片的共同作用是什么？', choices: ['把热量传向流动空气', '提高处理器核心数量'], correct: 0, explanation: '热管与鳍片组成散热路径，风扇及风道影响热量排出。' },
  fan: { question: '要判断风扇工作是否符合负载需求，先查看什么？', choices: ['仅听是否有声音', '转速反馈、温度及控制响应'], correct: 1, explanation: '声音只能提供线索，结合转速、温度和控制读数才能进一步判断。' },
  pwm4: { question: '辨认 PWM 风扇插头的安装方向，应该观察什么？', choices: ['针排与偏置导向片', '任意四根线都可直接连接'], correct: 0, explanation: '针排、导向结构和主板接口标识共同帮助辨认配对关系。' },
  'front-io': { question: '前置 USB 设备异常，哪项对照更有帮助？', choices: ['同一设备换到已知正常的后置 USB 口', '直接把所有 USB 设备换掉'], correct: 0, explanation: '在设备和外接线材条件一致时比较端口表现，有助于定位问题所在的路径。' },
  'cable-clip': { question: '理线后应该留意哪类空间？', choices: ['侧板净空与扇叶附近', '只有线缆的颜色搭配'], correct: 0, explanation: '理线夹固定线束，需要检查其经过的位置与其他部件之间的空间关系。' },
  'usb3-header': { question: '19 针主板前置 USB 接头的防呆线索在哪里？', choices: ['缺针与对应封孔', '线端外壳的颜色'], correct: 0, explanation: '还需结合导向槽及插头凸键确认方向。' },
  'type-e': { question: 'Type-E 接头是否凭外形就能确定充电功率？', choices: ['可以', '需核对主板、线材与接口规格'], correct: 1, explanation: '接头外形用于辨认结构，传输和充电能力取决于实际规格。' },
};

export function AtlasObservationTask({ image, alreadySolved, onSolved }: { image: string; alreadySolved: boolean; onSolved: () => void }) {
  const [choice, setChoice] = useState<0 | 1 | null>(null);
  const task = tasks[image];
  if (!task) return null;
  const displayedChoice = alreadySolved ? task.correct : choice;
  const solved = displayedChoice === task.correct;

  return <section className="atlas-observation-task" aria-label="部件观察练习">
    <strong>{task.question}</strong>
    <div className="atlas-observation-choices" role="group" aria-label="选择观察结论">
      {task.choices.map((label, index) => <button key={label} type="button" aria-pressed={displayedChoice === index} disabled={solved} onClick={() => {
        const selected = index as 0 | 1;
        setChoice(selected);
        if (selected === task.correct) onSolved();
      }}>{label}</button>)}
    </div>
    {displayedChoice !== null && <p role="status" className={solved ? 'atlas-observation-correct' : 'atlas-observation-retry'}>
      {solved ? `✓ ${task.explanation}` : '再观察一下结构，尝试另一条线索。'}
    </p>}
  </section>;
}

export function hasAtlasObservationTask(image: string) {
  return Boolean(tasks[image]);
}
