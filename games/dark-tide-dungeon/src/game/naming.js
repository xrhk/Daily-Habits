// 武器命名：武器类别只是大类，具体叫什么、什么颜色由身上的词条决定。
// 取等级最高的两个词条：第一个给前缀（形容词），第二个给中缀，颜色混合主词条的颜色。
// 例：手枪 + 追踪2 + 冻伤1 → “霜咬·追魂手枪”，主色偏冰蓝。传说武器用固定名字。
import { AFFIX_BY_ID } from '../data/affixes.js';

// 前缀（形容词）
const PREFIX = {
  sharp: '锐利', rapid: '疾风', multi: '群星', pierce: '贯日', homing: '追魂', crit: '致命', critdmg: '残虐',
  area: '浩荡', reach: '远征', bounce: '回响', leech: '嗜血', blast: '崩裂', burn: '焚燃', chain: '连霆',
  execute: '断罪', a_bleed: '裂魂', a_frost: '霜咬', a_poison: '蛇吻', a_rot: '腐朽', a_mad: '狂想',
  split: '碎星', arc: '雷鸣', m_after: '幻影', m_wave: '罡风', m_heavy: '崩山', m_blood: '血战',
  w_bloom: '亡花', w_lava: '熔心', w_chain: '连环', w_smite: '天罚',
};
const MID = {
  sharp: '锋', rapid: '迅', multi: '散', pierce: '穿', homing: '追', crit: '绝', critdmg: '戮',
  area: '澜', reach: '远', bounce: '弹', leech: '噬', blast: '爆', burn: '炎', chain: '链',
  execute: '斩', a_bleed: '血', a_frost: '霜', a_poison: '毒', a_rot: '蚀', a_mad: '狂',
  split: '碎', arc: '电', m_after: '影', m_wave: '罡', m_heavy: '崩', m_blood: '血',
  w_bloom: '冥', w_lava: '熔', w_chain: '环', w_smite: '霆',
};

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// 返回 { name, color, tier }。tier 0~3：词条总等级越高，名字前缀越华丽（UI 用来决定描边）
export function weaponTitle(weapon, affixes) {
  if (weapon.red) return { name: weapon.name, color: weapon.color, tier: 4 };
  if (weapon.legend) return { name: weapon.name, color: weapon.color, tier: 3 };
  const list = Object.entries(affixes || {})
    .filter(([id]) => AFFIX_BY_ID[id])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const total = list.reduce((s, [, v]) => s + v, 0);
  const noun = weapon.noun || weapon.name;
  if (!list.length) return { name: weapon.name, color: weapon.color, tier: 0 };
  const [a] = list[0];
  const pre = PREFIX[a] || '';
  let name = pre + noun;
  if (list.length >= 2 && total >= 4) name = `${pre}·${MID[list[1][0]] || ''}${noun}`;
  const color = mix(weapon.color, AFFIX_BY_ID[a].color, Math.min(0.65, 0.25 + total * 0.05));
  return { name, color, tier: total >= 12 ? 3 : total >= 7 ? 2 : total >= 3 ? 1 : 0 };
}
