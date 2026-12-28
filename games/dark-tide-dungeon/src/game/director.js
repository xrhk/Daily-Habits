// 难度导演：让怪物总战力 = 玩家战力 × 追赶延迟 × (1+难度指数) × 波动 × (1-爽感窗口) × 怪潮 + 固定增长
// 并把怪物战力拆成两条“流”，与玩家评分同一套单位：
//   H  每秒刷出的怪物总血量（对标玩家群体均伤 O）
//   A  玩家被围住不躲时每秒承受的伤害（对标玩家生存折算 K），= 单次伤害 × contactRate
//
// 追赶延迟（lag）：拿到奖励后，导演先按“奖励前的玩家战力”出怪，过一段随机时间才慢慢追上。
//   提升越大，等待越久。所以每次升级、开宝箱、买到好东西后都有一段“比怪强”的时间。
import { CONFIG } from '../config.js';
import { TAU, clamp } from '../core/util.js';
import { ENEMIES, makeMutant } from '../data/enemies.js';
import { O_REF, K_REF } from './rating.js';

const D = CONFIG.director;
const LAG = CONFIG.lag;

export class Director {
  constructor(run) {
    this.run = run;
    this.rng = run.rng;
    this.d = run.diff.d;
    this.Pf = null;
    this.On = 1;
    this.Kn = 1;
    this.S = 10;
    this.frozen = false;
    this.phases = D.wave.map(() => this.rng() * TAU);
    this.reliefs = [];
    this.lags = [];
    this.surge = null;
    this.nextSurge = D.surge.from + this.rng() * (D.surge.every[1] - D.surge.every[0]);
    this.budget = 0;
    this.nextEvent = 40 + this.rng() * 20;
    this.out = { mult: 1, wave: 1, relief: 0, lag: 1, surge: 0, Pm: 1, Pp: 1, H: O_REF, A: K_REF, r: D.r0, h: O_REF / D.r0, a: K_REF / D.contactRate, creep: 0, spd: 1 };
    this.target = null;
    this.mutants = new Map();
  }

  // ev：导演视角的玩家评估（不含局外成长、含实测校正）
  setPlayer(ev) {
    if (this.frozen && this.target) return;
    this.target = { P: ev.P, On: ev.On, Kn: ev.Kn, S: ev.S };
  }

  freeze(on) {
    this.frozen = on;
  }

  // 爽感窗口：深度与时长都随机（可变奖励），收益越大越深
  addRelief(kind, gain = 0) {
    const R = CONFIG.relief[kind] || CONFIG.relief.small;
    const depth = Math.min(0.35, R.depth[0] + (R.depth[1] - R.depth[0]) * this.rng() + Math.max(0, gain) * 0.3);
    const dur = R.dur[0] + (R.dur[1] - R.dur[0]) * this.rng();
    this.reliefs.push({ depth, dur, t: 0, kind });
  }

  // 追赶延迟：gain 为这次奖励让玩家战力提升的比例（0.08 = +8%）
  addLag(kind, gain) {
    if (!(gain > 0.002)) return;
    const L = LAG[kind] || LAG.levelUp;
    const hold = Math.min(L.maxHold, L.hold[0] + (L.hold[1] - L.hold[0]) * this.rng() + L.perGain * gain);
    const ramp = L.ramp[0] + (L.ramp[1] - L.ramp[0]) * this.rng();
    this.lags.push({ f: 1 / (1 + gain), hold, ramp, t: 0, big: kind === 'boon' || kind === 'legend', kind });
  }

  lagNow() {
    let f = 1;
    let big = false;
    for (const l of this.lags) {
      let k;
      if (l.t < l.hold) k = l.f;
      else k = l.f + (1 - l.f) * Math.min(1, (l.t - l.hold) / l.ramp);
      f *= k;
      if (l.big && l.t < l.hold + l.ramp) big = true;
    }
    return Math.max(big ? LAG.floorBig : LAG.floor, f);
  }

  lagLeft() {
    let m = 0;
    for (const l of this.lags) m = Math.max(m, l.hold + l.ramp - l.t);
    return m;
  }

  reliefNow() {
    let best = 0;
    for (const r of this.reliefs) {
      const k = r.t / r.dur;
      const shape = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      best = Math.max(best, r.depth * shape);
    }
    return best;
  }

  reliefLeft() {
    let m = 0;
    for (const r of this.reliefs) m = Math.max(m, r.dur - r.t);
    return m;
  }

  // 怪物移速倍率（玩家评分同一公式，见 rating.monsterSpeedAt）
  speedAt(t) {
    return 1 + (D.speedGrow * Math.min(t, CONFIG.run.seconds)) / CONFIG.run.seconds;
  }

  update(dt, t) {
    const tg = this.target;
    if (!tg) return;
    if (this.Pf == null) {
      this.Pf = tg.P;
      this.On = tg.On;
      this.Kn = tg.Kn;
      this.S = tg.S;
    }
    const k = 1 - Math.exp(-dt / D.tauFollow);
    this.Pf += (tg.P - this.Pf) * k;
    this.On += (tg.On - this.On) * k;
    this.Kn += (tg.Kn - this.Kn) * k;
    this.S += (tg.S - this.S) * k;

    for (const r of this.reliefs) r.t += dt;
    this.reliefs = this.reliefs.filter((r) => r.t < r.dur);
    for (const l of this.lags) l.t += dt;
    this.lags = this.lags.filter((l) => l.t < l.hold + l.ramp);

    // 波动：振幅随时间放大，后期方差更大
    const grow = 1 + (D.waveGrow * Math.min(t, CONFIG.run.seconds)) / CONFIG.run.seconds;
    let wave = 1;
    D.wave.forEach((w, i) => (wave += w.amp * grow * Math.sin((TAU * t) / w.period + this.phases[i])));
    // 怪潮突袭：后期随机的短时尖峰
    let surge = 0;
    if (this.surge) {
      this.surge.t += dt;
      const s = this.surge;
      const kk = s.t / s.dur;
      surge = kk < 0.15 ? s.amp * (kk / 0.15) : kk < 0.75 ? s.amp : s.amp * Math.max(0, 1 - (kk - 0.75) / 0.25);
      if (s.t >= s.dur) this.surge = null;
    } else if (t >= this.nextSurge && !this.run.boss) {
      const S = D.surge;
      const late = Math.min(1, (t - S.from) / (CONFIG.run.seconds - S.from));
      this.surge = { t: 0, dur: S.dur[0] + (S.dur[1] - S.dur[0]) * this.rng(), amp: (S.amp[0] + (S.amp[1] - S.amp[0]) * this.rng()) * (0.6 + 0.6 * late) };
      this.nextSurge = t + S.every[0] + (S.every[1] - S.every[0]) * this.rng() * (1.2 - 0.5 * late);
      if (this.run.host.banner) this.run.host.banner('暗潮涌动', 'surge');
    }
    const relief = this.reliefNow();
    const lag = this.lagNow();
    // 隐藏压制：拿到神话后，怪物强度 ÷ dom，并且不再乘难度指数（无论什么难度，玩家都稳定比怪强 dom 倍）
    const dom = this.run.dominance || 1;
    const mult = (dom > 1 ? 1 / dom : 1 + this.d) * wave * (1 - relief) * (1 + surge);
    const creep = (D.creepPerMin * t) / 60;
    const Pm = this.Pf * lag * mult + creep;
    // β=1 时 Hn = (Pm/P) × On、An = (Pm/P) × Kn：血量流只跟群体均伤、伤害流只跟生存
    const Pp = Math.max(1e-6, this.Pf);
    const Hn = Pm * Math.pow(this.On / Pp, D.beta) * Math.pow(Pp, 1 - D.beta);
    const An = Pm * Math.pow(this.Kn / Pp, D.beta) * Math.pow(Pp, 1 - D.beta);
    const H = Hn * O_REF;
    const A = An * K_REF;
    const r = clamp(D.r0 * Math.pow(Hn, D.countExp), D.rMin, D.rMax);
    const o = this.out;
    o.mult = mult;
    o.wave = wave;
    o.relief = relief;
    o.lag = lag;
    o.surge = surge;
    o.Pm = Pm;
    o.Pp = this.Pf;
    o.creep = creep;
    o.H = H;
    o.A = A;
    o.r = r;
    o.h = H / r;
    o.a = A / D.contactRate;
    o.spd = this.speedAt(t) * ((this.run.st && this.run.st.enemySpd) || 1);
  }

  // 当前时间可出现的怪物及权重
  composition(t) {
    const list = [];
    let sw = 0;
    let shp = 0;
    let sdm = 0;
    for (const e of ENEMIES) {
      const w = e.w * clamp((t - e.from) / 60, 0, 1);
      if (w <= 0) continue;
      list.push([e, w]);
      sw += w;
      shp += w * e.hp;
      sdm += w * e.dmg;
    }
    // 每单位血量预算对应的平均伤害倍率，用来把 A 精确分配到单怪
    return { list, sw, dmgNorm: sdm / shp };
  }

  pickType(comp) {
    let x = this.rng() * comp.sw;
    for (const [e, w] of comp.list) {
      x -= w;
      if (x <= 0) return e;
    }
    return comp.list[comp.list.length - 1][0];
  }

  // 异变体：同一对组合复用同一个定义（颜色、名字稳定）
  mutantOf(a, b) {
    const key = a.id < b.id ? a.id + b.id : b.id + a.id;
    let m = this.mutants.get(key);
    if (!m) {
      m = makeMutant(a, b, this.rng);
      this.mutants.set(key, m);
    }
    return m;
  }

  mutantChance(t) {
    const M = D.mutant;
    if (t < M.from) return 0;
    return M.chance0 + (M.chance1 - M.chance0) * Math.min(1, (t - M.from) / (M.at1 - M.from));
  }

  // 按预算刷怪
  spawnTick(dt, t, world, bossAlive) {
    const o = this.out;
    const rate = o.r * (bossAlive ? 0.7 : 1);
    this.budget += rate * dt;
    const comp = this.composition(t);
    const alive = world.enemies.length;
    if (alive >= D.aliveCap) {
      this.budget = Math.min(this.budget, 2);
      return;
    }
    let guard = 0;
    let ranged = -1;
    const mc = this.mutantChance(t);
    while (this.budget > 0 && guard++ < 20) {
      let def = this.pickType(comp);
      if (mc > 0 && comp.list.length > 1 && this.rng() < mc) def = this.mutantOf(def, this.pickType(comp));
      if (def.ranged) {
        if (ranged < 0) ranged = world.enemies.filter((e) => e.alive && e.def.ranged).length;
        if (ranged >= def.ranged.maxAlive) def = comp.list[0][0];
        else ranged++;
      }
      this.budget -= def.hp;
      world.spawnEnemy(def, this.statsFor(def, comp), world.spawnPoint());
    }
    if (t >= this.nextEvent && !bossAlive) {
      this.nextEvent = t + D.eventEvery[0] + (D.eventEvery[1] - D.eventEvery[0]) * this.rng();
      this.event(t, world, comp);
    }
  }

  statsFor(def, comp) {
    const o = this.out;
    return { hp: o.h * def.hp, dmg: (o.a * def.dmg) / comp.dmgNorm };
  }

  // 特殊波次：一次性刷出未来 6 秒的预算（预算可透支，之后普通刷怪暂停补回）
  event(t, world, comp) {
    const o = this.out;
    const units = o.r * 6;
    const kinds = ['ring', 'rush', 'swarm'];
    if (t > 300) kinds.push('mutant');
    const kind = kinds[Math.floor(this.rng() * kinds.length)];
    const p = world.player;
    let spent = 0;
    if (kind === 'ring') {
      const def = ENEMIES[0];
      const n = Math.min(60, Math.max(10, Math.floor(units / def.hp)));
      const R = Math.min(world.viewW, world.viewH) * 0.62 + 40;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        world.spawnEnemy(def, this.statsFor(def, comp), { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R });
        spent += def.hp;
      }
    } else if (kind === 'rush') {
      const def = ENEMIES.find((e) => e.id === 'rat');
      const n = Math.min(50, Math.max(8, Math.floor(units / def.hp)));
      const a0 = this.rng() * TAU;
      const R = Math.hypot(world.viewW, world.viewH) / 2 + 40;
      for (let i = 0; i < n; i++) {
        const a = a0 + (this.rng() - 0.5) * 0.9;
        const rr = R + this.rng() * 120;
        world.spawnEnemy(def, this.statsFor(def, comp), { x: p.x + Math.cos(a) * rr, y: p.y + Math.sin(a) * rr });
        spent += def.hp;
      }
    } else if (kind === 'mutant') {
      // 异变潮：同一种异变体成群出现
      const def = this.mutantOf(this.pickType(comp), this.pickType(comp));
      const n = Math.min(30, Math.max(6, Math.floor(units / def.hp)));
      for (let i = 0; i < n; i++) {
        world.spawnEnemy(def, this.statsFor(def, comp), world.spawnPoint());
        spent += def.hp;
      }
      this.budget -= spent;
      world.banner && world.banner(`${def.name} 来袭`);
      return;
    } else {
      const def = ENEMIES.find((e) => e.id === 'bat');
      const n = Math.min(50, Math.max(8, Math.floor(units / def.hp)));
      for (let i = 0; i < n; i++) {
        world.spawnEnemy(def, this.statsFor(def, comp), world.spawnPoint());
        spent += def.hp;
      }
    }
    this.budget -= spent;
    world.banner && world.banner(kind === 'ring' ? '包围！' : kind === 'rush' ? '鼠潮来袭！' : '蝙蝠群！');
  }
}
