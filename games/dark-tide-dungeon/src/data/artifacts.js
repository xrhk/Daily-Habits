// 赤红神兵：固定设计的神话武器（红色），不是程序生成的。每把都围绕一个“状态反应”搭好了初始词条，
// 拿到时直接换上这把武器和它的初始词条，之后词条照常往上加。
// 和神话奇物一样带 dom（隐藏压制系数）：只要还拿着它，怪物强度就 ÷ dom。换掉武器，压制就没了。
//
// 设计原则（用 tools/combos.mjs 验证过）：两种状态积累都很高，并且能触发对应的状态反应，
// 这样实测秒伤远高于同等级数的普通构筑。
//   base     基础武器（决定攻击方式和外观）
//   per      神兵自带的额外属性
//   affixes  初始词条（可以继续升级）
//   combo    主打的状态反应（显示在卡面上）

export const RED_WEAPONS = [
  {
    id: 'r_twin',
    base: 'pistol',
    name: '霜血双子',
    combo: '霜裂',
    dom: 2.2,
    per: [{ s: 'dual', add: 1 }, { s: 'bleed', add: 22 }, { s: 'frost', add: 22 }, { s: 'procMul', pct: 0.4 }],
    affixes: { homing: 2, multi: 2, a_bleed: 3, a_frost: 3, crit: 2 },
    desc: '左右手各一把。裂伤与冻伤积累极高：冻伤的敌人裂伤爆发时，周围一片都被冻伤',
  },
  {
    id: 'r_venom',
    base: 'rifle',
    name: '万毒之源',
    combo: '毒爆',
    dom: 2.2,
    per: [{ s: 'poison', add: 18 }, { s: 'bleed', add: 14 }, { s: 'procMul', pct: 0.5 }],
    affixes: { rapid: 3, arc: 2, a_poison: 3, a_bleed: 3, split: 1 },
    desc: '中毒叠层 + 裂伤：中毒的敌人裂伤爆发时毒层翻倍，并传给周围的敌人',
  },
  {
    id: 'r_thunder',
    base: 'hammer',
    name: '狂雷之锤',
    combo: '冰狂',
    dom: 2,
    per: [{ s: 'chain', add: 3 }, { s: 'madness', add: 14 }, { s: 'frost', add: 14 }],
    affixes: { chain: 2, a_mad: 3, a_frost: 3, area: 2 },
    desc: '闪电连锁更远。癫狂的敌人冻伤爆发时，冻结周围所有敌人',
  },
  {
    id: 'r_pyre',
    base: 'flamer',
    name: '焚城之焰',
    combo: '疫潮',
    dom: 2,
    per: [{ s: 'rot', add: 22 }, { s: 'poison', add: 18 }, { s: 'range', pct: 0.35 }, { s: 'dmg', mul: 1.7 }, { s: 'procMul', pct: 0.6 }],
    affixes: { area: 3, burn: 2, a_rot: 3, a_poison: 3 },
    desc: '火焰更长。腐蚀的敌人中毒爆发时，腐蚀会烧到周围所有敌人',
  },
  {
    id: 'r_packlord',
    base: 'hounds',
    name: '群狼之主',
    combo: '毒爆',
    dom: 2.3,
    per: [{ s: 'proj', mul: 2 }, { s: 'dmg', mul: 1.6 }, { s: 'poison', add: 16 }, { s: 'bleed', add: 14 }],
    affixes: { multi: 4, leech: 3, a_bleed: 3, a_poison: 2 },
    desc: '猎犬数量翻倍，咬出裂伤和剧毒',
  },
  {
    id: 'r_moonfist',
    base: 'gauntlet',
    name: '血月罡拳',
    combo: '血雨',
    dom: 2.2,
    per: [{ s: 'wave', add: 1 }, { s: 'bleed', add: 18 }, { s: 'madness', add: 12 }, { s: 'procMul', pct: 0.5 }],
    affixes: { m_wave: 2, m_after: 3, m_blood: 3, a_bleed: 2, a_mad: 2 },
    desc: '罡气更远。癫狂的敌人裂伤爆发时，向周围喷洒裂伤积累',
  },
  {
    id: 'r_skyfall',
    base: 'axes',
    name: '天陨巨斧',
    combo: '霜裂',
    dom: 2,
    per: [{ s: 'proj', add: 2 }, { s: 'area', pct: 0.35 }, { s: 'frost', add: 20 }, { s: 'bleed', add: 14 }, { s: 'dmg', mul: 1.5 }],
    affixes: { multi: 2, area: 2, a_bleed: 3, a_frost: 3 },
    desc: '更多、更长的巨斧，裂伤加冻伤',
  },
  {
    id: 'r_starfall',
    base: 'tesla',
    name: '星坠电网',
    combo: '霜裂',
    dom: 2.1,
    per: [{ s: 'arc', add: 2 }, { s: 'proj', add: 2 }, { s: 'bleed', add: 14 }],
    affixes: { arc: 2, multi: 2, a_frost: 3, a_bleed: 3 },
    desc: '电网密布，裂伤冻伤同时积累',
  },
];

export const RED_BY_ID = Object.fromEntries(RED_WEAPONS.map((r) => [r.id, r]));
export const RED_COLOR = '#ff3a46';

// 生成神兵武器对象：保留基础武器的 id（攻击方式、外观、存档都按 id 查），挂上神兵信息
export function redOf(def, WEAPON_BY_ID) {
  const w = WEAPON_BY_ID[def.base];
  return { ...w, red: def, legend: null, name: def.name, color: RED_COLOR, baseName: w.name };
}
