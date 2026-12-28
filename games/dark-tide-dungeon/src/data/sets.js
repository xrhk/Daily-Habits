// 遗物共鸣（套装）：遗物带一个 tag，同 tag 的遗物凑够件数就激活对应档位的加成。
// “星”是后期套装：它的遗物 6 分钟后才会出现（relics.js 里的 late 字段），加成更狂野。
// 新增套装：在这里加一项，再给遗物写上同名 tag 即可。

export const SETS = [
  {
    tag: '血',
    name: '猩红共鸣',
    color: '#ff4a6a',
    tiers: [
      { n: 2, per: [{ s: 'ls', add: 0.02 }] },
      { n: 4, per: [{ s: 'bleed', add: 12 }, { s: 'procMul', pct: 0.4 }] },
    ],
  },
  {
    tag: '霜',
    name: '凛冬共鸣',
    color: '#7fd4ff',
    tiers: [
      { n: 2, per: [{ s: 'frost', add: 10 }] },
      { n: 4, per: [{ s: 'dmgTaken', mul: 0.85 }, { s: 'cdr', add: 0.15 }] },
    ],
  },
  {
    tag: '雷',
    name: '风暴共鸣',
    color: '#8fd3ff',
    tiers: [
      { n: 2, per: [{ s: 'arc', add: 1 }] },
      { n: 4, per: [{ s: 'smite', add: 1 }, { s: 'rate', pct: 0.1 }] },
    ],
  },
  {
    tag: '火',
    name: '余烬共鸣',
    color: '#ff8a3d',
    tiers: [
      { n: 2, per: [{ s: 'burn', add: 0.3 }] },
      { n: 4, per: [{ s: 'explode', add: 0.2 }, { s: 'area', pct: 0.2 }] },
    ],
  },
  {
    tag: '影',
    name: '暗影共鸣',
    color: '#b58cff',
    tiers: [
      { n: 2, per: [{ s: 'speed', pct: 0.1 }] },
      { n: 4, per: [{ s: 'shadow', add: 1 }, { s: 'cc', add: 0.1 }] },
    ],
  },
  {
    tag: '钢',
    name: '坚钢共鸣',
    color: '#c8d0dc',
    tiers: [
      { n: 2, per: [{ s: 'maxHp', add: 40 }] },
      { n: 4, per: [{ s: 'barrier', add: 1 }, { s: 'regen', add: 1.5 }] },
    ],
  },
  {
    tag: '星',
    name: '星辰共鸣',
    color: '#ffe08a',
    tiers: [
      { n: 2, per: [{ s: 'dmg', mul: 1.25 }] },
      { n: 3, per: [{ s: 'proj', add: 2 }, { s: 'chainBoom', add: 1 }] },
    ],
  },
];

export const SET_BY_TAG = Object.fromEntries(SETS.map((s) => [s.tag, s]));
