// 武器词条（通用）。词条挂在当前武器上，换武器后词条随旧武器消失。
// 每项：
//   id, name, badge(卡片上的单字), color(词条高亮色)。等级不设上限
//   per: 每级提供的修正 [{ s: 属性, add|pct|mul: 数值 }]，等级 L 时乘以 L（mul 取 L 次方）
//   note: 额外说明（可选，只在第一次获得时显示）
//   only: 只出现在这些武器上；late: 第几秒之后才会出现（后期狂野词条）
//   suffix: 武器命名用的修饰字（见 game/naming.js）
// 收益不在这里写死，由 game/rating.js 按当前构筑实时计算；
// 收益为 0 的词条不会出现在卡池里（比如激光没有“穿透”可言）。

export const AFFIXES = [
  { id: 'sharp', name: '锋利', badge: '锋', color: '#ff8a7a', per: [{ s: 'dmg', pct: 0.15 }] },
  { id: 'rapid', name: '急速', badge: '速', color: '#ffd36b', per: [{ s: 'rate', pct: 0.13 }] },
  { id: 'multi', name: '多重', badge: '多', color: '#ffe48a', per: [{ s: 'proj', add: 1 }] },
  { id: 'pierce', name: '贯穿', badge: '贯', color: '#d8e6ff', per: [{ s: 'pierce', add: 1 }] },
  {
    id: 'homing',
    name: '追踪',
    badge: '追',
    color: '#9ff0ff',
    per: [
      { s: 'homing', add: 1 },
      { s: 'pspeed', pct: 0.12 },
    ],
    note: '子弹自动追踪最近的敌人',
  },
  { id: 'crit', name: '致命', badge: '致', color: '#ffcf4a', per: [{ s: 'cc', add: 0.07 }] },
  { id: 'critdmg', name: '残忍', badge: '残', color: '#ff9b4a', per: [{ s: 'cm', add: 0.3 }] },
  { id: 'area', name: '扩散', badge: '扩', color: '#c9a0ff', per: [{ s: 'area', pct: 0.18 }] },
  {
    id: 'reach',
    name: '远射',
    badge: '远',
    color: '#a8d8ff',
    per: [
      { s: 'range', pct: 0.15 },
      { s: 'pspeed', pct: 0.15 },
    ],
  },
  { id: 'bounce', name: '弹射', badge: '跳', color: '#8fffd0', per: [{ s: 'bounce', add: 1 }], note: '命中后弹向附近敌人，每次弹射伤害减半' },
  { id: 'leech', name: '汲取', badge: '汲', color: '#ff6b8a', per: [{ s: 'ls', add: 0.012 }] },
  { id: 'blast', name: '爆裂', badge: '爆', color: '#ffae5a', per: [{ s: 'explode', add: 0.12 }], note: '命中时有概率爆炸，对周围造成 60% 伤害' },
  { id: 'burn', name: '灼烧', badge: '灼', color: '#ff7a3d', per: [{ s: 'burn', add: 0.25 }], note: '命中后 2 秒内额外造成持续伤害' },
  { id: 'chain', name: '连锁', badge: '链', color: '#8fd3ff', per: [{ s: 'chain', add: 1 }] },
  { id: 'execute', name: '斩杀', badge: '斩', color: '#ff5050', per: [{ s: 'execute', add: 0.07 }], note: '普通敌人血量低于斩杀线时直接击杀，Boss 免疫' },
  // ---- 异常状态
  { id: 'a_bleed', name: '裂伤', badge: '裂', color: '#ff3b5c', per: [{ s: 'bleed', add: 18 }], note: '积满时爆发 6 倍伤害，普通敌人额外损失 15% 生命（有上限）' },
  { id: 'a_frost', name: '冻伤', badge: '冻', color: '#7fd4ff', per: [{ s: 'frost', add: 18 }], note: '积满时造成 3 倍伤害，目标 5 秒内受到的伤害 +25%、减速 40%' },
  { id: 'a_poison', name: '剧毒', badge: '毒', color: '#8be04e', per: [{ s: 'poison', add: 18 }], note: '积满后 8 秒内每秒受到 1.2 倍伤害' },
  { id: 'a_rot', name: '腐蚀', badge: '蚀', color: '#ff8a3d', per: [{ s: 'rot', add: 18 }], note: '积满后 6 秒内每秒受到 2 倍伤害，死亡时传染附近敌人' },
  { id: 'a_mad', name: '癫狂', badge: '狂', color: '#ffd84a', per: [{ s: 'madness', add: 12 }], note: '积满时造成 3 倍伤害，普通敌人转而攻击同伴并在 3 秒后爆炸' },
  { id: 'split', name: '迸裂', badge: '迸', color: '#ffc8f0', per: [{ s: 'split', add: 2 }], note: '子弹命中后向前方迸发碎片，每片造成 32% 伤害' },
  { id: 'arc', name: '电弧', badge: '弧', color: '#7fe8ff', per: [{ s: 'arc', add: 1 }], note: '飞行中相邻的子弹之间连上闪电，电到经过的敌人' },
  // ---- 近战（拳套）专属
  { id: 'm_after', name: '残影', badge: '影', color: '#c8a8ff', only: ['gauntlet'], per: [{ s: 'afterimage', add: 1 }], note: '每一拳额外追击附近 1 个敌人（60% 伤害）' },
  { id: 'm_wave', name: '罡气', badge: '罡', color: '#ffb36b', only: ['gauntlet'], per: [{ s: 'wave', add: 1 }], note: '拳风化作罡气向前扩散，命中后会再传一次（前 3 级每级多传一层，之后每级罡气伤害 +30%）' },
  { id: 'm_heavy', name: '重击', badge: '重', color: '#ff6a4a', only: ['gauntlet'], per: [{ s: 'heavy', add: 1 }], note: '出拳变慢，单拳伤害大幅提高、范围变大（每级：单拳伤害 +150%，出拳间隔 +50%）' },
  { id: 'm_blood', name: '血战', badge: '血', color: '#ff4a6a', only: ['gauntlet'], per: [{ s: 'ls', add: 0.015 }, { s: 'lsCapMul', pct: 0.25 }] },
  // ---- 后期狂野词条
  { id: 'w_bloom', name: '亡花', badge: '亡', color: '#c08aff', late: 330, per: [{ s: 'deathPool', add: 1 }], note: '敌人死亡时留下只对敌人有效的腐蚀之地，减速并持续掉血' },
  { id: 'w_lava', name: '熔径', badge: '熔', color: '#ff7a2a', late: 330, per: [{ s: 'lava', add: 1 }], note: '移动时沿路留下岩浆' },
  { id: 'w_chain', name: '连爆', badge: '连', color: '#ffe08a', late: 400, per: [{ s: 'chainBoom', add: 1 }], note: '被异常状态击杀的敌人爆炸，把状态积累溅到周围' },
  { id: 'w_smite', name: '天雷', badge: '雷', color: '#9fe8ff', late: 400, per: [{ s: 'smite', add: 1 }], note: '周期性向随机敌人降下雷击' },
];

export const AFFIX_BY_ID = Object.fromEntries(AFFIXES.map((a) => [a.id, a]));
