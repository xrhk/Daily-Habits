// 混沌契约：混沌商人出售。正面效果越强，附带的负面效果越难受。契约不占行囊槽位，签下后整局生效。
// 正负两面都写成属性修正，评分器会把负面也算进去，所以卡上显示的强度是“净收益”。
//   tier: 1~3，越高越强也越危险，混沌商人按时间提高高 tier 的出现率
//   good / bad: 修正列表；goodDesc / badDesc: 可选的文字说明（修正无法直观描述时用）

export const PACTS = [
  { id: 'c_power', tier: 1, name: '血契·力量', good: [{ s: 'dmg', pct: 0.45 }, { s: 'rate', pct: 0.15 }], bad: [{ s: 'dmgTaken', mul: 1.25 }] },
  { id: 'c_multi', tier: 1, name: '裂变契约', good: [{ s: 'proj', add: 1 }, { s: 'pierce', add: 1 }, { s: 'split', add: 1 }], bad: [{ s: 'maxHp', mul: 0.75 }] },
  { id: 'c_greed', tier: 1, name: '贪婪契约', good: [{ s: 'cc', add: 0.15 }, { s: 'cm', add: 0.6 }], bad: [{ s: 'regen', add: -1 }, { s: 'pickup', mul: 0.6 }] },
  { id: 'c_frenzy', tier: 2, name: '狂乱契约', good: [{ s: 'rate', pct: 0.65 }, { s: 'cc', add: 0.2 }], bad: [{ s: 'speed', mul: 0.8 }] },
  { id: 'c_ruin', tier: 2, name: '毁灭契约', good: [{ s: 'dmg', mul: 1.7 }], bad: [{ s: 'healMul', mul: 0 }], badDesc: '无法通过回复和吸血恢复生命' },
  { id: 'c_plague', tier: 2, name: '瘟神契约', good: [{ s: 'bleed', add: 22 }, { s: 'poison', add: 22 }, { s: 'procMul', pct: 0.6 }], bad: [{ s: 'drain', add: 0.012 }], badDesc: '每秒流失 1.2% 最大生命（不会致死）' },
  { id: 'c_nova', tier: 3, name: '星爆契约', good: [{ s: 'proj', add: 3 }, { s: 'dmg', pct: 0.35 }, { s: 'arc', add: 1 }], bad: [{ s: 'enemySpd', mul: 1.25 }, { s: 'pickup', mul: 0.4 }], badDesc: '敌人移速 +25%，拾取范围 -60%' },
  { id: 'c_glass', tier: 3, name: '琉璃契约', good: [{ s: 'dmg', mul: 2.1 }], bad: [{ s: 'maxHp', mul: 0.5 }, { s: 'dmgTaken', mul: 1.3 }] },
  // 神话契约：只会以极低概率出现在混沌商人那里（config.rares.chaosMythic），带隐藏压制系数 dom
  { id: 'c_bloodrite', tier: 4, mythic: true, dom: 1.8, name: '血祭契约', good: [{ s: 'dmg', mul: 3 }], bad: [{ s: 'drain', add: 0.02 }], badDesc: '每秒流失 2% 最大生命（不会致死）' },
  { id: 'c_twin', tier: 3, name: '双生契约', good: [{ s: 'dual', add: 1 }, { s: 'rate', pct: 0.15 }], bad: [{ s: 'dark', add: 1 }, { s: 'dmgTaken', mul: 1.2 }], badDesc: '视野被暗潮吞没，受到伤害 +20%' },
];

export const PACT_BY_ID = Object.fromEntries(PACTS.map((p) => [p.id, p]));
