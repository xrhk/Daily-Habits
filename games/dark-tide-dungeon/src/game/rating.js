// 均伤评分器。玩家与怪物共用这一套计量：
//   O  群体均伤（标准密度下每秒造成的伤害）
//   S  单体均伤（对 Boss 每秒造成的伤害）
//   K  生存折算（每秒能承受的伤害 = 有效生命/tRef + 回复 + 吸血 + 护盾）
//   P  战力 = sqrt( D × K/K_REF )，D = (O/O_REF)^0.75 × (S/S_REF)^0.25，开局基准角色约为 1
//      （导演的血量流只跟 O、伤害流只跟 K，S 进入 P 只影响卡牌品质分档，让偏单体的词条也能出高品质）
// 实测校正：按秒统计实际有效伤害（不计溢出），与“当时实测密度下的理论值”相比，
// 得到效率比 ratio，按 CONFIG.rating.correction.weight（对数空间权重 0.6）修正理论 O 和 S。
import { CONFIG } from '../config.js';
import { clamp } from '../core/util.js';
import { BEHAVIORS, COMPANION, critFactor, perHit } from './behaviors.js';
import { STATUS, STATUS_T, capPps, REACTIONS } from '../data/status.js';
import { ACTIVE_BY_ID } from '../data/actives.js';
import { computeStats, cloneLoadout } from './stats.js';

const R = CONFIG.rating;
const C = R.correction;
export const O_REF = 30;
export const S_REF = 30;
export const K_REF = CONFIG.player.maxHp / R.tRef;

export const SINGLE = { rho: 0, single: true };
// 第 t 秒的评分标准密度（与玩家行为无关，只随时间变化，所以聚怪等操作不会被导演吸收）
export const rhoAt = (t) => R.rho * clamp(R.rhoStart + ((1 - R.rhoStart) * t) / R.rhoRamp, R.rhoStart, 1);
export const swarmEnv = (rho = R.rho, h) => ({ rho, single: false, h });

export function weaponTheory(st, w, env) {
  return BEHAVIORS[w.behavior].theory(st, env);
}

export function companionDps(st, Sw, env) {
  if (!st.dogs) return 0;
  const t = env.single ? 1 : 1 + env.rho * Math.PI * COMPANION.cleave * COMPANION.cleave;
  return st.dogs * COMPANION.share * Sw * t;
}

// 武器的有效作用半径（用于测量密度和判断“交战中”）
export function weaponReach(st, w) {
  switch (w.behavior) {
    case 'melee':
      return st.range * Math.sqrt(st.area) + 50;
    case 'sweep':
      return st.orbitR * Math.sqrt(st.area) + 40;
    case 'beam':
      return st.range;
    default:
      return st.range;
  }
}

// 等级不封顶：每升一级冷却缩短，收益递减（极限是基础冷却的 27%）
export const activeBeta = (a) => CONFIG.actives.beta + 0.48 * (1 - Math.exp(-(a.lvl - 1) / 6));
export function activeCd(a, st) {
  return ACTIVE_BY_ID[a.id].burst / activeBeta(a) / (1 + st.cdr);
}

// 主动道具对 O、K 两个通道的平均加成比例
export function activeShare(loadout, st) {
  let o = 0;
  let k = 0;
  for (const a of loadout.actives) {
    if (!a) continue;
    const def = ACTIVE_BY_ID[a.id];
    const share = (R.activeUsage * def.burst) / activeCd(a, st);
    if (def.ch === 'O') o += share;
    else k += share;
  }
  return { o, k };
}

export const lsCap = (st) => (R.lsCapBase + st.maxHp * R.lsCapPct) * (st.lsCapMul || 1);

// 怪物移速倍率：随时间变快（与导演同一公式），评分里按“玩家移速 / 怪物移速”计入生存
export const monsterSpeedAt = (t) => 1 + (CONFIG.director.speedGrow * Math.min(t, CONFIG.run.seconds)) / CONFIG.run.seconds;

// mspd：当前怪物移速倍率（不含契约的 enemySpd，契约在 st 里）
export function defense(st, Oabs, kShare = 0, mspd = 1) {
  const heal = (st.regen + Math.min(lsCap(st), st.ls * Oabs)) * st.healMul - (st.drain || 0) * st.maxHp * 0.6;
  const barrier = st.barrier > 0 ? (0.15 * st.maxHp * st.barrier) / 12 : 0;
  const guard = st.guard > 0 ? ((0.4 * st.maxHp * st.guard) / 30) * 0.8 : 0;
  const speedF = Math.pow(st.speed / (CONFIG.player.speed * mspd * (st.enemySpd || 1)), R.speedExp);
  const darkF = st.dark > 0 ? 0.9 : 1;
  return Math.max(0.05, ((st.maxHp / R.tRef + heal + barrier + guard) / st.dmgTaken) * speedF * darkF * (1 + kShare));
}

// 构筑预计面对的小怪平均血量：导演按“校正后的均伤 × (1+难度) × 追赶延迟”刷怪（hMul 由单局传入）
const D = CONFIG.director;
export function selfH(Oraw, hMul = 1.08) {
  const Hn = (Math.max(1, Oraw) / O_REF) * hMul;
  const r = clamp(D.r0 * Math.pow(Hn, D.countExp), D.rMin, D.rMax);
  return ((Hn * O_REF) / r) * 0.85;
}

// ---------------------------------------------------------------- 异常状态理论
// 对小怪：按“打几下积满 n_p”和“打几下打死”比较，积满前没死才会触发。
// x 取“每次积累时敌人一并受到的伤害”：主伤害 + 爆炸溅射 + 灼烧（溅射和灼烧不积累，但会让敌人更早死）。
// 触发带来的额外伤害 bonus 让敌人少挨几下，等效伤害倍率 = h / (h − bonus × 效率)。
// 效率 1.0：按模拟器实测（tools/sim.mjs，11 把武器），积满触发的伤害与理论值的几何平均比约为 1。
const STATUS_EFF = 1;
export function statusSwarmMul(st, env) {
  const h = env.h;
  if (!h) return 1;
  const cf = critFactor(st);
  const x = perHit(st, { rho: env.rho, single: false });
  let bonus = 0;
  const per = {};
  for (const s of STATUS) {
    const v = st[s.id];
    if (!(v > 0)) continue;
    const np = Math.max(1, STATUS_T.normal / (v * st.buildF * cf));
    let r = h - np * x;
    let b = 0;
    for (let k = 0; k < 4 && r > 0; k++) {
      const d = Math.min(s.swarm(st, { h, rem: r, rho: env.rho }).dmg, r);
      b += d;
      r -= d + np * x;
    }
    per[s.id] = b;
    bonus += b;
  }
  if (bonus <= 0) return 1;
  // 状态反应：两种积累同时存在才成型，按被放大的那个状态的收益 × 波及概率计入
  const pn = Math.min(1, 1.5 * (1 - Math.exp(-env.rho * Math.PI * STATUS_T.reactR * STATUS_T.reactR)));
  for (const re of REACTIONS) if (st[re.trigger] > 0 && st[re.on] > 0) bonus += re.value * (per[re.on] || 0) * pn;
  // 连环引信：状态击杀时爆炸，把积累溅到周围
  if (st.chainBoom > 0) bonus *= 1 + 0.35 * st.chainBoom * pn;
  return Math.min(3, h / Math.max(0.33 * h, h - bonus * STATUS_EFF));
}

// 对 Boss：每秒命中次数 × 每下积累 / (上限 × 平均成长倍率) = 每秒触发次数
export function statusSingle(st, Sw) {
  const cf = critFactor(st);
  const hd = perHit(st, SINGLE);
  if (!(hd > 0) || !(Sw > 0)) return Sw;
  const hits = Sw / hd;
  let add = 0;
  let amp = 0;
  const contrib = {};
  for (const s of STATUS) {
    const v = st[s.id];
    if (!(v > 0)) continue;
    const pps = capPps((hits * v * st.buildF * cf) / (STATUS_T.boss * STATUS_T.avg));
    const r = s.single(st, { pps });
    contrib[s.id] = pps * r.dmg;
    add += pps * r.dmg;
    amp += r.amp || 0;
  }
  for (const re of REACTIONS) if (st[re.trigger] > 0 && st[re.on] > 0) add += re.value * 0.5 * (contrib[re.on] || 0);
  return (Sw + add) * (1 + amp);
}

// 某密度、某小怪血量下的核心群体均伤（武器 + 异常状态 + 伙伴犬），实测校正也用它做分母
export function swarmCore(st, w, rho, h, Sw) {
  const env = swarmEnv(rho, h);
  return weaponTheory(st, w, env) * statusSwarmMul(st, env) + companionDps(st, Sw, env);
}

// 额外伤害来源（不走武器行为）：圣环、天罚、熔岩、亡者之地、报复飞弹。幽影镜的影子不计入。
export const EXTRA = {
  halo: { every: 8, R: 220, eff: 0.7, bossFrac: 0.2 },
  smite: { every: 4, n0: 3, nPer: 2, mul: 3 },
  lava: { mul: 0.8, life: 3, w: 32, move: 0.6 },
  pool: { mul: 0.5, life: 2.5, R: 34, eff: 0.4, slow: 0.5 },
  retal: { n0: 3, nPer: 3, mul: 1, hitsPerSec: 0.6 },
};
// 返回 { o: 群体额外均伤, s: 单体额外均伤（绝对值）, sFrac: 单体按比例的加成 }
export function extraDps(st, rho, h, O) {
  const E = EXTRA;
  let o = 0;
  let s = 0;
  let sFrac = 0;
  if (st.halo > 0) {
    o += (st.halo * rho * Math.PI * E.halo.R * E.halo.R * h * E.halo.eff) / E.halo.every;
    sFrac += 0.25 * st.halo; // 圣环对 Boss 是按比例掉血：按 +25% 单体均伤计（Boss 血量由 S 决定，避免自我放大）
  }
  if (st.smite > 0) {
    const n = E.smite.n0 + E.smite.nPer * (st.smite - 1);
    const x = E.smite.mul * st.dmg * st.procMul;
    o += (n * x * (h ? Math.min(1, h / x) : 1)) / E.smite.every;
    s += x / E.smite.every / 2;
  }
  if (st.lava > 0) {
    const area = st.speed * E.lava.life * E.lava.w;
    o += st.lava * E.lava.mul * st.dmg * rho * area * E.lava.move;
  }
  if (st.deathPool > 0 && h > 0) {
    const kills = O / h;
    o += st.deathPool * kills * rho * Math.PI * E.pool.R * E.pool.R * E.pool.life * E.pool.mul * st.dmg * E.pool.eff;
  }
  if (st.retal > 0) {
    const n = E.retal.n0 + E.retal.nPer * st.retal;
    o += n * E.retal.mul * st.dmg * E.retal.hitsPerSec * 0.7;
    s += n * E.retal.mul * st.dmg * E.retal.hitsPerSec * 0.2;
  }
  return { o, s, sFrac };
}

// 评估一个配装。ratio 为实测效率比（未开权重的原值）
// opts: { st, meta, ratio, ratioS, rho, mspd(怪物移速倍率) }
export function evaluate(loadout, opts = {}) {
  const st = opts.st || computeStats(loadout, { meta: opts.meta !== false });
  const w = loadout.weapon;
  const rho = opts.rho ?? R.rho;
  const Sw0 = weaponTheory(st, w, SINGLE);
  const Sw = statusSingle(st, Sw0);
  const cf0 = Math.pow(opts.ratio ?? 1, C.weight);
  const hMul = (opts.hMul ?? 1.08) * cf0;
  // 小怪血量和群体均伤互相依赖：迭代求不动点（环路增益 < 1，几次就收敛）
  let hSelf = selfH(weaponTheory(st, w, swarmEnv(rho)), hMul);
  let core = 0;
  for (let i = 0; i < 4; i++) {
    core = swarmCore(st, w, rho, hSelf, Sw0);
    const h2 = selfH(core, hMul);
    hSelf = i === 0 ? h2 : (hSelf + h2) / 2;
  }
  core = swarmCore(st, w, rho, hSelf, Sw0);
  // 双持 / 幻身：再开一份武器（85% / 60% 伤害）
  const multi = 1 + 0.85 * (st.dual || 0) + 0.6 * (st.clone || 0);
  core *= multi;
  const ex = extraDps(st, rho, hSelf, core);
  core += ex.o;
  const coreS = (Sw + companionDps(st, Sw0, SINGLE)) * multi * (1 + ex.sFrac) + ex.s;
  const cf = Math.pow(opts.ratio ?? 1, C.weight);
  const cfS = Math.pow(opts.ratioS ?? R.correctionS.prior, R.correctionS.weight);
  const sh = activeShare(loadout, st);
  const O = core * cf * (1 + sh.o);
  const S = coreS * cfS * (1 + sh.o);
  const K = defense(st, O, sh.k, opts.mspd ?? 1);
  const On = O / O_REF;
  const Sn = S / S_REF;
  const Kn = K / K_REF;
  const Dn = Math.pow(On, 0.75) * Math.pow(Math.max(1e-6, Sn), 0.25);
  return { st, O, S, K, On, Sn, Kn, Dn, P: Math.sqrt(Dn * Kn), core, coreS, Sw: Sw0, cf, cfS, hSelf };
}

// 某个改动带来的收益（战力、均伤、生存的相对变化）
// o: { ratio, ratioAfter, ratioS, rho }
export function gainOf(loadout, mutate, o = {}) {
  const ratio = o.ratio ?? 1;
  const a = evaluate(loadout, { ratio, ratioS: o.ratioS, rho: o.rho, mspd: o.mspd, hMul: o.hMul });
  const l2 = cloneLoadout(loadout);
  mutate(l2);
  const b = evaluate(l2, { ratio: o.ratioAfter ?? ratio, ratioS: o.ratioS, rho: o.rho, mspd: o.mspd, hMul: o.hMul });
  return { gain: b.P / a.P - 1, dO: b.O / a.O - 1, dS: b.S / a.S - 1, dK: b.K / a.K - 1, after: b, before: a };
}

// 实测校正
export class Correction {
  // cfg 默认为群体校正参数；prior 为样本不足时的先验比值
  constructor(cfg = C) {
    this.cfg = cfg;
    this.reset();
  }
  reset() {
    this.N = 0;
    this.D = 0;
    this.n = 0;
    this.bDmg = 0;
    this.bTh = 0;
    this.bT = 0;
    this.bEng = 0;
    this.engaged = false;
    this.lastRaw = 1;
  }
  add(dmg) {
    if (this.engaged) this.bDmg += dmg;
  }
  // engaged：作用半径内敌人数 >= engagedMin；thDps：实测密度下的理论核心均伤
  tick(dt, engaged, thDps) {
    this.engaged = engaged;
    this.bT += dt;
    if (engaged) {
      this.bEng += dt;
      this.bTh += thDps * dt;
    }
    if (this.bT >= 1) {
      if (this.bEng >= 0.6 && this.bTh > 0) {
        const k = Math.exp(-1 / this.cfg.tau);
        this.N = this.N * k + this.bDmg;
        this.D = this.D * k + this.bTh;
        this.n++;
        this.lastRaw = this.bDmg / this.bTh;
      }
      this.bT = 0;
      this.bEng = 0;
      this.bTh = 0;
      this.bDmg = 0;
    }
  }
  get raw() {
    return this.D > 0 ? this.N / this.D : 1;
  }
  // 样本不足时从 1 逐步过渡到实测值
  get ratio() {
    const c = this.cfg;
    const prior = c.prior || 1;
    if (this.n < c.minBuckets) return prior;
    const r = clamp(this.raw, c.minRatio, c.maxRatio);
    const blend = Math.min(1, (this.n - c.minBuckets + 1) / c.minBuckets);
    return Math.exp(Math.log(prior) * (1 - blend) + Math.log(r) * blend);
  }
}

// 战力增幅 → 卡牌品质
// P 里输出只占 0.375 的弹性（D^0.5 × O^0.75），所以分档线比旧版低一些
export const TIER_EDGES = [0.03, 0.06, 0.11];
export function tierOf(gain) {
  let t = 0;
  for (const e of TIER_EDGES) if (gain >= e) t++;
  return t;
}
