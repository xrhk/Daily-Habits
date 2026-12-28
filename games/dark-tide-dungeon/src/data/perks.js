// 角色强化：不占行囊槽位的通用属性卡，可以叠多级，和武器词条、遗物一起出现在升级卡池里。
// 移速单独成卡：怪物会随时间变快（director 的 speedMul），移速在评分里按“玩家速度 / 怪物速度”计入生存。
//   per: 每级修正（格式同词条）；utility: 不影响战力评分

export const PERKS = [
  { id: 'p_speed', name: '疾行', badge: '疾', color: '#8fffd0', per: [{ s: 'speed', pct: 0.07 }] },
  { id: 'p_hp', name: '体魄', badge: '体', color: '#ff8a8a', per: [{ s: 'maxHp', add: 20 }] },
  { id: 'p_regen', name: '复苏', badge: '苏', color: '#8be04e', per: [{ s: 'regen', add: 0.5 }] },
  { id: 'p_crit', name: '专注', badge: '专', color: '#ffcf4a', per: [{ s: 'cc', add: 0.04 }] },
  { id: 'p_cdmg', name: '狠辣', badge: '狠', color: '#ff9b4a', per: [{ s: 'cm', add: 0.2 }] },
  { id: 'p_dmg', name: '蛮力', badge: '蛮', color: '#ff7a6a', per: [{ s: 'dmg', pct: 0.08 }] },
  { id: 'p_rate', name: '敏捷', badge: '敏', color: '#ffe48a', per: [{ s: 'rate', pct: 0.06 }] },
  { id: 'p_ls', name: '汲取本能', badge: '本', color: '#ff6b8a', per: [{ s: 'ls', add: 0.008 }, { s: 'lsCapMul', pct: 0.15 }] },
  { id: 'p_pick', name: '磁力', badge: '磁', color: '#9fd3ff', utility: true, per: [{ s: 'pickup', pct: 0.25 }] },
];

export const PERK_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));
