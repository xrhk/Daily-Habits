// 局外成长（金币永久升级）。
// 注意：局外加成不计入“导演”跟随的玩家战力，所以它是真实的优势；对应地，高难度给更多金币。
//   cost(lvl): 从 lvl 升到 lvl+1 的价格
//   per: 每级修正；special: 'reroll' 每局重掷次数，'bag' 初始背包槽位

const lin = (a, b) => (l) => Math.round(a + b * l);

export const META = [
  { id: 'vigor', name: '体魄', badge: '体', max: 10, cost: lin(40, 30), per: [{ s: 'maxHp', pct: 0.05 }], desc: '最大生命 +5%' },
  { id: 'might', name: '力量', badge: '力', max: 10, cost: lin(50, 35), per: [{ s: 'dmg', pct: 0.04 }], desc: '伤害 +4%' },
  { id: 'guard', name: '坚韧', badge: '韧', max: 5, cost: lin(80, 60), per: [{ s: 'dmgTaken', mul: 0.97 }], desc: '受到伤害 -3%' },
  { id: 'regen', name: '恢复', badge: '恢', max: 5, cost: lin(60, 45), per: [{ s: 'regen', add: 0.15 }], desc: '每秒回复 +0.15' },
  { id: 'swift', name: '敏捷', badge: '敏', max: 5, cost: lin(60, 40), per: [{ s: 'speed', pct: 0.03 }], desc: '移速 +3%' },
  { id: 'reach', name: '吸附', badge: '吸', max: 5, cost: lin(40, 25), per: [{ s: 'pickup', pct: 0.1 }], desc: '拾取范围 +10%' },
  { id: 'growth', name: '成长', badge: '长', max: 5, cost: lin(70, 50), per: [{ s: 'xp', pct: 0.05 }], desc: '经验 +5%' },
  { id: 'greed', name: '贪婪', badge: '贪', max: 5, cost: lin(60, 45), per: [{ s: 'gold', pct: 0.1 }], desc: '金币 +10%' },
  { id: 'reroll', name: '重掷', badge: '掷', max: 3, cost: lin(150, 150), special: 'reroll', desc: '每局重掷次数 +1' },
  { id: 'bag', name: '行囊', badge: '囊', max: 2, cost: lin(250, 250), special: 'bag', desc: '初始背包槽位 +1' },
];

export const META_BY_ID = Object.fromEntries(META.map((m) => [m.id, m]));
