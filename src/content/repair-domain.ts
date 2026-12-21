import type { GameCase, RepairDomain } from '../game/types';

export const repairDomainOptions: Array<{ id: 'all' | RepairDomain; label: string; shortLabel: string; description: string }> = [
  { id: 'all', label: '全部维修', shortLabel: '全部', description: '浏览所有维修方向' },
  { id: 'hardware', label: '硬件维修', shortLabel: '硬件', description: '拆装、清洁、更换与链路检查' },
  { id: 'software', label: '软件维修', shortLabel: '软件', description: '系统、驱动、服务与存储维护' },
  { id: 'firmware', label: '固件维修', shortLabel: '固件', description: 'BIOS/UEFI 与启动配置' },
  { id: 'configuration', label: '配置调校', shortLabel: '配置', description: '图形、电源、风扇与运行参数' },
];

export function getRepairDomain(gameCase: { repair: Pick<GameCase['repair'], 'workflow' | 'domain'> }): RepairDomain {
  if (gameCase.repair.domain) return gameCase.repair.domain;
  return gameCase.repair.workflow === 'system-console' ? 'configuration' : 'hardware';
}

export function repairDomainLabel(domain: RepairDomain): string {
  return repairDomainOptions.find((option) => option.id === domain)?.label ?? '维修';
}
