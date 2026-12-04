import caseCatalog from './cases-data.json';
import type { ComponentId, GameCase } from '../game/types';

export const gameCases = caseCatalog.cases as GameCase[];

export const componentNames: Record<ComponentId, string> = {
  cooling: '散热系统',
  cpu: 'CPU 处理器',
  gpu: 'GPU 显卡',
  memory: '内存',
  storage: '存储设备',
  psu: '电源',
  motherboard: '主板',
  case: '机箱',
};
