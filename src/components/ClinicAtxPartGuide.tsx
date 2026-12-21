import './ClinicAtxPartGuide.css';

type PartGuide = { name: string; identify: string; purpose: string; misconception: string };

const guides: Record<string, PartGuide> = {
  sidePanel: { name: '侧板', identify: '机箱侧面的可拆面板，部分型号使用玻璃。', purpose: '保护内部并引导气流。', misconception: '侧板打开后，原有风道也可能改变。' },
  backPanel: { name: '背侧板', identify: '位于主板托盘背面，遮住理线空间。', purpose: '保护背线和机箱内部。', misconception: '背侧板与主板本身是不同部件。' },
  motherboard: { name: '主板', identify: '面积最大的电路板，带有插槽和供电接口。', purpose: '连接处理器、内存、扩展卡与存储。', misconception: '接口外形相似也不保证平台兼容。' },
  cpu: { name: 'CPU', identify: '位于主板处理器插座内，通常被散热器盖住。', purpose: '执行程序指令和通用计算。', misconception: 'CPU 与散热器是两个独立部件。' },
  memory: { name: '运行内存', identify: '细长的 DIMM 模组，插入主板内存槽。', purpose: '暂存正在使用的程序和数据。', misconception: '内存容量与 SSD 存储容量不同，独显显存也不在这些插槽上。' },
  storage: { name: '存储设备', identify: '此样板以主板上的细长 M.2 模组示意。', purpose: '长期保存系统、程序和文件。', misconception: 'SSD 断电后仍保存数据，运行内存通常不会。' },
  cooler: { name: 'CPU 散热器', identify: '位于 CPU 上方，可见风扇与散热鳍片。', purpose: '把处理器热量传到空气中。', misconception: '风扇转动不代表冷板接触一定良好。' },
  psu: { name: '电源', identify: '机箱内带交流输入和直流输出线束的金属箱体。', purpose: '将交流电转换成部件需要的直流电。', misconception: '额定功率表示供电能力，实际功耗随负载变化。' },
  gpu: { name: '独立显卡', identify: '横插在 PCIe 插槽上，通常带散热器和挡板。', purpose: '执行图形渲染等并行计算，独显通常有独立显存。', misconception: '集显通常共享系统内存，独显显存也不能当作 DIMM 内存条。' },
  powerCabling: { name: '供电线束', identify: '从电源延伸至主板和显卡等位置的线束。', purpose: '通过对应接口向部件供电。', misconception: 'CPU EPS 与显卡供电线不能凭外形互换。' },
  case: { name: '机箱', identify: '承载主板、电源和其他部件的框架。', purpose: '固定部件并提供防护与通风空间。', misconception: '机箱尺寸与内部兼容空间需要分别确认。' },
};

export function ClinicAtxPartGuide({ partId }: { partId: string | null }) {
  const guide = partId ? guides[partId] : undefined;
  return <aside className="clinic-atx-part-guide" aria-label="ATX 结构识别" aria-live="polite">
    {guide ? <><strong>{guide.name}</strong><p>{guide.identify}</p><p>{guide.purpose}</p><p><b>常见误区</b> · {guide.misconception}</p></>
      : <><strong>结构识别</strong><p>点选参考模型中的部件，查看它的外观和用途。</p></>}
  </aside>;
}
