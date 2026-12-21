import { useState } from 'react';
import './HardwareDispatch.css';

const landmarks: Record<string, [number,number,string,string][]> = {
  nvme: [
    [12,80,'固定缺口','这端由螺丝或卡扣固定，安装前要确认主板有对应长度的固定点。'],
    [37,56,'NAND 闪存','数据保存在闪存里。板上封装的数目不能直接换算为硬盘容量。'],
    [67,33,'NVMe 主控','主控把主机的读写请求分配给闪存。持续写入时，主控温度也会影响速度。'],
    [84,22,'金手指','这块样板走 PCIe 通道。选盘时还要确认主板支持对应的协议。'],
  ],
  'nvme-controller': [
    [40,41,'主控封装','这里标出的 PCIe 4.0 ×4 是样板的接口配置，实际速度还取决于主板和读写负载。'],
    [90,61,'接口触点','金色触点连接主板插槽，旁边的定位缺口帮助辨别插入方向。'],
  ],
  ddr5: [
    [31,36,'DRAM 颗粒','运行中的程序数据存放在这里。关机断电后，不能靠它保留文件。'],
    [51,42,'PMIC 电源管理','这颗芯片为内存条上的器件管理供电。'],
    [46,53,'SPD 集线器','开机时主板通过它读取内存条的配置资料，选择合适的工作参数。'],
    [52,66,'定位缺口','观察缺口相对中央芯片的位置，再回到代际对照图比较 DDR4。'],
  ],
  cpu: [
    [26,42,'金属顶盖','顶盖把热量传给散热器。外形相似的处理器，核显配置也可能不同，要查具体型号。'],
    [72,57,'背面触点','触点与插座连接。安装要看平台、定位标记与主板支持列表。'],
  ],
  memory: [
    [49,42,'DDR4 缺口','观察上条金手指中的断口，再和下条对照。选内存时还要查主板规格。'],
    [45,75,'DDR5 缺口','两代桌面条长度相近，缺口位置和电气标准不同。'],
    [69,71,'DRAM 颗粒','这些芯片保存正在使用的数据，核显也会使用系统内存。'],
  ],
  storage: [
    [22,32,'机械硬盘','左侧为剖面示意。机械臂需要移动到目标磁道，读大量小文件时寻道开销很明显。'],
    [71,35,'SATA 固态盘','外壳里使用闪存，访问数据无需移动磁头。此处为 2.5 英寸外形示意。'],
    [74,76,'M.2 固态盘','这块教学板使用 NVMe 协议。选购时要核对插槽协议与支持的长度。'],
  ],
  gpu: [
    [44,48,'GPU 核心','这里执行图形计算。核心性能和显存容量决定的是不同能力。'],
    [56,69,'独立显存','核心周围的 GDDR 芯片保存纹理等数据，颗粒数量本身不能确定总容量。'],
    [33,78,'PCIe 金手指','这里连接主板。独立显存不足时，跨总线搬运数据可能拖慢渲染。'],
    [86,17,'辅助供电','部分显卡还需连接电源的辅助供电线，选卡时应核对供电要求。'],
  ],
};
type Choice = [part: string, reading: string, lesson: string, pass: boolean];
type Job = { photo: string; title: string; category: string; brief: string; options: Choice[]; refs: [string, string][] };
const intel = 'https://www.intel.com/content/www/us/en/products/sku/';
const amd = 'https://www.amd.com/en/products/';
const radeon = amd + 'graphics/desktops/radeon/7000-series/amd-radeon-rx-';
const k = 'https://www.kingston.com/datasheets/';
const intelRefs: Job['refs'] = [
  ['i5-12400', intel+'134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html'],
  ['i5-12400F', intel+'134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html'],
];
const amdRefs: Job['refs'] = [
  ['8600G', amd+'processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html'],
  ['7500F', amd+'processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html'],
];
const ramRefs: Job['refs'] = [['DDR4 套装', k+'KF432C16BBK2_16.pdf'], ['DDR5 单条',k+'KVR56U46BS8-16.pdf']];
const jobs: Job[] = [
  {photo:'cpu', category:'CPU · 视频输出', title:'救回黑屏的直播间',brief:'独显已送修。保留支持这两款 i5 的 LGA1700 主板，用主板 HDMI 输出导播画面。仓库只借你一颗处理器。',refs:intelRefs,options:[
    ['Intel Core i5-12400F','无图形输出','12400F 缺少可用核显。主板有 HDMI 插孔，也需要处理器提供图形信号。',false],
    ['AMD Ryzen 5 8600G','插座不匹配','它有 Radeon 760M 核显，但需要 AM5 平台。先核对插座。',false],
    ['Intel Core i5-12400','HDMI 信号已恢复','同代、同插座，12400 带 UHD 730 核显。换上它，主板视频口才有信号源。',true],
  ]},
  {photo:'memory',category:'内存 · 代际', title:'旧主板的最后一次升级',brief:'保留只支持 DDR4 的四槽主板。游戏加后台共需 14 GB，目标是容量足够，并让两个内存通道都工作。',refs:ramRefs,options:[
    ['Kingston DDR5-5600 · 1×16 GB','缺口与电气规格不匹配','容量够，代际不兼容。先看主板标注，再看内存速率。',false],
    ['Kingston FURY DDR4-3200 · 2×8 GB','16 GB · 两个通道','按主板手册跨通道安装，容量余量 2 GB。双通道提高可用带宽，帧率增幅取决于负载。',true],
    ['保留 DDR4 · 1×8 GB','容量缺口 6 GB','空间不足时系统可能频繁换页，首先解决容量问题。',false],
  ]},
  {photo:'storage',category:'磁盘 · 接口',title:'赛前地图加载超时',brief:'旧机只有一个空闲 SATA 口和 2.5 英寸盘位，没有 M.2 插槽或转接卡。主板保留，换掉机械盘，缩短零碎文件的读取等待。',refs:[
    ['Samsung 870 EVO','https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_SSD_870_EVO_Data_Sheet_Rev1.1_230509_10129500071091.pdf'],
    ['Kingston KC3000','https://www.kingston.com/en/ssd/kc3000-nvme-m2-solid-state-drive'],
  ],options:[
    ['Samsung 870 EVO · SATA SSD','SATA 已连接 · 无机械寻道','接口匹配，闪存无需移动磁头。地图载入可能变快，游戏渲染帧率要另看 CPU 和 GPU。',true],
    ['Kingston KC3000 · M.2 NVMe','缺少 PCIe / M.2 接入路径','标称速度再高也要先能接入。M.2 是外形规格，NVMe 是协议。',false],
    ['换更大容量的 2.5 英寸机械盘','容量增加 · 仍需寻道','读取零碎文件仍有磁头定位与旋转等待。容量和访问延迟是两个指标。',false],
  ]},
  {photo:'gpu',category:'独显 · 显存',title:'高精度贴图装不下',brief:'场景要常驻 11 GB 纹理，必须保留原画质。机箱与供电均满足候选显卡要求。只看独立显存容量，谁能装下？',refs:[
    ['RX 7600',radeon+'7600.html'],['RX 7600 XT',radeon+'7600-xt.html'],['RTX 4060','https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification'],
  ],options:[
    ['AMD Radeon RX 7600 · 8 GB','显存还差 3 GB','场景可能反复调入资源，造成卡顿。降低贴图质量也是一种取舍，但本单要求保留画质。',false],
    ['MSI RTX 4060 8G + 32 GB 系统内存','本地显存仍差 3 GB','扩充主板内存不会把显卡上的 8 GB 变成 40 GB。跨总线搬运也有代价。',false],
    ['AMD Radeon RX 7600 XT · 16 GB','纹理装入 · 余量 5 GB','在本题只算纹理的条件下容量足够。显存颗粒围绕核心，容量充足也不能保证核心算力够用。',true],
  ]},
  {photo:'cpu',category:'核显 · 平台迁移',title:'没有独显的第二台主机',brief:'这次换成支持下列锐龙型号的 AM5 主板，固件已更新，有视频输出接口。旧独显留在直播间，给新主机点亮画面。',refs:amdRefs,options:[
    ['AMD Ryzen 5 8600G','Radeon 760M 已接管画面','核显位于处理器内，使用系统内存。核显能力因型号而异，不能只看 CPU 系列名。',true],
    ['Intel Core i5-12400','平台不兼容','它能救上一台 Intel 主机，却不能装进这个 AM5 插座。',false],
    ['AMD Ryzen 5 7500F','需要独立显卡','插座匹配，但这颗处理器不能提供核显输出。',false],
  ]},
  {photo:'memory',category:'核显 · 共享内存',title:'给核显留出空间',brief:'训练机使用 DDR5，程序占 14 GB，核显在本场景预留 4 GB。两个通道各有一个空槽可用。要避免容量不足，同时启用两个通道。',refs:ramRefs,options:[
    ['DDR5 · 1×16 GB','容量缺口 2 GB','本局两项合计 18 GB。核显预留会占用系统内存，具体分配取决于平台。',false],
    ['DDR5 · 2×16 GB','双通道 · 余量 14 GB','两条分装不同通道，改善共享带宽。实际共享量会变化，本局预留量仅用于演示。',true],
    ['DDR4 · 2×16 GB','代际不兼容','总量正确，但 DDR4 无法装到这里的 DDR5 主板。',false],
  ]},
];

const views: Record<string, [string,string][]> = {
  storage: [['storage','三种磁盘'],['nvme','NVMe 整板'],['nvme-controller','主控微距']],
  memory: [['memory','代际对照'],['ddr5','DDR5 裸板']],
};

export function HardwareDispatch() {
  const [index, setIndex] = useState(-1);
  const [pick, setPick] = useState<number | null>(null);
  const [missed, setMissed] = useState<number[]>([]);
  const [round, setRound] = useState(0);
  const [point, setPoint] = useState<number | null>(null);
  const [zoom, setZoom] = useState(false);
  const [view, setView] = useState(0);
  const job = jobs[index];
  const choice = job && pick !== null ? job.options[pick] : undefined;
  const angles = job && views[job.photo];
  const photo = angles?.[view]?.[0] ?? job?.photo;
  const score = jobs.length - missed.length;
  const completed = Math.min(index + Number(!!choice?.[3]), jobs.length);
  const firstTry = completed - missed.filter(id => id < completed).length;
  function changeView(n: number) { setView(n); setPoint(null); setZoom(false); }
  function go(n: number) { setIndex(n); setPick(null); changeView(0); }
  function start() { setRound(r => r + 1); setMissed([]); go(0); }
  if (index < 0) return <div className="hd-entries">
    <button className="hd-launch" onClick={start} type="button">接下抢修委托　/　{jobs.length} 关 ›</button>
    <a href="/hardware-studio/gallery.html" target="_blank" rel="noreferrer">硬件写真集 ↗</a>
  </div>;
  const mark = job && point !== null ? landmarks[photo][point] : undefined;
  return <section className="hd-stage" aria-label="硬件抢修委托">
    <div className="hd-header"><b>抢修委托　{Math.min(index+1,jobs.length)} / {jobs.length}</b>
      <span>一次修好　{firstTry}</span>
      <button type="button" onClick={()=>go(-1)}>结束本轮</button></div>
    {job ? <div className="hd-scene">
      <div className="hd-visual">
      {angles && <div className="hd-angles" role="group" aria-label="切换观察角度">
        {angles.map(([key,name],i)=><button key={key} type="button" aria-pressed={view===i} onClick={()=>changeView(i)}>{name}</button>)}
      </div>}
      <div className="hd-frame">
      <button className={'hd-photo'+(zoom?' is-zoom':'')} aria-pressed={zoom} type="button" onClick={()=>setZoom(!zoom)}>
        <img key={photo} style={{ transformOrigin: mark ? mark[0]+'% '+mark[1]+'%' : 'center' }} alt={(angles?.[view]?.[1] ?? job.category)+' 教学模型'} src={'/hardware-studio/'+photo+'.png'} />
        <span>Blender 教学示意 · {zoom?'还原':'放大细节'}</span>
      </button>
      {!zoom && landmarks[photo].map(([x,y,name],i)=>
        <button className="hd-spot" style={{left:x+'%',top:y+'%'}} type="button" key={name}
          onClick={()=>setPoint(i)} aria-pressed={i===point} aria-label={'观察'+name}>{i+1}</button>)}
      </div>
      <p className="hd-callout" aria-live="polite">{mark ? <><strong>{mark[2]}</strong>　{mark[3]}</> : '点编号观察零件，点画面放大。再选择你的维修方案。'}</p>
      </div>
      <div className="hd-order">
        <small>{job.category}</small><h3>{job.title}</h3><p>{job.brief}</p>
        {job.options.map((_,i)=>{
          const id=(i+round+index)%job.options.length;
          return <button key={id} type="button" disabled={!!choice?.[3]} className={pick===id?(choice?.[3]?'ok':'miss'):''}
            onClick={()=>{setPick(id);if(!job.options[id][3]&&!missed.includes(index)) setMissed([...missed,index]);}}>
            <span>{i+1}</span>{job.options[id][0]}</button>;
        })}
        <div aria-live="polite">{choice && <div className="hd-result"><b>{choice[1]}</b><p>{choice[2]}</p>
          {choice[3]?<button type="button" onClick={()=>go(index+1)}>{index===jobs.length-1?'查看战绩':'下一张委托'} →</button>:<small>保留本单，再换一件试试</small>}
          <div>{job.refs.map(([name,url])=><a href={url} key={url} target="_blank" rel="noreferrer">{name} ↗</a>)}</div>
        </div>}</div>
      </div>
    </div>:<div className="hd-order" aria-live="polite"><h3>{score===jobs.length?'全程一次修好！':'全部修复'}　{score} / {jobs.length} 单首选正确</h3>
      <p>{missed.length?'下次重点看 '+missed.map(id=>jobs[id].category).join('、'):'你已经能区分接口、容量和图形输出。'}</p>
      <button type="button" onClick={start}>重排选件 · 再挑战</button></div>}
    <small>本轮练习不写入存档或排位。图片展示结构，厂商链接供核对型号，任务负载为教学设定。</small>
  </section>;
}

