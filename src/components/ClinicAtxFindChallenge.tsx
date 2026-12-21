import { useState } from 'react';
import { ClinicAtxPartGuide } from './ClinicAtxPartGuide';
import { ClinicAtxPhotoCompare } from './ClinicAtxPhotoCompare';
import './ClinicAtxFindChallenge.css';

const tasks = [
  { id: 'motherboard', clue: '找出连接处理器、内存和扩展卡的主要电路板。', reason: '主板承载插槽和接口，连接多个部件。' },
  { id: 'memory', clue: '找出暂存正在运行的程序和数据的细长模组。', reason: 'DIMM 模组提供系统运行内存，断电后通常不保留数据。' },
  { id: 'gpu', clue: '找出插在扩展槽上、负责图形渲染的独立部件。', reason: '独立显卡通过 PCIe 连接主板，通常带有自己的散热器和显存。' },
] as const;

const hints: Record<string, string> = {
  motherboard: '沿着内存插槽往下看，寻找大片电路板。',
  memory: '在处理器附近找一排平行插槽上的长条模组。',
  gpu: '找横向插在主板上的扩展卡，视频接口通往机箱背面。',
};

const names: Record<string, string> = {
  case: '机箱', sidePanel: '侧板', backPanel: '背侧板', motherboard: '主板', memory: '运行内存',
  gpu: '独立显卡', cpu: 'CPU', cooler: '散热器', storage: '存储设备', psu: '电源', powerCabling: '供电线束',
};

type FindRound = { step: number; misses: number; feedback: string };

export function useAtxPractice() {
  const [partId, setPartId] = useState<string | null>(null);
  const [round, setRound] = useState<FindRound | null>(null);

  function pick(id: string) {
    setPartId(id);
    setRound((current) => {
      if (!current || current.step >= tasks.length) return current;
      const task = tasks[current.step];
      if (id === task.id) {
        return { ...current, step: current.step + 1, feedback: `找对了！${task.reason}` };
      }
      return {
        ...current, misses: current.misses + 1,
        feedback: `你选中了${names[id] ?? '其他部件'}。${hints[task.id]}`,
      };
    });
  }

  function reset() {
    setPartId(null);
    setRound(null);
  }

  function start() {
    setPartId(null);
    setRound({ step: 0, misses: 0, feedback: '' });
  }

  return { partId, round, pick, reset, start };
}

export function ClinicAtxFindChallenge({ practice }: { practice: ReturnType<typeof useAtxPractice> }) {
  const { partId, round, start, reset, pick } = practice;
  const task = round && tasks[round.step];
  return <div className="clinic-atx-practice">
    {!round && <ClinicAtxPartGuide partId={partId} />}
    <section className="clinic-atx-find" aria-label="ATX 找件练习">
      {!round ? <button type="button" onClick={start}>找件挑战 · 连找三个部件</button> : <>
        <div aria-live="polite" aria-atomic="true">
          <strong>{task ? `目标 ${round.step + 1} / ${tasks.length}` : round.misses ? '三个部件全部找到' : '三次全中！'}</strong>
          {task && <p>{task.clue}</p>}
          <p className="clinic-atx-find-feedback">{round.feedback}</p>
          <small>已找到 {round.step} 件 · 错选 {round.misses} 次</small>
        </div>
        {task && <details>
          <summary>用部件名称作答</summary>
          <div className="clinic-atx-find-actions">
            {['gpu', 'motherboard', 'storage', 'memory', 'psu', 'cooler'].map((id) =>
              <button type="button" key={id} onClick={() => pick(id)}>{names[id]}</button>)}
          </div>
        </details>}
        <div className="clinic-atx-find-actions">
          {!task && <button type="button" onClick={start}>再练一次</button>}
          <button type="button" onClick={reset}>退出练习</button>
        </div>
      </>}
    </section>
    {!round && partId && <ClinicAtxPhotoCompare key={partId} partId={partId} />}
  </div>;
}
