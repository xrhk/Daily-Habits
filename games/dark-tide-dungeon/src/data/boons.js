// 秘法试炼的恩赐（通过试炼后三选一）和陨星宝箱里的传说武器。
// 两者都是大幅提升：导演对它们的“追赶延迟”最长（见 director.defer 的 'boon' / 'legend'），
// 玩家能爽很久，怪物才慢慢追上来。

export const BOONS = [
  { id: 'b_halo', name: '圣环', badge: '环', color: '#ffe9a8', per: [{ s: 'halo', add: 1 }], desc: '每 8 秒放出一道扩散光环：普通敌人直接消散，精英损失 25% 生命，Boss 损失 20% 生命' },
  { id: 'b_dual', name: '双持', badge: '双', color: '#ffd76a', per: [{ s: 'dual', add: 1 }], desc: '武器变为双持，另一只手同时开火（85% 伤害）' },
  { id: 'b_clone', name: '幻身', badge: '幻', color: '#b58cff', per: [{ s: 'clone', add: 1 }], desc: '召唤一个跟随你的幻身，以 60% 的伤害使用你的武器' },
  { id: 'b_star', name: '星辰之力', badge: '星', color: '#9fe8ff', per: [{ s: 'proj', add: 2 }, { s: 'dmg', pct: 0.3 }], desc: '弹道 +2，伤害 +30%' },
  { id: 'b_titan', name: '不灭', badge: '灭', color: '#ff8a8a', per: [{ s: 'maxHp', pct: 0.8 }, { s: 'regen', add: 3 }, { s: 'dmgTaken', mul: 0.85 }], desc: '最大生命 +80%，每秒回复 +3，受到伤害 -15%' },
];

export const BOON_BY_ID = Object.fromEntries(BOONS.map((b) => [b.id, b]));

// 传说武器：每种武器一个传说形态，带固定名字、颜色和专属特性
export const LEGENDS = {
  pistol: { name: '黄昏信使', color: '#ffb347', per: [{ s: 'proj', add: 2 }, { s: 'homing', add: 1 }, { s: 'dmg', mul: 1.35 }], desc: '弹道 +2，子弹追踪，伤害 ×1.35' },
  rifle: { name: '暴风咏叹', color: '#7fffd4', per: [{ s: 'rate', mul: 1.5 }, { s: 'arc', add: 2 }, { s: 'poison', add: 10 }], desc: '射速 ×1.5，电弧 +2，剧毒积累 +10' },
  shotgun: { name: '千刃花', color: '#ff9a5a', per: [{ s: 'proj', add: 3 }, { s: 'split', add: 2 }, { s: 'range', pct: 0.3 }], desc: '弹道 +3（每道 2 颗），迸发碎片 +2，射程 +30%' },
  sniper: { name: '天穹之眼', color: '#e8e0ff', per: [{ s: 'pierce', add: 4 }, { s: 'cm', add: 1 }, { s: 'dmg', mul: 1.4 }], desc: '穿透 +4，暴击伤害 +100%，伤害 ×1.4' },
  staff: { name: '焚天杖', color: '#ff6030', per: [{ s: 'area', pct: 0.6 }, { s: 'proj', add: 2 }, { s: 'rot', add: 14 }], desc: '爆炸范围 +60%，弹道 +2，腐蚀积累 +14' },
  flamer: { name: '炎龙吐息', color: '#ffb030', per: [{ s: 'range', pct: 0.5 }, { s: 'cone', pct: 0.4 }, { s: 'dmg', mul: 1.4 }], desc: '射程 +50%，扇面 +40%，伤害 ×1.4' },
  hammer: { name: '雷霆之怒', color: '#9fe8ff', per: [{ s: 'chain', add: 4 }, { s: 'proj', add: 1 }, { s: 'madness', add: 10 }], desc: '连锁 +4，同时劈出 2 道闪电，癫狂积累 +10' },
  tesla: { name: '天网', color: '#5fd8ff', per: [{ s: 'arc', add: 3 }, { s: 'proj', add: 2 }, { s: 'frost', add: 10 }], desc: '电弧 +3，弹道 +2，冻伤积累 +10' },
  laser: { name: '极光', color: '#ff7ae8', per: [{ s: 'proj', add: 2 }, { s: 'area', pct: 0.5 }, { s: 'dmg', mul: 1.3 }], desc: '光束 +2，宽度 +50%，伤害 ×1.3' },
  axes: { name: '风暴之轮', color: '#e0ecff', per: [{ s: 'proj', add: 2 }, { s: 'rate', mul: 1.4 }, { s: 'orbitR', pct: 0.3 }, { s: 'bleed', add: 10 }], desc: '战斧 +2，转速 ×1.4，斧长 +30%，裂伤积累 +10' },
  hounds: { name: '狼王号角', color: '#ffcf8a', per: [{ s: 'proj', add: 3 }, { s: 'dmg', mul: 1.3 }, { s: 'ls', add: 0.03 }], desc: '猎犬 +3，伤害 ×1.3，吸血 +3%' },
  gauntlet: { name: '破军', color: '#ff7a4a', per: [{ s: 'afterimage', add: 2 }, { s: 'wave', add: 2 }, { s: 'ls', add: 0.04 }], desc: '残影 +2，罡气 +2，吸血 +4%' },
};

// 生成传说武器对象：保留原武器 id（存档、图标都按 id 查），叠加传说特性
export function legendOf(weapon) {
  const L = LEGENDS[weapon.id];
  if (!L) return weapon;
  if (weapon.legend) return weapon;
  return { ...weapon, legend: L, name: L.name, color: L.color, baseName: weapon.name };
}
