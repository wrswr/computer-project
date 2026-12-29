import { useState } from 'react'

export default function DiskBench() {
  const [ssd, setSsd] = useState(false)
  const [scattered, setScattered] = useState(true)
  const [warm, setWarm] = useState(false)
  const [size, setSize] = useState(24)
  const [targetD, setTargetD] = useState(false)
  const [split, setSplit] = useState(false)
  const segments = scattered ? 16 : 1
  const seek = ssd ? 0 : (segments - 1) * 8
  const ms = warm ? 2 : 16 / (ssd ? 500 : 125) * 1000 + seek
  const seconds = Math.min(8, size) / 2 + Math.max(0, size - 8) / 0.5
  const free = targetD ? 180 : 6
  const toggle = (label: string, state: boolean, change: (v: boolean) => void) =>
    <button aria-pressed={state} onClick={() => change(!state)}>{state ? '◆ ' : '◇ '}{label}</button>

  return <article className="dx-disk">
    <h2>磁盘实验台　/　让 16 MB 地图包更快载入</h2>
    <p>高亮格是地图包。每次只切换一个条件，观察等待时间。全部为教学假设值，不读写本机磁盘。</p>
    {toggle(ssd ? 'SSD 固态盘' : 'HDD 机械盘', ssd, setSsd)}
    {toggle(scattered ? '文件分成 16 段' : '文件连续', scattered, setScattered)}
    {toggle(warm ? '内存缓存命中' : '冷读', warm, setWarm)}
    <div className="dx-blocks" aria-hidden="true">{Array.from({ length: 48 }, (_, i) =>
      <i key={i} className={(scattered ? i % 3 === 0 : i < 16) ? 'lit' : ''} />)}</div>
    <strong aria-live="polite">读取 {ms} ms　·　额外寻道 {warm ? 0 : seek} ms　·　物理读取 {warm ? 0 : 16} MB</strong>
    <p>{warm ? '刚读过的数据仍在系统内存缓存中，本次不用访问磁盘。换一个尚未缓存的文件，优势就可能消失。' :
      ssd ? 'SSD 没有磁头。本模型只计算传输时间，忽略命令与映射开销。随机小读依然可能慢。Windows 通常会按介质自动优化，TRIM 用来告知哪些逻辑块不再需要。' :
      '文件反复增长、删除和重写会留下零散空位。一次分配不下就可能分段。此处按每次跨段多等 8 ms 估算，机械盘还要等待盘片转到位置。'}</p>
    <h3>02　同一块 SSD，为什么拷贝到一半突然降速？</h3>
    <label>连续写入 {size} GB　<input type="range" min="1" max="40" value={size} onChange={e => setSize(Number(e.target.value))} /></label>
    <div className="dx-track" aria-hidden="true"><i style={{ width: Math.min(size, 8) * 2.5 + '%' }} /><i style={{ width: Math.max(0, size - 8) * 2.5 + '%' }} /></div>
    <strong>高速区 {Math.min(8, size)} GB　·　常规写入 {Math.max(0, size - 8)} GB　·　耗时 {seconds} 秒　·　平均 {(size / seconds).toFixed(2)} GB/s</strong>
    <p>假设空闲后有 8 GB 高速写入区，以 2 GB/s 接收，超过后按 0.5 GB/s 写入。忽略并行回收。这里是盘内写缓冲，与上面的系统内存读缓存位置不同。实际容量和速度随型号、空闲空间和负载变化。</p>
    <h3>03　C 盘告急，D 盘却很空。让 30 GB 素材落盘</h3>
    {toggle(split ? '两块独立磁盘' : '同一磁盘分区', split, setSplit)}
    {toggle(targetD ? '目标 D 盘' : '目标 C 盘', targetD, setTargetD)}
    <div className="dx-volumes" style={{ gap: split ? 18 : 2 }}>
      <span>磁盘 0 · C　剩 6 GB</span><span>磁盘 {split ? 1 : 0} · D　剩 180 GB</span>
    </div>
    <strong>{free >= 30 ? '可写入 · 写完 D 盘剩 150 GB，C 盘仍剩 6 GB' : '空间不足 · 目标卷还差 24 GB'}</strong>
    <p>分区给存储空间划定边界。D 卷内部空闲不等于未分配空间。Windows 磁盘管理扩展基本卷通常要求同盘右侧紧邻未分配空间。{split ? '这里 D 在另一块盘上，换目标可分散负载。' : '这里两个卷共用一块盘，分区不会增加物理带宽，整盘失效也可能同时丢失两卷。'} 本题只改保存位置，保留原有数据。</p>
  </article>
}
