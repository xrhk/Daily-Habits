// 奖励：升级卡池、宝箱、商店、混沌契约、秘法恩赐、传说武器。
// 卡牌品质不是写死的，而是按“这张卡对当前构筑的战力增幅”实时分档（rating.tierOf），
// 所以同一个遗物给手枪可能是传说，给霰弹枪只是稀有。
import { CONFIG, RARITY } from '../config.js';
import { AFFIXES, AFFIX_BY_ID } from '../data/affixes.js';
import { RELICS, RELIC_BY_ID } from '../data/relics.js';
import { ACTIVES, ACTIVE_BY_ID } from '../data/actives.js';
import { PERKS } from '../data/perks.js';
import { PACTS } from '../data/pacts.js';
import { BOONS, legendOf } from '../data/boons.js';
import { WEAPONS, WEAPON_BY_ID } from '../data/weapons.js';
import { gainOf, tierOf, evaluate, activeCd } from './rating.js';
import { describeMods, activeSets } from './stats.js';
import { weaponTitle } from './naming.js';
import { SET_BY_TAG } from '../data/sets.js';
import { RARES } from '../data/rares.js';
import { RED_WEAPONS, RED_COLOR, redOf } from '../data/artifacts.js';

export const MAX_AFFIX_TYPES = 6;
const CAT_W = { affix: 46, relic: 26, perk: 16, active: 7, weapon: 2.5, bag: 5 };

// 机制类属性：数值本身没有直观含义（“熔岩 +1”），卡片上直接显示效果说明
const MECH = new Set(['lava', 'deathPool', 'smite', 'chainBoom', 'shadow', 'retal', 'guard', 'heavy', 'barrier', 'dogs', 'berserk']);
const isMech = (per) => per.every((m) => MECH.has(m.s));
// 带“弹道”的卡：写清楚对当前武器具体是什么效果（多一把飞斧、多一只猎犬……）
const projNote = (per, w) => (per.some((m) => m.s === 'proj') && w.projText ? `${w.name}：${w.projText}` : '');
const affixOk = (a, w, t) => (!a.only || a.only.includes(w.id)) && (!a.late || t >= a.late);
const relicOk = (r, t) => !r.late || t >= r.late;

function affixCandidates(run, L, out) {
  const n = Object.keys(L.affixes).length;
  const w = L.weapon;
  for (const a of AFFIXES) {
    if (!affixOk(a, w, run.t)) continue;
    const cur = L.affixes[a.id] || 0;
    if (!cur && n >= MAX_AFFIX_TYPES) continue;
    const g = gainOf(L, (l) => (l.affixes[a.id] = cur + 1), run.gainOpts);
    if (g.gain <= 0.001) continue;
    out.push({
      kind: 'affix',
      id: a.id,
      def: a,
      lvl: cur + 1,
      name: a.name,
      badge: a.badge,
      color: a.color,
      effect: isMech(a.per) ? '' : describeMods(a.per, cur + 1, w.affixPower || 1, cur),
      note: projNote(a.per, w) || (cur === 0 || isMech(a.per) ? a.note || '' : ''),
      late: !!a.late,
      ...g,
      w: (CAT_W.affix / AFFIXES.length) * ((w.affinity && w.affinity[a.id]) || 1) * (cur ? 1.15 : 1) * (a.late ? 1.8 : 1),
    });
  }
}

function setNote(r, L) {
  if (!r.tag) return '';
  const set = SET_BY_TAG[r.tag];
  const have = L.relics.filter((x) => RELIC_BY_ID[x.id] && RELIC_BY_ID[x.id].tag === r.tag && x.id !== r.id).length + 1;
  const next = set.tiers.find((t) => t.n >= have);
  return next ? `${set.name} ${have}/${next.n}` : `${set.name} 已满`;
}

function relicCandidates(run, L, out) {
  const danger = run.danger;
  const hard = run.struggling;
  for (const r of RELICS) {
    if (!relicOk(r, run.t)) continue;
    const owned = L.relics.find((x) => x.id === r.id);
    const lvl = owned ? owned.lvl + 1 : 1;
    const g = gainOf(
      L,
      (l) => {
        const o = l.relics.find((x) => x.id === r.id);
        if (o) o.lvl++;
        else l.relics.push({ id: r.id, lvl: 1 });
      },
      run.gainOpts,
    );
    // 有代价的遗物（玻璃大炮等）第一次可以无条件出现，叠加时要看收益
    if (!r.utility && !(r.tradeoff && !owned) && !r.hard && g.gain <= 0.001) continue;
    const ra = L.weapon.relicAff;
    let w = (CAT_W.relic / RELICS.length) * (owned ? 1.3 : 1) * (r.utility ? 0.8 : 1) * (r.late ? 1.8 : 1) * ((ra && ra[r.id]) || 1);
    if (r.rescue && danger) w *= CONFIG.rescue.weight;
    // 幽影镜这类“雪中送炭”：前期很少出，打得吃力时大概率出现
    if (r.hard) w *= run.t < 120 ? 0.15 : hard ? 5 : 0.6;
    out.push({
      kind: 'relic',
      id: r.id,
      def: r,
      lvl,
      owned: !!owned,
      name: r.name,
      badge: r.badge,
      effect: isMech(r.per) ? '' : describeMods(r.per, lvl, 1, lvl - 1),
      note: projNote(r.per, L.weapon) || r.desc || '',
      set: r.tag ? { tag: r.tag, color: SET_BY_TAG[r.tag].color, text: setNote(r, L) } : null,
      utility: !!r.utility,
      tradeoff: !!r.tradeoff,
      rescue: !!(r.rescue && danger),
      late: !!r.late,
      ...g,
      gain: r.hard ? Math.max(g.gain, 0.05) : g.gain,
      w,
    });
  }
}

function perkCandidates(run, L, out) {
  const danger = run.danger;
  for (const k of PERKS) {
    const cur = (L.perks && L.perks[k.id]) || 0;
    const g = gainOf(L, (l) => (l.perks[k.id] = cur + 1), run.gainOpts);
    if (!k.utility && g.gain <= 0.001) continue;
    const rescue = danger && (k.id === 'p_hp' || k.id === 'p_regen' || k.id === 'p_ls');
    out.push({
      kind: 'perk',
      id: k.id,
      def: k,
      lvl: cur + 1,
      name: k.name,
      badge: k.badge,
      color: k.color,
      effect: describeMods(k.per, cur + 1, 1, cur),
      note: k.id === 'p_speed' ? '敌人会越来越快' : '',
      utility: !!k.utility,
      rescue,
      ...g,
      w: (CAT_W.perk / PERKS.length) * (rescue ? CONFIG.rescue.weight : 1) * (k.id === 'p_speed' ? 1.4 : 1),
    });
  }
}

function activeCandidates(run, L, out) {
  const hasFree = L.actives.some((a) => !a);
  for (const a of ACTIVES) {
    const slot = L.actives.findIndex((x) => x && x.id === a.id);
    const owned = slot >= 0 ? L.actives[slot] : null;
    if (!owned && !hasFree && run.rng() < 0.6) continue;
    const g = gainOf(
      L,
      (l) => {
        const s = l.actives.findIndex((x) => x && x.id === a.id);
        if (s >= 0) l.actives[s].lvl++;
        else {
          const f = l.actives.findIndex((x) => !x);
          if (f >= 0) l.actives[f] = { id: a.id, lvl: 1 };
          else l.actives[0] = { id: a.id, lvl: 1 };
        }
      },
      run.gainOpts,
    );
    const rescue = run.danger && (a.id === 'heal' || a.id === 'aegis');
    out.push({
      kind: 'active',
      id: a.id,
      def: a,
      lvl: owned ? owned.lvl + 1 : 1,
      owned: !!owned,
      name: a.name,
      badge: a.badge,
      effect: a.desc,
      note: `冷却 ${Math.round(activeCd({ id: a.id, lvl: owned ? owned.lvl + 1 : 1 }, run.stBase))} 秒` + (owned ? '（缩短）' : ''),
      rescue,
      ...g,
      gain: Math.max(g.gain, 0.01),
      w: (CAT_W.active / ACTIVES.length) * (hasFree ? 1.6 : 1) * (rescue ? CONFIG.rescue.weight : 1),
    });
  }
}

// 换武器的卡：新武器带一组预先随机好的词条，总等级与当前武器接近（0.85~1.3 倍），偶尔出神装
export function rollWeaponAffixes(run, weapon, budget) {
  const pool = AFFIXES.filter((a) => {
    if (!affixOk(a, weapon, run.t)) return false;
    const probe = { weapon, affixes: { [a.id]: 1 }, relics: [], actives: [], meta: null };
    const base = { weapon, affixes: {}, relics: [], actives: [], meta: null };
    const o = { rho: run.rhoStd };
    return evaluate(probe, o).P > evaluate(base, o).P * 1.002;
  });
  const aff = {};
  let left = budget;
  let guard = 0;
  while (left > 0 && guard++ < 60) {
    const types = Object.keys(aff).length;
    const opts = pool.filter((a) => aff[a.id] || types < MAX_AFFIX_TYPES);
    if (!opts.length) break;
    // 已有的词条权重递减，避免全部点在一个词条上
    const a = run.rng.weighted(opts, (x) => ((weapon.affinity && weapon.affinity[x.id]) || 1) / (1 + 0.6 * (aff[x.id] || 0)));
    aff[a.id] = (aff[a.id] || 0) + 1;
    left--;
  }
  return aff;
}

function weaponCard(run, L, w, aff, extra = {}) {
  const g = gainOf(
    L,
    (l) => {
      l.weapon = w;
      l.affixes = { ...aff };
    },
    { ...run.gainOpts, ratioAfter: 1 },
  );
  const title = weaponTitle(w, aff);
  return {
    kind: 'weapon',
    id: w.id,
    def: w,
    affixes: aff,
    name: title.name,
    badge: (w.baseName || w.name)[0],
    color: title.color,
    effect: w.legend ? w.legend.desc : '更换武器',
    note: w.desc,
    chips: Object.entries(aff).map(([id, lv]) => ({ name: AFFIX_BY_ID[id].name, lv, color: AFFIX_BY_ID[id].color })),
    ...g,
    ...extra,
  };
}

function weaponCandidates(run, L, out) {
  // 拿着赤红神兵时不再出普通武器卡（换掉就失去神兵的压制）
  if (L.weapon.red) return;
  const owned = run.unlocked;
  const curLv = Object.values(L.affixes).reduce((s, v) => s + v, 0);
  const others = WEAPONS.filter((w) => w.id !== L.weapon.id && owned.includes(w.id));
  if (!others.length) return;
  for (let tries = 0; tries < 3; tries++) {
    const w = run.rng.pick(others);
    const budget = Math.max(1, Math.round(curLv * (0.85 + run.rng() * 0.45)) + (run.rng() < 0.15 ? 2 : 0));
    const aff = rollWeaponAffixes(run, w, budget);
    const c = weaponCard(run, L, w, aff, { w: CAT_W.weapon });
    if (c.gain < -0.08) continue;
    out.push(c);
    return;
  }
}

function bagCandidate(run, L, out) {
  const full = L.relics.length >= L.bag;
  out.push({
    kind: 'bag',
    id: 'bag',
    name: '行囊扩容',
    badge: '囊',
    effect: '遗物槽位 +1',
    note: `当前 ${L.bag} 格`,
    gain: 0,
    dO: 0,
    dK: 0,
    utility: true,
    // 满了更常出；后期整体更常出
    w: (full ? 16 : CAT_W.bag) * (run.t > 360 ? 1.8 : 1),
  });
}

// 救命卡与命运骰
function specialCandidates(run, L, out) {
  if (run.danger) {
    out.push({ kind: 'heal', id: 'heal', name: '急救', badge: '救', color: '#6dff8a', effect: '立即回复 60% 生命，3 秒无敌', note: '', gain: 0.08, dO: 0, dK: 0.3, rescue: true, w: 10 });
    out.push({ kind: 'shield', id: 'shield', name: '应急护盾', badge: '盾', color: '#9fe8ff', effect: '获得吸收 50% 最大生命的护盾', note: '', gain: 0.06, dO: 0, dK: 0.2, rescue: true, w: 6 });
  }
  out.push({ kind: 'dice', id: 'dice', name: '命运骰子', badge: '骰', color: '#ffd76a', effect: '重掷次数 +2', note: '', gain: 0, dO: 0, dK: 0, utility: true, w: 2.5 });
}

export function allCandidates(run, opts = {}) {
  const L = run.loadout;
  const out = [];
  affixCandidates(run, L, out);
  relicCandidates(run, L, out);
  perkCandidates(run, L, out);
  activeCandidates(run, L, out);
  if (!opts.noWeapon) weaponCandidates(run, L, out);
  bagCandidate(run, L, out);
  if (!opts.noSpecial) specialCandidates(run, L, out);
  for (const c of out) c.tier = c.utility ? (c.kind === 'bag' ? 1 : 0) : tierOf(c.gain);
  // 普通武器卡的品质压低一档，最高史诗（金色留给传说武器）
  for (const c of out) if (c.kind === 'weapon') c.tier = Math.min(2, tierOf(c.gain * 0.7));
  for (const c of out) if (c.rescue) c.tier = Math.max(c.tier, 2);
  return out;
}

function tierWeight(tier, luck) {
  return RARITY[tier].w * (1 + 0.25 * luck * tier);
}

// 双倍卡：后期大奖 / 绝境卡。能升两级的词条、遗物、强化直接给双倍
function makeDouble(run, c) {
  const L = run.loadout;
  if (!(c.kind === 'affix' || c.kind === 'relic' || c.kind === 'perk')) return false;
  const id = c.id;
  const power = L.weapon.affixPower || 1;
  const g =
    c.kind === 'affix'
      ? gainOf(L, (l) => (l.affixes[id] = (l.affixes[id] || 0) + 2), run.gainOpts)
      : c.kind === 'perk'
        ? gainOf(L, (l) => (l.perks[id] = (l.perks[id] || 0) + 2), run.gainOpts)
        : gainOf(
            L,
            (l) => {
              const o = l.relics.find((x) => x.id === id);
              if (o) o.lvl += 2;
              else l.relics.push({ id, lvl: 2 });
            },
            run.gainOpts,
          );
  Object.assign(c, g, { double: true, effect: describeMods(c.def.per, c.lvl + 1, c.kind === 'affix' ? power : 1, c.lvl - 1) });
  c.tier = Math.max(tierOf(c.gain), 2);
  return true;
}

// 生成升级卡。lucky：本次为幸运升级，只出稀有及以上
export function buildOffers(run, lucky = false) {
  const n = CONFIG.offers.count;
  let cands = allCandidates(run);
  const luck = run.st.luck;
  if (lucky) {
    const hi = cands.filter((c) => c.tier >= 1);
    if (hi.length >= n) cands = hi;
  }
  const picks = [];
  const take = (c) => {
    picks.push(c);
    cands = cands.filter((x) => !(x.kind === c.kind && x.id === c.id));
  };
  // 开局专属词条（如手枪的追踪）
  const early = run.loadout.weapon.early || [];
  if (run.level <= 3) {
    for (const id of early) {
      const c = cands.find((x) => x.kind === 'affix' && x.id === id);
      if (c && !run.loadout.affixes[id]) take(c);
    }
  }
  // 濒危：至少一张救命卡
  if (run.danger) {
    const r = cands.filter((c) => c.rescue);
    if (r.length) take(run.rng.weighted(r, (c) => c.w));
  }
  // 武器保底：连续几次没见到武器卡就强制给一张
  if (run.weaponPity >= CONFIG.rewards.weaponPity) {
    const w = cands.filter((c) => c.kind === 'weapon');
    if (w.length) take(w[0]);
  }
  // 品质保底：连续多张卡没有史诗以上时强制一张
  if (run.pity >= CONFIG.rewards.epicPity) {
    const hi = cands.filter((c) => c.tier >= 2);
    if (hi.length) take(run.rng.weighted(hi, (c) => c.w));
  }
  while (picks.length < n && cands.length) {
    const c = run.rng.weighted(cands, (x) => x.w * tierWeight(x.tier, luck));
    if (!c) break;
    take(c);
  }
  // 后期大奖：概率随时间上升，随机一张卡变成双倍效果（成长斜率的方差更大）
  const J = CONFIG.rewards.jackpot;
  if (run.t >= J.from) {
    const p = J.p0 + (J.p1 - J.p0) * Math.min(1, (run.t - J.from) / (J.at1 - J.from));
    if (run.rng() < p) {
      const pool = picks.filter((c) => c.kind === 'affix' || c.kind === 'relic' || c.kind === 'perk');
      const c = pool.length ? run.rng.pick(pool) : null;
      if (c && makeDouble(run, c)) c.jackpot = true;
    }
  }
  // 稀有奇物：极低概率替换掉收益最低的一张（神话优先判定）
  const RC = CONFIG.rares;
  let rare = null;
  if (run.rng() < RC.mythic) rare = mythicCard(run);
  else if (run.rng() < (run.loadout.weapon.id === 'hounds' ? RC.exaltedHounds : RC.exalted)) rare = exaltedCard(run);
  if (rare) {
    if (picks.length < n) picks.push(rare);
    else {
      let wi = -1;
      picks.forEach((c, i) => {
        if (c.rescue) return;
        if (wi < 0 || (c.gain || 0) < (picks[wi].gain || 0)) wi = i;
      });
      picks[wi < 0 ? picks.length - 1 : wi] = rare;
    }
  }
  if (picks.some((c) => c.tier >= 2)) run.pity = 0;
  else run.pity += picks.length;
  if (picks.some((c) => c.kind === 'weapon')) run.weaponPity = 0;
  else run.weaponPity++;
  return picks;
}

// ------------------------------------------------------------ 稀有奇物 / 赤红神兵
function rareCard(run, def) {
  const L = run.loadout;
  const g = gainOf(L, (l) => l.rares.push(def.id), run.gainOpts);
  const mythic = def.grade === 'mythic';
  return {
    kind: 'rare',
    id: def.id,
    def,
    name: def.name,
    badge: def.badge,
    color: mythic ? RED_COLOR : '#ffd76a',
    effect: def.desc || describeMods(def.per),
    note: mythic ? '神话 · 每局最多一次' : '绝品 · 每局最多一次',
    ...g,
    tier: mythic ? 4 : 3,
    exalted: !mythic,
    mythic,
  };
}

export function redCard(run, def) {
  const L = run.loadout;
  const w = redOf(def, WEAPON_BY_ID);
  const c = weaponCard(run, L, w, { ...def.affixes });
  return { ...c, kind: 'red', id: def.id, def: w, red: def, badge: def.name[0], color: RED_COLOR, effect: def.desc, note: `招牌连携：${def.combo}`, tier: 4, mythic: true };
}

function exaltedCard(run) {
  const L = run.loadout;
  const hounds = L.weapon.id === 'hounds';
  const pool = RARES.filter((r) => {
    if (r.grade !== 'exalted' || L.rares.includes(r.id)) return false;
    if (r.needs === 'pierce' && L.weapon.behavior !== 'bullet') return false;
    return true;
  });
  const def = run.rng.weighted(pool, (r) => (hounds ? r.wHounds ?? r.w : r.w));
  if (!def) return null;
  const c = rareCard(run, def);
  return c.gain > 0.002 ? c : null;
}

// 神话池：神话奇物 + 赤红神兵，权重 ∝ 1/dom^2.5（压制越强越罕见）
function mythicCard(run) {
  const L = run.loadout;
  const pool = [];
  for (const r of RARES) if (r.grade === 'mythic' && !L.rares.includes(r.id)) pool.push({ w: Math.pow(r.dom, -2.5), make: () => rareCard(run, r) });
  for (const r of RED_WEAPONS) if (!(L.weapon.red && L.weapon.red.id === r.id)) pool.push({ w: Math.pow(r.dom, -2.5), make: () => redCard(run, r) });
  const pick = run.rng.weighted(pool, (x) => x.w);
  return pick ? pick.make() : null;
}

export function pickRed(run, n = 1) {
  const L = run.loadout;
  const pool = RED_WEAPONS.filter((r) => !(L.weapon.red && L.weapon.red.id === r.id));
  const out = [];
  while (out.length < n && pool.length) {
    const r = run.rng.weighted(pool, (x) => Math.pow(x.dom, -2.5));
    pool.splice(pool.indexOf(r), 1);
    out.push(redCard(run, r));
  }
  return out;
}

// 绝境逢生的“命运垂青”卡：按当前短板（生存 or 输出）挑最对症的 3 张，能升两级的给双倍
export function buildComebackOffers(run) {
  const r = run.rating;
  const weak = r.Kn < r.Dn * 0.9 ? 'K' : 'O';
  let cands = allCandidates(run, { noWeapon: true, noSpecial: true }).filter((c) => c.kind === 'affix' || c.kind === 'relic' || c.kind === 'active' || c.kind === 'perk');
  for (const c of cands) {
    makeDouble(run, c);
    if (c.kind === 'relic' && !c.owned) c.freeSlot = true;
    const base = weak === 'K' ? c.dK : (c.dO + (c.dS || 0)) / 2;
    c.score = base + 0.3 * c.gain;
  }
  cands = cands.filter((c) => c.score > 0.004).sort((a, b) => b.score - a.score).slice(0, 8);
  const picks = [];
  while (picks.length < 3 && cands.length) {
    const c = run.rng.weighted(cands, (x) => x.score);
    if (!c) break;
    picks.push(c);
    cands = cands.filter((x) => x !== c);
  }
  picks.sort((a, b) => b.score - a.score);
  picks.forEach((c, i) => (c.tier = Math.max(c.tier, i === 0 ? 3 : 2)));
  picks.weak = weak;
  return picks;
}

// 宝箱：自动发放，不需要做选择的奖励（词条、已有遗物升级、角色强化）
export function rollChest(run, bonusTier = 0, forceN = 0) {
  const R = CONFIG.rewards;
  const count = forceN || run.rng.weighted(R.chestRolls, (x) => x.w).n;
  const got = [];
  for (let i = 0; i < count; i++) {
    const cands = allCandidates(run, { noWeapon: true, noSpecial: true }).filter((c) => c.kind === 'affix' || c.kind === 'perk' || (c.kind === 'relic' && c.owned));
    if (!cands.length || run.rng() < 0.08) {
      if (run.rng() < 0.5) got.push({ kind: 'dice', name: '命运骰子', badge: '骰', v: 1, tier: 1, gain: 0, effect: '重掷次数 +1' });
      else got.push({ kind: 'gold', name: '金币', badge: '金', v: 20 + run.level * 2, tier: 0, gain: 0 });
      run.applyOffer(got[got.length - 1], true);
      continue;
    }
    const c = run.rng.weighted(cands, (x) => x.w * tierWeight(Math.min(3, x.tier), run.st.luck + 1 + bonusTier));
    got.push(c);
    run.applyOffer(c, true);
  }
  return got;
}

// ------------------------------------------------------------ 商店
// 价格随时间和品质上涨。金币来自击杀掉落、小奖励、宝箱怪。
export function priceOf(run, tier, base = 1) {
  const t = run.t / 60;
  return Math.round((26 + 9 * t) * [0.8, 1, 1.5, 2.2][tier] * base);
}

export function buildShop(run) {
  const items = [];
  const cands = allCandidates(run, { noWeapon: true, noSpecial: true }).filter((c) => (c.kind === 'relic' || c.kind === 'perk' || c.kind === 'active') && !c.utility);
  cands.sort((a, b) => b.gain - a.gain);
  const top = cands.slice(0, 10);
  for (let i = 0; i < 3 && top.length; i++) {
    const c = run.rng.weighted(top, (x) => 1 + x.gain * 20);
    top.splice(top.indexOf(c), 1);
    c.tier = Math.max(c.tier, 1);
    items.push({ ...c, price: priceOf(run, c.tier) });
  }
  items.push({ kind: 'heal', id: 'heal', name: '生命药剂', badge: '药', color: '#6dff8a', effect: '立即回复 60% 生命', tier: 1, gain: 0, price: priceOf(run, 0, 0.7) });
  items.push({ kind: 'dice', id: 'dice', name: '命运骰子', badge: '骰', color: '#ffd76a', effect: '重掷次数 +2', tier: 1, gain: 0, price: priceOf(run, 0, 0.6) });
  items.push({ kind: 'bag', id: 'bag', name: '行囊扩容', badge: '囊', effect: '遗物槽位 +1', tier: 1, gain: 0, price: priceOf(run, 1, 0.9) });
  return items;
}

export function buildAffixShop(run) {
  const L = run.loadout;
  const items = [];
  const cands = allCandidates(run, { noWeapon: true, noSpecial: true }).filter((c) => c.kind === 'affix');
  cands.sort((a, b) => b.gain - a.gain);
  const top = cands.slice(0, 8);
  for (let i = 0; i < 4 && top.length; i++) {
    const c = run.rng.weighted(top, (x) => 1 + x.gain * 25);
    top.splice(top.indexOf(c), 1);
    // 一部分是双倍版（两级），价格 1.6 倍
    if (run.rng() < 0.4 && makeDouble(run, c)) items.push({ ...c, price: priceOf(run, c.tier, 1.6) });
    else items.push({ ...c, tier: Math.max(1, c.tier), price: priceOf(run, Math.max(1, c.tier)) });
  }
  // 淬火：所有词条 +1 级
  const ids = Object.keys(L.affixes).filter((id) => AFFIX_BY_ID[id]);
  if (ids.length >= 2) {
    const g = gainOf(L, (l) => ids.forEach((id) => (l.affixes[id] += 1)), run.gainOpts);
    items.push({ kind: 'temper', id: 'temper', name: '淬火', badge: '淬', color: '#ffb36b', effect: `武器上 ${ids.length} 个词条各 +1 级`, ids, ...g, tier: 3, price: priceOf(run, 3, 1.3) });
  }
  return items;
}

export function buildPacts(run) {
  const late = Math.min(1, run.t / 600);
  const pool = PACTS.filter((p) => !run.loadout.pacts.includes(p.id) && !p.mythic);
  const picks = [];
  const L = run.loadout;
  while (picks.length < 3 && pool.length) {
    const p = run.rng.weighted(pool, (x) => (x.tier === 1 ? 1.4 - late : x.tier === 2 ? 1 : 0.3 + late * 1.2));
    pool.splice(pool.indexOf(p), 1);
    const g = gainOf(L, (l) => l.pacts.push(p.id), run.gainOpts);
    picks.push({ kind: 'pact', id: p.id, def: p, name: p.name, tier: Math.min(3, p.tier + 1), good: p.goodDesc || describeMods(p.good), bad: p.badDesc || describeMods(p.bad), ...g });
  }
  // 神话契约：极低概率替换掉最后一个
  const myth = PACTS.find((p) => p.mythic && !run.loadout.pacts.includes(p.id));
  if (myth && run.rng() < CONFIG.rares.chaosMythic) {
    const g = gainOf(L, (l) => l.pacts.push(myth.id), run.gainOpts);
    picks[Math.max(0, picks.length - 1)] = { kind: 'pact', id: myth.id, def: myth, name: myth.name, tier: 4, mythic: true, good: myth.goodDesc || describeMods(myth.good), bad: myth.badDesc || describeMods(myth.bad), ...g };
  }
  return picks;
}

export function buildBoons(run) {
  const pool = BOONS.filter((b) => !run.loadout.boons.includes(b.id));
  const picks = [];
  const L = run.loadout;
  while (picks.length < 3 && pool.length) {
    const b = run.rng.pick(pool);
    pool.splice(pool.indexOf(b), 1);
    const g = gainOf(L, (l) => l.boons.push(b.id), run.gainOpts);
    picks.push({ kind: 'boon', id: b.id, def: b, name: b.name, badge: b.badge, color: b.color, effect: b.desc, tier: 3, ...g });
  }
  return picks;
}

// 陨星宝箱：传说武器。当前武器的传说形态保留全部词条；其他武器的传说形态带同等级的随机词条
export function buildLegends(run) {
  const L = run.loadout;
  const out = [];
  const base = WEAPON_BY_ID[L.weapon.id];
  if (!L.weapon.legend) out.push(weaponCard(run, L, legendOf(base), { ...L.affixes }, { tier: 3, keep: true }));
  const others = WEAPONS.filter((w) => w.id !== L.weapon.id && run.unlocked.includes(w.id));
  const curLv = Object.values(L.affixes).reduce((s, v) => s + v, 0);
  while (out.length < 3 && others.length) {
    const w = run.rng.pick(others);
    others.splice(others.indexOf(w), 1);
    const aff = rollWeaponAffixes(run, w, Math.max(2, Math.round(curLv * 1.1)));
    out.push(weaponCard(run, L, legendOf(w), aff, { tier: 3 }));
  }
  // 极低概率：最后一把换成赤红神兵
  if (run.rng() < CONFIG.rares.meteorRed) {
    const r = pickRed(run, 1);
    if (r.length) out[out.length - 1] = r[0];
  }
  return out;
}

export function describeTier(t) {
  return RARITY[t] || RARITY[0];
}

export { RELIC_BY_ID, ACTIVE_BY_ID, activeSets };
