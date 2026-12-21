import { useState } from 'react';
import { notebookDiagnosticCases } from './NotebookDiagnosticCases';
import { NotebookEvidencePractice } from './NotebookEvidencePractice';

type Choice = { text: string; feedback: string; correct?: boolean };
type Exercise = { title: string; symptom: string; stage: number; evidence: string; choices: Choice[] };

// Teaching-only scenarios. Stage indices refer to the integrated assembly view.
const exercises: Exercise[] = [
  {
    title: '断电后再检查', stage: 0,
    symptom: '准备检查机内接头，系统已关机，但充电器仍连接。',
    evidence: '观察外部供电和内置电池的连接状态。关机后部分电路仍可能带电。',
    choices: [
      { text: '直接拔内部接头', feedback: '外部供电仍在。先移除外部电源，避免带电操作。' },
      { text: '断开外部电源，再按机型要求断开内置电池', correct: true, feedback: '供电路径均已隔离，才可继续内部检查。' },
      { text: '只关闭屏幕', feedback: '屏幕关闭无法证明设备已经断电。需要确认关机及供电隔离。' },
    ],
  },
  {
    title: '主板支承观察', stage: 1,
    symptom: '冷板固定区域附近的主板有弯曲迹象。',
    evidence: '比较贯通孔、绝缘背托与支承位置。画面无法确认真实接触压力。',
    choices: [
      { text: '检查支承与背托是否对位', correct: true, feedback: '支承偏位可能让固定力集中在 PCB 上。还需核对实际高度与压力。' },
      { text: '继续拧紧所有螺丝', feedback: '未确认支承时继续加力可能加重弯曲，应先核对支承。' },
    ],
  },
  {
    title: '持续负载异常', stage: 2,
    symptom: '负载升高后温度上升，风扇有转动迹象。',
    evidence: '观察冷板接触、四点固定、热管和鳍片到出风口的路径。转动迹象无法证明散热正常。',
    choices: [
      { text: '检查冷板接触和风道连续性', correct: true, feedback: '接触不良会影响传热，风道受阻会影响排热。两处都需结合读数核实。' },
      { text: '仅凭风扇转动判定散热正常', feedback: '风扇转动无法确认冷板接触或出风通畅。' },
    ],
  },
  {
    title: '离电无法运行', stage: 3,
    symptom: '复装时电池插头接近插座，线束却被固定在导槽外。',
    evidence: '观察插拔轴、导槽、束带和插座。样件名义净空无法证明实际弯折余量。',
    choices: [
      { text: '拉紧线束强行插入', feedback: '拉力可能损伤线端或插座。先释放束带并检查走向。' },
      { text: '释放束带，核对方向与弯折余量后对齐插头', correct: true, feedback: '先消除线束张力，再按接口方向复位，最后恢复走线固定。' },
    ],
  },
  {
    title: '开合时画面异常', stage: 4,
    symptom: '屏幕转动后偶发无画面，线束经过转轴附近。',
    evidence: '观察 eDP 接头、锁条及跨轴线束路径。跨轴段的实际余量尚未确认。',
    choices: [
      { text: '断电后检查接头锁定与跨轴走线', correct: true, feedback: '转动相关症状提示连接和走线值得优先检查，仍需按机型说明确认。' },
      { text: '直接压紧屏幕边框', feedback: '边框压力无法验证接头或线束状态，还可能损伤屏体。' },
    ],
  },
  {
    title: '合盖前避让', stage: 5,
    symptom: '底盖试合时一侧无法自然贴合。',
    evidence: '观察卡扣、固定件、内部线束与壳体边缘。模型未验证扣合深度。',
    choices: [
      { text: '用力压合异常位置', feedback: '强压可能夹线或损坏卡扣。先检查干涉位置。' },
      { text: '抬起底盖检查卡扣和线束避让', correct: true, feedback: '确认无夹线、凸起或错位后再按机型顺序复装。' },
    ],
  },
  { title: '侧口插入异常', stage: 0, symptom: '', evidence: '', choices: [] },
];

const diagnosticByIndex: Record<number, string> = { 2: 'cooling', 3: 'battery', 4: 'display', 6: 'usb' };

export function NotebookFaultPractice({ onObserve }: { onObserve: (stage: number) => void }) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const exercise = exercises[index];
  const diagnostic = notebookDiagnosticCases[diagnosticByIndex[index]];
  const selected = answer === null ? null : exercise.choices[answer];

  function restart() { setIndex(0); setAnswer(null); setFinished(false); }
  function advance() {
    if (index === exercises.length - 1) setFinished(true);
    else { setIndex(index + 1); setAnswer(null); }
  }

  return <section className="notebook-fault-practice" aria-label="故障定位练习">
    <h4>故障定位练习</h4>
    <small>独立教学练习 · 不计入正式评分或存档</small>
    {finished ? <><p role="status">所有观察环节已完成。可重新练习因果判断。</p>
      <div className="notebook-workshop-tabs"><button type="button" onClick={restart}>重新练习</button></div></> : <>
      <strong>{index + 1} / {exercises.length} · {exercise.title}</strong>
      {diagnostic ? <NotebookEvidencePractice key={index} scenario={diagnostic} onObserve={() => onObserve(exercise.stage)} onNext={advance} /> : <>
      <p>{exercise.symptom}</p>
      <div className="notebook-workshop-tabs"><button type="button" onClick={() => onObserve(exercise.stage)}>查看对应装配层</button></div>
      <p className="notebook-fault-evidence">观察线索 · {exercise.evidence}</p>
      <div className="notebook-workshop-tabs" role="group" aria-label="选择检查动作">
        {exercise.choices.map((choice, i) => <button key={choice.text} type="button" aria-pressed={answer === i}
          disabled={!!selected?.correct} onClick={() => setAnswer(i)}>{choice.text}</button>)}
      </div>
      {selected && <p role="status">{selected.correct ? '判断合理 · ' : '再想一想 · '}{selected.feedback}</p>}
      <div className="notebook-workshop-tabs">
        {selected?.correct ? <button type="button" onClick={advance}>{index === exercises.length - 1 ? '完成练习' : '下一题'}</button>
          : selected && <button type="button" onClick={() => setAnswer(null)}>重试本题</button>}
      </div></>}
      <div className="notebook-workshop-tabs">
        <button type="button" onClick={restart}>从头开始</button>
      </div>
    </>}
  </section>;
}
