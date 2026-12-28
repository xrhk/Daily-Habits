// 属性合成：最终值 = (基础 + Σadd) × (1 + Σpct) × Πmul
// 来源：武器基础 → 传说特性 → 武器词条 → 遗物 → 遗物共鸣 → 角色强化 → 混沌契约 → 秘法恩赐 → 局外成长 → 临时增益
import { CONFIG } from '../config.js';
import { AFFIX_BY_ID } from '../data/affixes.js';
import { RELIC_BY_ID } from '../data/relics.js';
import { META_BY_ID } from '../data/meta.js';
import { PERK_BY_ID } from '../data/perks.js';
import { PACT_BY_ID } from '../data/pacts.js';
import { BOON_BY_ID } from '../data/boons.js';
import { SETS } from '../data/sets.js';
import { RARE_BY_ID } from '../data/rares.js';

export const PLAYER_BASE = {
  maxHp: CONFIG.player.maxHp,
  dmgTaken: 1,
  regen: 0,
  ls: 0,
  speed: CONFIG.player.speed,
  pickup: CONFIG.player.pickup,
  xp: 1,
  luck: 0,
  cdr: 0,
  dogs: 0,
  gold: 1,
  berserk: 0,
  barrier: 0,
  lsCapMul: 1, // 吸血每秒上限倍率（近战拳套自带）
  healMul: 1, // 回复 / 吸血效率（毁灭契约为 0）
  drain: 0, // 每秒流失最大生命的比例（瘟神契约）
  enemySpd: 1, // 敌人移速倍率（星爆契约）
  dark: 0, // 视野被吞没（双生契约）
  guard: 0, // 守护之心等级
  retal: 0, // 报复之刺等级
  shadow: 0, // 幽影镜等级（影子不计入评分）
  deathPool: 0, // 亡者之花
  lava: 0, // 熔岩足迹
  smite: 0, // 天罚
  chainBoom: 0, // 连环引信
  halo: 0, // 圣环（恩赐）
  dual: 0, // 双持（恩赐 / 双生契约）
  clone: 0, // 幻身（恩赐）
  hpFix: 0, // 大于 0 时最大生命固定为这个值（神罚之手）
};

export const WEAPON_DEFAULTS = {
  dmg: 0,
  rate: 1,
  proj: 1,
  pierce: 0,
  bounce: 0,
  cc: 0,
  cm: 1.5,
  area: 1,
  range: 250,
  pspeed: 400,
  homing: 0,
  burn: 0,
  explode: 0,
  chain: 0,
  execute: 0,
  knock: 0,
  // 异常状态：每次命中的积累值（见 data/status.js）
  bleed: 0,
  frost: 0,
  poison: 0,
  rot: 0,
  madness: 0,
  procMul: 1, // 状态触发效果倍率
  buildF: 1, // 武器的积累系数（单发伤害高的武器每下积累更多）
  split: 0, // 子弹命中时迸发的碎片数
  arc: 0, // 电弧等级：飞行中的子弹之间连上闪电
  afterimage: 0, // 近战残影：每拳额外打到的敌人数
  wave: 0, // 近战罡气等级
  heavy: 0, // 近战重击等级
};

// 整数类属性：词条倍率 affixPower 不放大它们
const INTEGER_STATS = new Set(['proj', 'pierce', 'bounce', 'chain', 'homing', 'dogs', 'luck', 'barrier', 'split', 'arc', 'afterimage', 'wave', 'heavy', 'guard', 'retal', 'shadow', 'deathPool', 'lava', 'smite', 'chainBoom', 'halo', 'dual', 'clone', 'dark']);

// 属性中文名（卡片描述自动生成用）
export const STAT_LABEL = {
  dmg: ['伤害', 'pct'],
  rate: ['攻速', 'pct'],
  proj: ['弹道', 'int'],
  pierce: ['穿透', 'int'],
  bounce: ['弹射', 'int'],
  cc: ['暴击率', 'pp'],
  cm: ['暴击伤害', 'pp'],
  area: ['范围', 'pct'],
  range: ['射程', 'pct'],
  pspeed: ['弹速', 'pct'],
  homing: ['追踪', 'int'],
  burn: ['灼烧', 'pp'],
  explode: ['爆炸几率', 'pp'],
  chain: ['连锁', 'int'],
  execute: ['斩杀线', 'pp'],
  maxHp: ['最大生命', 'flat'],
  dmgTaken: ['受到伤害', 'pct'],
  regen: ['每秒回复', 'flat1'],
  ls: ['吸血', 'pp'],
  speed: ['移速', 'pct'],
  pickup: ['拾取范围', 'pct'],
  xp: ['经验', 'pct'],
  luck: ['幸运', 'int'],
  cdr: ['冷却缩减', 'pp'],
  dogs: ['伙伴犬', 'int'],
  gold: ['金币', 'pct'],
  berserk: ['狂战系数', 'pp'],
  barrier: ['护盾等级', 'int'],
  bleed: ['裂伤积累', 'flat'],
  frost: ['冻伤积累', 'flat'],
  poison: ['中毒积累', 'flat'],
  rot: ['腐蚀积累', 'flat'],
  madness: ['癫狂积累', 'flat'],
  procMul: ['异常效果', 'pct'],
  split: ['迸发碎片', 'int'],
  arc: ['电弧强度', 'int'],
  afterimage: ['残影', 'int'],
  wave: ['罡气', 'int'],
  heavy: ['重击', 'int'],
  lsCapMul: ['吸血上限', 'pct'],
  healMul: ['回复效率', 'pct'],
  drain: ['生命流失', 'pp'],
  enemySpd: ['敌人移速', 'pct'],
  cone: ['扇面', 'pct'],
  guard: ['守护', 'int'],
  retal: ['报复飞弹', 'int'],
  shadow: ['影子', 'int'],
  deathPool: ['亡者之地', 'int'],
  lava: ['熔岩', 'int'],
  smite: ['天罚', 'int'],
  chainBoom: ['连环引信', 'int'],
  halo: ['圣环', 'int'],
  dual: ['双持', 'int'],
  clone: ['幻身', 'int'],
  hpFix: ['最大生命固定为', 'flat'],
};

export function newAcc() {
  return Object.create(null);
}

// 等级不封顶，但同一件东西叠得越高，每级的边际收益越低：前 4 级满额，之后按 √ 增长
// （第 9 级相当于 6.2 级，第 16 级相当于 8 级），避免后期某一项无限堆叠。
// 只作用于连续数值（伤害、攻速、吸血……）。弹道、穿透这类整数属性本身就有分摊 / 衰减，按实际等级算。
export function effLv(k) {
  return k <= 4 ? k : 4 + 2 * (Math.sqrt(k - 3) - 1);
}
const lvOf = (s, k) => (INTEGER_STATS.has(s) ? k : effLv(k));

// 把一条修正以 k 倍（等级）累加进 acc；power 只放大连续属性；soft=false 时不做递减（局外成长）
export function pushMod(acc, m, k = 1, power = 1, soft = true) {
  const a = acc[m.s] || (acc[m.s] = { add: 0, pct: 0, mul: 1 });
  const p = INTEGER_STATS.has(m.s) ? 1 : power;
  const e = soft ? lvOf(m.s, k) : k;
  if (m.add) a.add += m.add * e * p;
  if (m.pct) a.pct += m.pct * e * p;
  if (m.mul) a.mul *= Math.pow(1 + (m.mul - 1) * p, e);
}

export function modsOf(def, lvl) {
  return def.per.map((m) => ({ m, k: lvl }));
}

// 当前激活的遗物共鸣：[{ set, tier, count }]
export function activeSets(relics) {
  const cnt = {};
  for (const r of relics) {
    const d = RELIC_BY_ID[r.id];
    if (d && d.tag) cnt[d.tag] = (cnt[d.tag] || 0) + 1;
  }
  const out = [];
  for (const set of SETS) {
    const n = cnt[set.tag] || 0;
    let tier = 0;
    set.tiers.forEach((t, i) => {
      if (n >= t.n) tier = i + 1;
    });
    out.push({ set, tier, count: n });
  }
  return out;
}

// loadout: { weapon, affixes:{id:lvl}, relics:[{id,lvl}], actives:[{id,lvl}|null], meta:{id:lvl},
//            perks:{id:lvl}, pacts:[id], boons:[id] }
// opts.meta=false：不计局外成长（导演用）；opts.buffs：临时增益修正数组
export function computeStats(loadout, opts = {}) {
  const w = loadout.weapon;
  const acc = newAcc();
  const power = w.affixPower || 1;
  if (w.legend) for (const m of w.legend.per) pushMod(acc, m, 1);
  if (w.red) for (const m of w.red.per) pushMod(acc, m, 1);
  if (loadout.rares)
    for (const id of loadout.rares) {
      const def = RARE_BY_ID[id];
      if (def) for (const m of def.per) pushMod(acc, m, 1);
    }
  for (const id in loadout.affixes) {
    const def = AFFIX_BY_ID[id];
    if (def) for (const m of def.per) pushMod(acc, m, loadout.affixes[id], power);
  }
  for (const r of loadout.relics) {
    const def = RELIC_BY_ID[r.id];
    if (def) for (const m of def.per) pushMod(acc, m, r.lvl);
  }
  for (const a of activeSets(loadout.relics)) for (let i = 0; i < a.tier; i++) for (const m of a.set.tiers[i].per) pushMod(acc, m, 1);
  if (loadout.perks)
    for (const id in loadout.perks) {
      const def = PERK_BY_ID[id];
      if (def) for (const m of def.per) pushMod(acc, m, loadout.perks[id]);
    }
  if (loadout.pacts)
    for (const id of loadout.pacts) {
      const def = PACT_BY_ID[id];
      if (def) for (const m of def.good.concat(def.bad)) pushMod(acc, m, 1);
    }
  if (loadout.boons)
    for (const id of loadout.boons) {
      const def = BOON_BY_ID[id];
      if (def) for (const m of def.per) pushMod(acc, m, 1);
    }
  if (opts.meta !== false && loadout.meta) {
    for (const id in loadout.meta) {
      const def = META_BY_ID[id];
      if (def && def.per) for (const m of def.per) pushMod(acc, m, loadout.meta[id], 1, false);
    }
  }
  if (opts.buffs) for (const m of opts.buffs) pushMod(acc, m, 1);

  const st = { ...PLAYER_BASE, ...WEAPON_DEFAULTS, ...w.base };
  const projPer = w.projPer || 1;
  for (const k in acc) {
    const a = acc[k];
    let add = a.add;
    if (k === 'proj') add *= projPer;
    st[k] = ((st[k] || 0) + add) * (1 + a.pct) * a.mul;
  }
  st.speed *= w.moveMul || 1;
  // 移速不封顶但收益递减：超过基础移速的部分按指数衰减，极限约 2.6 倍
  {
    const base = CONFIG.player.speed * (w.moveMul || 1);
    const r = st.speed / base;
    if (r > 1) st.speed = base * (1 + 1.6 * (1 - Math.exp(-(r - 1) / 1.6)));
  }
  st.explode = Math.min(1, st.explode);
  st.projBase = w.base.proj || 1;
  // 弹道分摊：总伤害按弹道数的 (1−projExp) 次方增长，防止“+1 弹道”在单发武器上直接翻倍。
  // 默认 projExp=0.4；驯犬哨是 0.15（每多一只狗几乎是完整的一份伤害，叠狗才好玩）
  const pe = w.projExp ?? 0.4;
  st.projShare = st.proj > st.projBase ? Math.pow(st.projBase / st.proj, pe) : 1;
  st.dmg *= st.projShare;
  st.color = w.color;
  st.cc = Math.min(1, Math.max(0, st.cc));
  st.dmgTaken = Math.max(0.4, st.dmgTaken); // 减伤上限 60%
  st.execute = Math.min(0.4, st.execute);
  st.proj = Math.max(1, Math.round(st.proj));
  st.pierce = Math.round(st.pierce);
  st.bounce = Math.round(st.bounce);
  st.chain = Math.round(st.chain);
  st.dogs = Math.round(st.dogs);
  st.split = Math.round(st.split);
  st.arc = Math.round(st.arc);
  st.maxHp = Math.max(1, st.maxHp);
  if (st.hpFix > 0) st.maxHp = st.hpFix;
  st.healMul = Math.max(0, st.healMul);
  st.regen = Math.max(-5, st.regen);
  // 重击（等级不封顶，按级累加而不是叠乘，避免指数爆炸）：
  //   单下伤害 ×(1+1.5L)、出拳间隔 ×(1+0.5L)（秒伤极限 3 倍）、范围最多 +150%（大范围才能抵消溢出浪费）
  if (st.heavy > 0) {
    const L = st.heavy;
    st.dmg *= 1 + 1.5 * L;
    st.rate /= 1 + 0.5 * L;
    st.area *= 1 + 1.5 * (1 - Math.exp(-L / 2));
  }
  return st;
}

export function cloneLoadout(l) {
  return {
    weapon: l.weapon,
    affixes: { ...l.affixes },
    relics: l.relics.map((r) => ({ ...r })),
    actives: l.actives.map((a) => (a ? { ...a } : null)),
    meta: l.meta,
    bag: l.bag,
    perks: { ...(l.perks || {}) },
    pacts: (l.pacts || []).slice(),
    boons: (l.boons || []).slice(),
    rares: (l.rares || []).slice(),
  };
}

// 隐藏压制系数：神话奇物、赤红神兵、神话契约的 dom 连乘。怪物强度 ÷ 这个值（见 director）
export function dominanceOf(l) {
  let d = 1;
  for (const id of l.rares || []) if (RARE_BY_ID[id] && RARE_BY_ID[id].dom) d *= RARE_BY_ID[id].dom;
  for (const id of l.pacts || []) if (PACT_BY_ID[id] && PACT_BY_ID[id].dom) d *= PACT_BY_ID[id].dom;
  if (l.weapon && l.weapon.red) d *= l.weapon.red.dom || 1;
  return d;
}

// 自动生成修正描述，例如 “伤害 +15%”。
// lvl 为目标等级，from 为当前等级：卡片上显示的是从 from 升到 lvl 实际多出来的量（含递减）
export function describeMods(per, lvl = 1, power = 1, from = 0) {
  return per
    .map((m) => {
      const lab = STAT_LABEL[m.s];
      if (!lab) return '';
      const [name, kind] = lab;
      const p = INTEGER_STATS.has(m.s) ? 1 : power;
      const n = lvOf(m.s, lvl) - lvOf(m.s, from);
      if (m.mul) {
        const v = (Math.pow(1 + (m.mul - 1) * p, n) - 1) * 100;
        return `${name} ${v >= 0 ? '×' : '×'}${(1 + v / 100).toFixed(2)}`;
      }
      const v = (m.add || m.pct || 0) * n * p;
      const sign = v >= 0 ? '+' : '';
      if (m.pct) return `${name} ${sign}${Math.round(v * 100)}%`;
      if (kind === 'pp') return `${name} ${sign}${+(v * 100).toFixed(1)}%`;
      if (kind === 'flat1') return `${name} ${sign}${v.toFixed(1)}`;
      return `${name} ${sign}${Math.round(v * 10) / 10}`;
    })
    .filter(Boolean)
    .join('，');
}
