// 战斗世界：实体、移动、碰撞、伤害结算、异常状态。不依赖 DOM，浏览器和模拟器共用。
// 特效数据（粒子、数字、光环）只在 fxOn 时生成，渲染在 render/renderer.js。
import { CONFIG } from '../config.js';
import { TAU, clamp } from '../core/util.js';
import { Grid } from '../core/grid.js';
import { BEHAVIORS, COMPANION, SHARD, ARC, WAVE, updateDog, syncDogs } from './behaviors.js';
import { lsCap, EXTRA } from './rating.js';
import { STATUS, STATUS_BY_ID, STATUS_T, REACTIONS, statusCap } from '../data/status.js';

const PC = CONFIG.player;
const PERF = CONFIG.perf;
const RHO = CONFIG.rating.rho;

export class World {
  constructor(run, opts = {}) {
    this.run = run;
    this.rng = run.rng;
    this.fxOn = !!opts.fx;
    this.soundFn = opts.sound || null;
    this.time = 0;
    this.viewW = opts.viewW || 300;
    this.viewH = opts.viewH || 620;
    this.player = {
      x: 0, y: 0, r: PC.radius, hp: PC.maxHp, maxHp: PC.maxHp,
      iframes: 0, inv: 0, shield: 0, barrierCd: 4, vx: 0, vy: 0, face: 1, moving: false, hurt: 0, mx: 1, my: 0,
    };
    this.enemies = [];
    this.bullets = [];
    this.ebullets = [];
    this.pickups = [];
    this.companions = [];
    this.vortex = [];
    this.tasks = [];
    this.marks = []; // 预警标记（陨石、Boss 冲锋）
    this.arcs = []; // 电弧连线 [x1,y1,x2,y2, ...]（每 0.1 秒重算）
    this.arcLinks = []; // 连线端点对象
    this.arcT = 0;
    this.arcDmgT = 0;
    // 特效
    this.parts = [];
    this.nums = [];
    this.rings = [];
    this.bolts = [];
    this.booms = [];
    this.muzzle = null;
    this.flash = null; // 全屏闪光 { color, t, dur }
    this.grid = new Grid(40, 64);
    this.nextId = 1;
    this.ws = null;
    this.st = null;
    this.lsAvail = 0;
    this.shake = 0;
    this.berserkF = 1;
    this.magnetAll = 0;
    this.slowT = 0; // 子弹时间（真实时间秒数），由 main.js 的主循环读取
    this.slowScale = 1;
    // 新机制
    this.zones = []; // 地面区域：熔岩、亡者之地 { kind, x, y, R, life, dur, dps, slow }
    this.waves = []; // 拳套罡气
    this.bombs = []; // 爆浆怪的延时爆炸
    this.shooters = []; // 额外的开火者：双持 / 幻身 / 影子 { kind, ws, x, y, life, mul }
    this.dualWs = null;
    this.zoneT = 0;
    this.lavaT = 0;
    this.smiteT = 4;
    this.haloT = 8;
    this.halo = null;
    this.retalCd = 0;
    this.guardCd = 0;
    this.tag = null; // 当前伤害来源标签（'shadow' 不计入实测校正）
    this.npcs = []; // 地图上的事件 NPC / 物件（由 game/events.js 管理）
    this.swipes = []; // 拳套挥击特效
    this.shadowT = 6;
    this.enemySpd = 1;
    this.partCap = PERF.maxParticles;
    this.madFatigue = 0; // 癫狂疲劳（见 data/status.js 的 STATUS_T.madFatigue）
  }

  madCount() {
    let n = 0;
    for (const e of this.enemies) if (e.alive && e.madT > 0) n++;
    return n;
  }

  // 额外伤害的基准：武器的理论单体秒伤（含攻速、弹道、暴击），后期狂野效果按它成长
  unit() {
    const r = this.run.rating;
    return r ? Math.max(1, r.Sw) : 10;
  }

  setView(w, h) {
    this.viewW = w;
    this.viewH = h;
  }

  equip(weapon, st) {
    this.weapon = weapon;
    this.st = st;
    this.ws = BEHAVIORS[weapon.behavior].init(this, st);
    this.dualWs = null;
    for (const s of this.shooters) s.ws = null;
  }

  sound(name, st) {
    if (this.soundFn) this.soundFn(name, st);
  }

  slowmo(dur, scale) {
    if (!this.fxOn) return;
    const active = this.slowT > 0;
    this.slowT = Math.max(this.slowT, dur);
    this.slowScale = active ? Math.min(this.slowScale, scale) : scale;
  }

  // ------------------------------------------------------------ 查询
  nearest(x, y, maxR, exclude) {
    let best = null;
    let bd = maxR * maxR;
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bd && (!exclude || exclude.indexOf(e.id) < 0)) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  // 武器索敌：Boss / 精英的距离按 0.65 倍计算，优先攻击
  target(x, y, maxR) {
    let best = null;
    let bd = maxR * maxR;
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      let d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d > maxR * maxR) continue;
      if (e.boss || e.elite) d *= 0.42;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  // 离 (x,y) 最近、且距玩家 (px,py) 不超过 range 的敌人（猎犬用）
  nearestFrom(x, y, px, py, range) {
    let best = null;
    let bd = Infinity;
    const r2 = range * range;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if ((e.x - px) ** 2 + (e.y - py) ** 2 > r2) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  nearestN(x, y, maxR, n) {
    const r2 = maxR * maxR;
    const arr = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d <= r2) arr.push([d, e]);
    }
    arr.sort((a, b) => a[0] - b[0]);
    return arr.slice(0, n).map((a) => a[1]);
  }

  countNear(x, y, r) {
    let n = 0;
    const r2 = r * r;
    for (const e of this.enemies) if (e.alive && (e.x - x) ** 2 + (e.y - y) ** 2 <= r2) n++;
    return n;
  }

  forEnemiesInRadius(x, y, r, fn) {
    this.grid.radius(x, y, r, fn);
  }

  forEnemiesNearSeg(x, y, dx, dy, len, pad, fn) {
    const x2 = x + dx * len;
    const y2 = y + dy * len;
    this.grid.box(Math.min(x, x2) - pad, Math.min(y, y2) - pad, Math.max(x, x2) + pad, Math.max(y, y2) + pad, fn);
  }

  // ------------------------------------------------------------ 生成
  spawnPoint() {
    const p = this.player;
    const R = Math.hypot(this.viewW, this.viewH) / 2 + 30 + this.rng() * 60;
    let a;
    if (p.moving && this.rng() < 0.35) a = Math.atan2(p.my, p.mx) + (this.rng() - 0.5) * 1.6;
    else a = this.rng() * TAU;
    return { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R };
  }

  spawnEnemy(def, stats, pos, opts = {}) {
    const e = {
      id: this.nextId++,
      def,
      x: pos.x,
      y: pos.y,
      kx: 0,
      ky: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      dmg: stats.dmg,
      spd: (opts.spd || def.spd) * (0.92 + this.rng() * 0.16),
      r: opts.r || def.r,
      scale: opts.scale || 1,
      atkCd: 0,
      flash: 0,
      burnDps: 0,
      burnT: 0,
      poisonT: 0,
      poisonDps: 0,
      rotT: 0,
      rotDps: 0,
      frostT: 0,
      madT: 0,
      madCd: 0,
      sb: null, // 异常积累 { bleed: 23, ... }
      sbMul: null,
      sbT: -9,
      frz: 0,
      orbCd: 0,
      alive: true,
      seed: this.rng() * 100,
      shootCd: def.ranged ? def.ranged.cd * (0.5 + this.rng()) : 0,
      elite: !!opts.elite,
      boss: opts.boss || null,
      chest: !!opts.chest,
      xp: opts.xp || 1,
      tile: opts.tile ?? def.tile,
      name: opts.name || def.name,
      numAcc: 0,
      numT: 0,
      numCrit: false,
      spawnT: this.time,
      poisonN: 0,
      slowT: 0,
      armor: def.armor || 0,
      dashCd: def.dash ? def.dash.cd * (0.5 + this.rng()) : 0,
      dashT: 0,
      tint: opts.tint || def.tint || null,
      tile2: def.tile2 ?? null,
      npc: opts.npc || null,
      guard: opts.guard || null,
    };
    // 护甲：每下固定减伤（偏向高单发伤害），血量预先压低 25% 让总耐久和刷怪预算一致
    if (e.armor) {
      e.hp *= 0.75;
      e.maxHp = e.hp;
      e.armorFlat = e.armor * 0.15 * e.maxHp;
    }
    this.enemies.push(e);
    return e;
  }

  spawnBullet(ang, st, target) {
    if (this.bullets.length >= PERF.maxBullets) return;
    const p = this.player;
    const spd = st.pspeed;
    const fx = (this.weapon && this.weapon.fx) || {};
    this.bullets.push({
      x: p.x,
      y: p.y,
      ox: p.x,
      oy: p.y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      spd,
      life: st.range / spd,
      life0: st.range / spd,
      r: st.bulletR * Math.sqrt(st.area),
      dmg: st.dmg,
      bmul: 1,
      pierce: st.pierce,
      bounce: st.bounce,
      homing: st.homing,
      target: st.homing ? target : null,
      rt: 0,
      aoe: (st.aoe || 0) * st.area,
      knock: st.knock,
      pmul: st.pierceMul || 0.7,
      split: st.split,
      arc: st.arc > 0,
      shard: false,
      hits: [],
      color: st.color,
      kind: fx.kind || 'tracer',
      seed: this.rng() * 100,
      tag: this.tag, // 谁打出来的子弹（'shadow' 的伤害不计入评分校正）
      alive: true,
    });
    if (this.fxOn && !this.tag && p === this.player && st === this.st) this.muzzle = { a: ang, t: 0, color: st.color };
    if (st === this.st) this.aimAng = ang;
  }

  // 迸裂碎片：从命中点向前方扇形飞出，不再分裂、不穿透
  spawnShards(b, hitE) {
    const n = b.split;
    const base = Math.atan2(b.vy, b.vx);
    for (let i = 0; i < n; i++) {
      if (this.bullets.length >= PERF.maxBullets + 120) return;
      const a = base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * SHARD.spread) + (this.rng() - 0.5) * 0.25;
      this.bullets.push({
        x: hitE.x,
        y: hitE.y,
        ox: hitE.x,
        oy: hitE.y,
        vx: Math.cos(a) * SHARD.speed,
        vy: Math.sin(a) * SHARD.speed,
        spd: SHARD.speed,
        life: SHARD.range / SHARD.speed,
        life0: SHARD.range / SHARD.speed,
        r: 2,
        dmg: b.dmg * b.bmul * SHARD.mul,
        bmul: 1,
        pierce: 0,
        bounce: 0,
        homing: 0,
        target: null,
        rt: 0,
        aoe: 0,
        knock: 10,
        pmul: 1,
        split: 0,
        arc: false,
        shard: true,
        hits: [hitE.id],
        color: b.color,
        kind: 'shard',
        seed: this.rng() * 100,
        tag: b.tag,
        alive: true,
      });
    }
  }

  addPickup(kind, x, y, v = 1) {
    if (kind === 'gem') {
      let gems = 0;
      for (const k of this.pickups) if (k.kind === 'gem') gems++;
      if (gems >= PERF.maxGems) {
        // 合并：把最远的一颗并入新宝石
        let far = null;
        let fd = -1;
        const p = this.player;
        for (const k of this.pickups) {
          if (k.kind !== 'gem') continue;
          const d = (k.x - p.x) ** 2 + (k.y - p.y) ** 2;
          if (d > fd) {
            fd = d;
            far = k;
          }
        }
        if (far) {
          far.dead = true;
          v += far.v;
        }
      }
    }
    const k = { kind, x, y, v, pull: false, t: 0, vx: (this.rng() - 0.5) * 40, vy: (this.rng() - 0.5) * 40 };
    this.pickups.push(k);
    return k;
  }

  // ------------------------------------------------------------ 伤害
  // src: { kx,ky 击退方向, crit:false 不暴击, explode:false, burn:false, active:true 主动技能,
  //        noBuild:true 不积累异常, buildMul 积累倍率, skip 不积累的状态 id,
  //        shard:true 碎片（积累减半）, companion, status: 状态定义（状态触发伤害） }
  // 玩家造成的所有伤害（含爆炸、电弧、熔岩、亡者之地、天罚、癫狂爆炸）都会按伤害比例积累异常，所以状态能传播。
  // 只有状态触发本身、状态反应、癫狂敌人互殴、圣环不积累（避免无限连锁）
  hit(e, dmg, src = {}) {
    // 生命已经归零但还没来得及结算死亡（同一帧里被爆炸再次波及）：不再计伤害
    if (!e.alive || e.hp <= 0) return 0;
    const st = this.st;
    let d = dmg * this.berserkF;
    if (e.frostT > 0) d *= 1.25;
    const base = dmg; // 积累只看武器给的原始伤害（含碎片 / 穿透衰减），不受狂战、冻伤加成影响
    let crit = false;
    if (src.crit !== false && st.cc > 0 && this.rng() < st.cc) {
      d *= st.cm;
      crit = true;
    }
    if (e.armorFlat && !src.status && !src.active) {
      const red = Math.min(d * 0.75, e.armorFlat);
      d -= red;
      if (this.fxOn && red > d && this.rng() < 0.15) this.fxSpark(e.x, e.y, '#c8d0dc');
    }
    if (this.tag && !src.tag) src = { ...src, tag: this.tag };
    let dealt = Math.max(0, Math.min(d, e.hp));
    e.hp -= d;
    e.flash = 0.08;
    if (src.burn !== false && st.burn > 0 && !src.active) {
      const bd = (st.burn * d) / 2;
      if (bd > e.burnDps || e.burnT < 0.5) e.burnDps = bd;
      e.burnT = 2;
    }
    if (src.kx !== undefined && (st.knock || src.knock)) {
      const k = (src.knock || st.knock) * (e.boss ? 0.1 : e.elite ? 0.35 : 1);
      const l = Math.hypot(src.kx, src.ky) || 1;
      e.kx += (src.kx / l) * k;
      e.ky += (src.ky / l) * k;
    }
    if (e.hp > 0 && st.execute > 0 && !e.boss && e.hp < e.maxHp * st.execute) {
      dealt += e.hp;
      e.hp = 0;
      if (this.fxOn) this.fxText(e.x, e.y - 14, '斩杀', '#ff5050', 1.2);
    }
    this.afterDamage(dealt, src, e);
    if (this.fxOn) {
      if (src.status) this.fxNum(e.x + (this.rng() < 0.5 ? -12 : 12), e.y - e.r - 20, d, true, src.status.color, src.status.name);
      else if (crit && !src.quiet) {
        this.fxNum(e.x, e.y - e.r, d, true);
        // 暴击：额外的星形火花
        if (this.parts.length < this.partCap - 6) {
          for (let i = 0; i < 4; i++) {
            const an = (i / 4) * TAU + this.rng();
            this.parts.push({ x: e.x, y: e.y, vx: Math.cos(an) * 220, vy: Math.sin(an) * 220, t: 0, dur: 0.16, color: '#fff0a0', size: 2.2, kind: 'streak', drag: 9 });
          }
        }
      }
      else {
        e.numAcc += d;
        e.numCrit = e.numCrit || crit;
      }
    }
    if (src.explode !== false && !src.active && st.explode > 0 && this.rng() < st.explode) {
      this.explosion(e.x, e.y, 38 * st.area, 0.6 * st.dmg, { crit: false, explode: false, burn: false }, '#ffb347');
    }
    if (e.hp <= 0) {
      this.kill(e, src);
      if (src.refund && st.killRefund > 0 && this.ws && this.ws.cd > 0) this.ws.cd = Math.max(0.08, this.ws.cd - st.killRefund / st.rate);
    } else if (!src.noBuild && !src.active && !src.companion && !src.status) {
      this.buildStatus(e, (base / Math.max(1e-6, st.dmg)) * (crit ? st.cm : 1), (src.shard ? 0.5 : 1) * (src.buildMul ?? 1), src.skip);
    }
    return dealt;
  }

  // 直接往积累条里加“上限的 frac 倍”（状态反应、连环引信用），满了照常触发
  addBuild(e, id, frac) {
    if (!e.alive) return;
    const s = STATUS_BY_ID[id];
    if (!s) return;
    if (!e.sb) e.sb = {};
    e.sbT = this.time;
    const cap = statusCap(e, id);
    const cur = (e.sb[id] || 0) + cap * frac;
    if (cur >= cap && this.time - ((e.sbLast && e.sbLast[id]) ?? -99) >= STATUS_T.minGap) {
      e.sb[id] = 0;
      if (!e.sbLast) e.sbLast = {};
      e.sbLast[id] = this.time;
      this.procStatus(s, e);
    } else e.sb[id] = Math.min(cap, cur);
  }

  // 触发一次状态：先检查状态反应（目标身上已有的状态），再执行状态本身的效果
  procStatus(s, e) {
    const st = this.st;
    this.run.onStatus(s, e);
    for (const re of REACTIONS) {
      if (re.trigger !== s.id || !re.test(e)) continue;
      const near = [];
      const R = STATUS_T.reactR * Math.sqrt(st.area);
      this.grid.radius(e.x, e.y, R + 12, (o) => {
        if (o !== e && o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= R * R) near.push(o);
      });
      re.apply(this, e, st, near);
      if (this.fxOn) {
        this.fxRing(e.x, e.y, R, re.color, 0.45, 3);
        this.fxBurst(e.x, e.y, null, 14, 220, re.color);
        this.fxText(e.x, e.y - e.r - 26, re.name, re.color, 1.25);
      }
      this.run.onReaction(re);
    }
    s.proc(this, e, st);
  }

  // 异常积累：每次命中按“本次伤害 / 武器伤害”加积累，积满触发并清零
  buildStatus(e, ratio, mul, skip) {
    const st = this.st;
    ratio = Math.min(ratio, 3); // 天罚、熔岩这类按秒伤成长的伤害，单下积累最多按 3 倍武器伤害算
    for (let i = 0; i < STATUS.length; i++) {
      const s = STATUS[i];
      const v = st[s.id];
      if (!(v > 0) || s.id === skip) continue;
      if (!e.sb) e.sb = {};
      e.sbT = this.time;
      const cap = statusCap(e, s.id);
      const cur = Math.min(cap, (e.sb[s.id] || 0) + v * st.buildF * ratio * mul);
      // 同一敌人同一状态两次触发至少间隔 STATUS_T.minGap 秒（积满后先停在满格）
      if (cur >= cap && this.time - ((e.sbLast && e.sbLast[s.id]) ?? -99) >= STATUS_T.minGap) {
        e.sb[s.id] = 0;
        if (!e.sbLast) e.sbLast = {};
        e.sbLast[s.id] = this.time;
        if (e.boss || e.elite) {
          if (!e.sbMul) e.sbMul = {};
          e.sbMul[s.id] = Math.min(STATUS_T.cap, (e.sbMul[s.id] || 1) + STATUS_T.grow);
        }
        this.procStatus(s, e);
        if (!e.alive) return;
      } else e.sb[s.id] = cur;
    }
  }

  // 状态触发造成的伤害（不暴击、不再积累）
  statusHit(e, dmg, s) {
    this.hit(e, dmg, { crit: false, explode: false, burn: false, noBuild: true, status: s });
    this.fxProc(e, s);
  }

  afterDamage(dealt, src, e) {
    if (this.tag && !src.tag) src = { ...src, tag: this.tag };
    this.run.onDealt(dealt, src, e);
    const st = this.st;
    if (st.ls > 0 && dealt > 0 && st.healMul > 0) {
      const heal = Math.min(st.ls * dealt, this.lsAvail);
      if (heal > 0) {
        this.lsAvail -= heal;
        this.healPlayer(heal, true);
        if (this.fxOn && st.lsCapMul > 1.5 && this.rng() < 0.08 && e) this.fxDrain(e.x, e.y);
      }
    }
  }

  explosion(x, y, R, dmg, src, color) {
    this.grid.radius(x, y, R + 14, (en) => {
      const rr = R + en.r * 0.5;
      if ((en.x - x) ** 2 + (en.y - y) ** 2 <= rr * rr) this.hit(en, dmg, { ...src, kx: en.x - x, ky: en.y - y });
    });
    if (this.fxOn) this.fxBoom(x, y, R, color || '#ffb347');
  }

  kill(e, src = {}) {
    if (!e.alive) return;
    e.alive = false;
    if (this.fxOn) {
      this.flushNum(e);
      this.fxDeath(e);
    }
    const st = this.st;
    // 分裂：死后裂成几只小的（血量为本体的一部分，不额外占预算）
    if (e.def.split && !e.isChild && !e.npc) {
      const S = e.def.split;
      for (let i = 0; i < S.n; i++) {
        const a = this.rng() * TAU;
        const c = this.spawnEnemy(e.def, { hp: e.maxHp * S.frac, dmg: e.dmg * 0.7 }, { x: e.x + Math.cos(a) * 10, y: e.y + Math.sin(a) * 10 }, { r: e.r * 0.7, tint: e.tint });
        c.isChild = true;
        c.kx = Math.cos(a) * 120;
        c.ky = Math.sin(a) * 120;
      }
    }
    // 爆浆怪：死后短暂延时在原地爆炸，伤害玩家（给玩家躲开的时间）
    if (e.def.bomber) this.bombs.push({ x: e.x, y: e.y, t: 0, fuse: e.def.bomber.fuse, r: e.def.bomber.r, dmg: e.dmg * e.def.bomber.mul });
    // 亡者之地
    if (st.deathPool > 0 && this.zones.length < 70) {
      const E = EXTRA.pool;
      this.zones.push({ kind: 'pool', x: e.x, y: e.y, R: E.R * Math.sqrt(st.area) * (1 + 0.25 * (st.deathPool - 1)), t: 0, dur: E.life, dps: E.mul * st.dmg * st.deathPool, slow: E.slow });
    }
    // 连环引信：被异常状态（或带状态）击杀时爆炸，把身上的状态积累溅到周围
    if (st.chainBoom > 0 && (src.status || src.dot || e.poisonT > 0 || e.rotT > 0 || e.frostT > 0 || e.madT > 0)) {
      const R = 60 * Math.sqrt(st.area);
      const ids = [];
      if (e.poisonT > 0) ids.push('poison');
      if (e.rotT > 0) ids.push('rot');
      if (e.frostT > 0) ids.push('frost');
      if (e.madT > 0) ids.push('madness');
      if (src.status) ids.push(src.status.id);
      if (!ids.length) for (const s0 of STATUS) if (st[s0.id] > 0) ids.push(s0.id);
      const frac = 0.35 * st.chainBoom;
      this.grid.radius(e.x, e.y, R + 12, (o) => {
        if (o === e || !o.alive || (o.x - e.x) ** 2 + (o.y - e.y) ** 2 > R * R) return;
        for (const id of ids) this.addBuild(o, id, frac);
      });
      if (this.fxOn) this.fxBoom(e.x, e.y, R, src.status ? src.status.color : '#ffe08a');
    }
    // 腐蚀传染：死亡时传给附近 2 个敌人
    if (e.rotT > 0) {
      let n = 0;
      this.grid.radius(e.x, e.y, 70, (o) => {
        if (n >= 2 || o === e || !o.alive || o.rotT > 0) return;
        if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > 70 * 70) return;
        o.rotT = 6;
        o.rotDps = e.rotDps;
        n++;
        if (this.fxOn) this.fxBolt([e.x, e.y, o.x, o.y], '#ff8a3d', 0.25);
      });
    }
    this.run.onKill(e);
  }

  healPlayer(v, quiet, force) {
    const p = this.player;
    if (!force && this.st && this.st.healMul <= 0) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + v * (force ? 1 : this.st ? this.st.healMul : 1));
    if (this.fxOn && !quiet && p.hp - before >= 1) this.fxText(p.x, p.y - 22, '+' + Math.round(p.hp - before), '#6dff8a', 1.1);
  }

  damagePlayer(amount, src) {
    const p = this.player;
    if (p.inv > 0 || p.iframes > 0 || this.run.over) return;
    amount *= this.st.dmgTaken;
    // 单次伤害上限：普通怪一下最多打掉 40% 最大生命（Boss 不受限），后期一两次失误很痛但不会被秒
    if (!(src && src.boss)) amount = Math.min(amount, p.maxHp * 0.4);
    // 报复之刺：受到伤害（含护盾挡下的）时射出追踪飞弹
    if (this.st.retal > 0 && this.retalCd <= 0) {
      this.retalCd = 0.5;
      this.fireRetal();
    }
    if (p.shield > 0) {
      const s = Math.min(p.shield, amount);
      p.shield -= s;
      amount -= s;
      if (this.fxOn) this.fxRing(p.x, p.y, 18, '#7fd8ff', 0.2);
    }
    p.iframes = PC.iframes;
    if (amount <= 0) return;
    // 守护之心：生命掉到 30% 以下时立刻生成护盾
    if (this.st.guard > 0 && this.guardCd <= 0 && p.hp - amount < p.maxHp * 0.3) {
      this.guardCd = 30 / this.st.guard;
      p.shield = Math.max(p.shield, 0.4 * p.maxHp);
      const s = Math.min(p.shield, amount);
      p.shield -= s;
      amount -= s;
      if (this.fxOn) {
        this.fxRing(p.x, p.y, 40, '#9fe8ff', 0.5, 4);
        this.fxText(p.x, p.y - 30, '守护', '#9fe8ff', 1.3);
      }
      this.sound('shield');
      if (amount <= 0) return;
    }
    // 绝境保护：致命一击时由单局流程决定是否“死里逃生”
    if (p.hp - amount <= 0 && this.run.onLethal(amount, src)) return;
    p.hp -= amount;
    p.hurt = 0.25;
    this.shake = Math.min(8, this.shake + 3);
    this.sound('hurt');
    this.run.onHurt(amount, src);
    if (p.hp <= 0) {
      p.hp = 0;
      this.run.onDeath(src);
    }
  }

  fireRetal() {
    const p = this.player;
    const st = this.st;
    const E = EXTRA.retal;
    const n = E.n0 + E.nPer * st.retal;
    for (let i = 0; i < n; i++) {
      if (this.bullets.length >= PERF.maxBullets + 60) break;
      const a = (i / n) * TAU + this.rng() * 0.3;
      const spd = 300;
      this.bullets.push({
        x: p.x, y: p.y, ox: p.x, oy: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, spd, life: 1.2, life0: 1.2,
        r: 3, dmg: st.dmg * E.mul, bmul: 1, pierce: 0, bounce: 0, homing: 2, target: null, rt: 0.08, aoe: 0, knock: 30,
        pmul: 1, split: 0, arc: false, shard: false, retal: true, hits: [], color: '#ff9ad8', kind: 'missile', seed: this.rng() * 100, alive: true,
      });
    }
    if (this.fxOn) this.fxRing(p.x, p.y, 30, '#ff9ad8', 0.3, 3);
    this.sound('zap');
  }

  // 升级 / 获得强力奖励时的金色爆发：推开身边的敌人，给一点喘息
  levelBurst(big = false) {
    const p = this.player;
    this.shockwave(big ? 150 : 90, big ? 380 : 220, 0);
    if (this.fxOn) {
      this.fxBurst(p.x, p.y, null, big ? 40 : 20, big ? 320 : 220, '#ffd76a');
      this.flash = { color: '#ffd76a', t: 0, dur: big ? 0.5 : 0.3, radial: true };
    }
  }

  // 冲击波：推开周围敌人（绝境逢生、升级时使用）
  shockwave(R, force, dmgFrac = 0) {
    const p = this.player;
    this.grid.radius(p.x, p.y, R + 14, (en) => {
      const dx = en.x - p.x;
      const dy = en.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > R) return;
      const k = force * (1 - d / R * 0.5) * (en.boss ? 0.15 : en.elite ? 0.4 : 1);
      en.kx += (dx / d) * k;
      en.ky += (dy / d) * k;
      if (dmgFrac > 0 && !en.boss && !en.elite) this.hit(en, en.maxHp * dmgFrac, { active: true, crit: false, explode: false, burn: false, quiet: true });
    });
    for (const b of this.ebullets) {
      if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < R * R) b.alive = false;
    }
    if (this.fxOn) {
      this.fxRing(p.x, p.y, R, '#ffe9a8', 0.5, 5);
      this.fxRing(p.x, p.y, R * 0.7, '#ffffff', 0.35, 3);
    }
  }

  // ------------------------------------------------------------ 主动道具
  castActive(def, O) {
    const p = this.player;
    const S = { active: true, crit: false, explode: false, burn: false };
    switch (def.id) {
      case 'storm': {
        const per = (def.burst * O) / (10 * (1 + RHO * Math.PI * 40 * 40));
        for (let i = 0; i < 10; i++) {
          this.tasks.push({
            t: this.time + i * 0.15,
            fn: () => {
              const pool = this.enemies.filter((e) => e.alive && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 260 * 260);
              const t = pool.length ? pool[Math.floor(this.rng() * pool.length)] : null;
              const x = t ? t.x : p.x + (this.rng() - 0.5) * 300;
              const y = t ? t.y : p.y + (this.rng() - 0.5) * 300;
              if (this.fxOn) this.fxBolt([x + (this.rng() - 0.5) * 30, y - 240, x, y], '#bfe8ff', 0.3, 5);
              this.explosion(x, y, 40, per, S, '#bfe8ff');
              this.sound('zap');
            },
          });
        }
        break;
      }
      case 'meteor': {
        const per = (def.burst * O) / (3 * (1 + RHO * Math.PI * 75 * 75));
        for (let i = 0; i < 3; i++) {
          const c = this.densest(260) || { x: p.x + (this.rng() - 0.5) * 200, y: p.y + (this.rng() - 0.5) * 200 };
          const x = c.x + (this.rng() - 0.5) * 30;
          const y = c.y + (this.rng() - 0.5) * 30;
          this.marks.push({ x, y, r: 75, t: 0, dur: 0.7 + i * 0.2, color: '#ff7040' });
          this.tasks.push({
            t: this.time + 0.7 + i * 0.2,
            fn: () => {
              this.explosion(x, y, 75, per, S, '#ff7040');
              this.shake = Math.min(12, this.shake + 6);
              this.sound('boom');
              if (this.fxOn) this.fxBurst(x, y, 'fire', 26, 200);
            },
          });
        }
        break;
      }
      case 'frenzy':
        this.run.addBuff('frenzy', [{ s: 'rate', pct: 1 }], 5);
        if (this.fxOn) this.fxRing(p.x, p.y, 36, '#ffd36b', 0.4, 3);
        break;
      case 'blackhole': {
        const c = this.densest(200) || { x: p.x + p.mx * 80, y: p.y + p.my * 80 };
        const per = (def.burst * O) / (RHO * Math.PI * 170 * 170);
        this.vortex.push({ x: c.x, y: c.y, t: 0, dur: 2.5, R: 170 });
        this.tasks.push({
          t: this.time + 2.5,
          fn: () => {
            this.explosion(c.x, c.y, 90, per, S, '#b070ff');
            this.shake = Math.min(12, this.shake + 6);
            this.sound('boom');
          },
        });
        break;
      }
      case 'nova': {
        this.grid.radius(p.x, p.y, 160, (en) => {
          if ((en.x - p.x) ** 2 + (en.y - p.y) ** 2 > 150 * 150) return;
          en.frz = en.boss ? 1 : 3;
          this.hit(en, 0.05 * O, S);
        });
        if (this.fxOn) {
          this.fxRing(p.x, p.y, 150, '#9fe8ff', 0.5, 4);
          this.fxBurst(p.x, p.y, 'ice', 30, 260);
        }
        this.sound('freeze');
        break;
      }
      case 'aegis':
        p.inv = Math.max(p.inv, 3);
        this.sound('shield');
        break;
      case 'heal':
        this.healPlayer(p.maxHp * 0.35);
        if (this.fxOn) this.fxRing(p.x, p.y, 40, '#6dff8a', 0.5, 3);
        this.sound('heal');
        break;
      case 'blink': {
        let dx = p.mx;
        let dy = p.my;
        if (!p.moving) {
          const n = this.nearest(p.x, p.y, 300);
          if (n) {
            dx = p.x - n.x;
            dy = p.y - n.y;
            const l = Math.hypot(dx, dy) || 1;
            dx /= l;
            dy /= l;
          }
        }
        if (this.fxOn) this.fxBurst(p.x, p.y, 'blink', 14);
        p.x += dx * 110;
        p.y += dy * 110;
        p.inv = Math.max(p.inv, 0.4);
        if (this.fxOn) this.fxRing(p.x, p.y, 24, '#ffffff', 0.25);
        this.sound('blink');
        break;
      }
    }
  }

  densest(range) {
    const p = this.player;
    let best = null;
    let bn = 0;
    const r2 = range * range;
    const pool = this.enemies;
    for (let i = 0; i < 18 && pool.length; i++) {
      const e = pool[Math.floor(this.rng() * pool.length)];
      if (!e.alive || (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > r2) continue;
      let n = 0;
      this.grid.radius(e.x, e.y, 70, () => n++);
      if (n > bn) {
        bn = n;
        best = e;
      }
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  // ------------------------------------------------------------ 主循环
  update(dt, input) {
    this.time += dt;
    const p = this.player;
    const st = this.st;
    this.enemySpd = (this.run.director && this.run.director.out.spd) || 1;

    // 玩家
    const ix = input.x;
    const iy = input.y;
    const im = Math.hypot(ix, iy);
    p.moving = im > 0.05;
    if (p.moving) {
      const k = Math.min(1, im);
      p.vx = (ix / im) * st.speed * k;
      p.vy = (iy / im) * st.speed * k;
      p.mx = ix / im;
      p.my = iy / im;
      if (Math.abs(ix) > 0.1) p.face = ix < 0 ? -1 : 1;
    } else {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.iframes = Math.max(0, p.iframes - dt);
    p.inv = Math.max(0, p.inv - dt);
    p.hurt = Math.max(0, p.hurt - dt);
    this.retalCd -= dt;
    this.guardCd -= dt;
    if (this.madFatigue > 0) this.madFatigue = Math.max(0, this.madFatigue - dt / STATUS_T.madRecover);
    if (st.regen > 0 && p.hp > 0 && st.healMul > 0) p.hp = Math.min(p.maxHp, p.hp + st.regen * st.healMul * dt);
    else if (st.regen < 0 && p.hp > 1) p.hp = Math.max(1, p.hp + st.regen * dt);
    // 瘟神契约：持续流失生命（不会致死）
    if (st.drain > 0 && p.hp > 1) p.hp = Math.max(1, p.hp - st.drain * p.maxHp * dt);
    const cap = lsCap(st);
    this.lsAvail = Math.min(cap, this.lsAvail + cap * dt);
    if (st.barrier > 0) {
      p.barrierCd -= dt;
      if (p.barrierCd <= 0) {
        p.barrierCd = 12 / st.barrier;
        p.shield = 0.15 * p.maxHp;
      }
    }
    this.berserkF = 1 + st.berserk * (1 - p.hp / p.maxHp);

    this.grid.build(this.enemies, p.x, p.y);

    // 定时任务
    if (this.tasks.length) {
      const due = this.tasks.filter((t) => t.t <= this.time);
      if (due.length) {
        this.tasks = this.tasks.filter((t) => t.t > this.time);
        for (const t of due) t.fn();
      }
    }

    // 武器与伙伴
    const beh = BEHAVIORS[this.weapon.behavior];
    beh.update(this, this.ws, st, dt);
    // 双持：同一把武器再开一份（85% 伤害，射击角度略有偏移）
    if (st.dual > 0) {
      if (!this.dualWs) {
        this.dualWs = beh.init(this, st);
        // 副手错开半拍开火；飞斧错开半个间隔
        if (typeof this.dualWs.cd === 'number') this.dualWs.cd += 0.5 / Math.max(0.5, st.rate);
        if (typeof this.dualWs.ang === 'number') this.dualWs.ang = Math.PI / Math.max(1, st.proj);
      }
      if (!this.dualSt || this.dualSt.src !== st) this.dualSt = { ...st, dmg: st.dmg * 0.85, aimOff: 0.18, src: st };
      beh.update(this, this.dualWs, this.dualSt, dt);
    }
    this.updateShooters(dt, beh, st);
    // 所有武器实例（主手、副手、幻身、影子），渲染器按这个列表画激光 / 火焰 / 飞斧 / 猎犬
    const inst = this.inst || (this.inst = []);
    inst.length = 0;
    inst.push({ ws: this.ws, st, alpha: 1, kind: 'main' });
    if (st.dual > 0 && this.dualWs) inst.push({ ws: this.dualWs, st: this.dualSt, alpha: 1, kind: 'dual' });
    for (const s of this.shooters) if (s.ws && s.life > 0) inst.push({ ws: s.ws, st: s.st, alpha: s.kind === 'shadow' ? Math.min(1, s.life / 0.4) * 0.85 : 0.75, kind: s.kind });
    this.updateExtras(dt, st);
    if (st.dogs > 0 || this.companions.length) {
      syncDogs(this, this.companions, st.dogs);
      const S = this.run.rating ? this.run.rating.Sw : 10;
      const o = {
        range: COMPANION.range,
        speed: COMPANION.speed,
        rate: COMPANION.rate,
        dmg: (COMPANION.share * S) / (COMPANION.rate * COMPANION.uptime),
        cleave: COMPANION.cleave,
        crit: false,
        companion: true,
      };
      for (const d of this.companions) updateDog(this, d, dt, o);
    }

    this.updateBullets(dt);
    this.updateWaves(dt);
    this.updateArcs(dt);
    this.updateZones(dt);
    this.updateEnemies(dt);
    this.updateEnemyBullets(dt);
    this.updatePickups(dt);
    this.updateVortex(dt);
    if (this.fxOn) this.updateFx(dt);

    // 清理
    if (this.enemies.some((e) => !e.alive)) this.enemies = this.enemies.filter((e) => e.alive);
    if (this.bullets.some((b) => !b.alive)) this.bullets = this.bullets.filter((b) => b.alive);
    if (this.pickups.some((k) => k.dead)) this.pickups = this.pickups.filter((k) => !k.dead);
  }

  updateBullets(dt) {
    const g = this.grid;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      if (b.homing) {
        b.rt -= dt;
        if ((!b.target || !b.target.alive) && b.rt <= 0) {
          b.rt = 0.1;
          b.target = this.nearest(b.x, b.y, 280, b.hits);
        }
        if (b.target && b.target.alive) {
          const want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let d = want - cur;
          while (d > Math.PI) d -= TAU;
          while (d < -Math.PI) d += TAU;
          const turn = (b.homing >= 2 ? 11 : 7) * dt;
          const na = cur + clamp(d, -turn, turn);
          b.vx = Math.cos(na) * b.spd;
          b.vy = Math.sin(na) * b.spd;
          b.life = Math.max(b.life, 0.15);
        }
      }
      const sx = b.x;
      const sy = b.y;
      const mx = b.vx * dt;
      const my = b.vy * dt;
      b.x += mx;
      b.y += my;
      b.life -= dt;
      // 碰撞：线段扫掠，防止高速子弹穿模
      let hitE = null;
      let bestT = 2;
      const rr = b.r + 14;
      const ml2 = mx * mx + my * my || 1;
      const gx0 = Math.max(0, Math.floor((Math.min(sx, b.x) - rr - g.ox) / g.cs));
      const gy0 = Math.max(0, Math.floor((Math.min(sy, b.y) - rr - g.oy) / g.cs));
      const gx1 = Math.min(g.n - 1, Math.floor((Math.max(sx, b.x) + rr - g.ox) / g.cs));
      const gy1 = Math.min(g.n - 1, Math.floor((Math.max(sy, b.y) + rr - g.oy) / g.cs));
      for (let gy = gy0; gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let i = g.head[gy * g.n + gx]; i !== -1; i = g.next[i]) {
            const e = g.list[i];
            if (!e.alive) continue;
            let t = ((e.x - sx) * mx + (e.y - sy) * my) / ml2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = sx + mx * t - e.x;
            const qy = sy + my * t - e.y;
            const r = e.r + b.r;
            if (qx * qx + qy * qy > r * r || t >= bestT) continue;
            if (b.hits.indexOf(e.id) >= 0) continue;
            hitE = e;
            bestT = t;
          }
        }
      }
      if (!hitE) {
        if (b.life <= 0) b.alive = false;
        continue;
      }
      b.x = sx + mx * bestT;
      b.y = sy + my * bestT;
      const first = b.hits.length === 0;
      b.hits.push(hitE.id);
      const dmg = b.dmg * b.bmul;
      if (b.aoe > 0) {
        const R = b.aoe;
        this.grid.radius(hitE.x, hitE.y, R + 14, (en) => {
          const r2 = R + en.r * 0.5;
          if ((en.x - hitE.x) ** 2 + (en.y - hitE.y) ** 2 <= r2 * r2) this.hit(en, dmg, { kx: en.x - hitE.x, ky: en.y - hitE.y, quiet: en !== hitE, tag: b.tag });
        });
        if (this.fxOn) this.fxBoom(hitE.x, hitE.y, R, b.color);
        this.sound('pop');
      } else {
        this.hit(hitE, dmg, { kx: b.vx, ky: b.vy, refund: !b.tag, shard: b.shard, tag: b.tag });
      }
      if (this.fxOn) this.fxHit(hitE.x, hitE.y, b.vx, b.vy, b.color, b.shard ? 2 : 4);
      if (first && b.split > 0 && !b.shard) this.spawnShards(b, hitE);
      if (b.pierce > 0) {
        b.pierce--;
        b.bmul *= b.pmul;
        if (b.homing) b.target = null;
        continue;
      }
      if (b.bounce > 0) {
        const n = this.nearest(hitE.x, hitE.y, 110, b.hits);
        if (n) {
          b.bounce--;
          b.bmul *= 0.5;
          const a = Math.atan2(n.y - hitE.y, n.x - hitE.x);
          b.x = hitE.x;
          b.y = hitE.y;
          b.vx = Math.cos(a) * b.spd;
          b.vy = Math.sin(a) * b.spd;
          b.life = Math.max(b.life, 130 / b.spd);
          b.target = b.homing ? n : null;
          continue;
        }
      }
      b.alive = false;
    }
  }

  // ------------------------------------------------------------ 额外开火者：幻身（计入评分）/ 影子（不计入）
  // 做法：临时把玩家坐标换成开火者的坐标，调用同一个武器行为，再换回来。
  updateShooters(dt, beh, st) {
    const p = this.player;
    // 幻身
    const want = st.clone || 0;
    let n = 0;
    for (const s of this.shooters) if (s.kind === 'clone') n++;
    while (n < want) {
      this.shooters.push({ kind: 'clone', ws: null, x: p.x, y: p.y, mul: 0.6, idx: n, life: Infinity });
      n++;
    }
    // 幽影镜：每 9 秒召唤影子，持续 3.5 秒
    if (st.shadow > 0) {
      this.shadowT -= dt;
      if (this.shadowT <= 0) {
        this.shadowT = 9;
        for (let i = 0; i < st.shadow; i++) {
          const a = this.rng() * TAU;
          this.shooters.push({ kind: 'shadow', ws: null, x: p.x + Math.cos(a) * 30, y: p.y + Math.sin(a) * 30, mul: 1, idx: i, life: 3.5, life0: 3.5, a });
        }
        if (this.fxOn) {
          this.fxRing(p.x, p.y, 50, '#8a6aff', 0.4, 3);
          this.fxBurst(p.x, p.y, null, 16, 180, '#8a6aff');
        }
        this.sound('blink');
      }
    }
    if (!this.shooters.length) return;
    const ox = p.x;
    const oy = p.y;
    for (const s of this.shooters) {
      s.life -= dt;
      if (s.life <= 0) continue;
      let tx;
      let ty;
      if (s.kind === 'clone') {
        const a = Math.atan2(-p.my, -p.mx) + (s.idx - (want - 1) / 2) * 0.9;
        tx = ox + Math.cos(a) * 34;
        ty = oy + Math.sin(a) * 34;
      } else {
        s.a += dt * 1.6;
        tx = ox + Math.cos(s.a + s.idx * 2) * 46;
        ty = oy + Math.sin(s.a + s.idx * 2) * 46;
      }
      const k = Math.min(1, dt * 7);
      s.x += (tx - s.x) * k;
      s.y += (ty - s.y) * k;
      if (!s.ws) s.ws = beh.init(this, st);
      if (!s.st || s.st.src !== st) s.st = { ...st, dmg: st.dmg * s.mul, src: st };
      p.x = s.x;
      p.y = s.y;
      this.tag = s.kind === 'shadow' ? 'shadow' : null;
      beh.update(this, s.ws, s.st, dt);
      p.x = ox;
      p.y = oy;
      this.tag = null;
    }
    // 幻身数量减少时移除多余的
    let keep = want;
    this.shooters = this.shooters.filter((s) => {
      if (s.life <= 0) return false;
      if (s.kind === 'clone') return keep-- > 0;
      return true;
    });
  }

  // ------------------------------------------------------------ 后期狂野效果：熔岩、天罚、圣环、爆浆怪的延时爆炸
  updateExtras(dt, st) {
    const p = this.player;
    const U = this.unit();
    const EX = { extra: true, crit: false, explode: false, burn: false, quiet: true };
    if (st.lava > 0 && p.moving) {
      this.lavaT -= dt;
      if (this.lavaT <= 0 && this.zones.length < 110) {
        this.lavaT = 0.1;
        this.zones.push({ kind: 'lava', x: p.x - p.mx * 8, y: p.y - p.my * 8, R: 15 * Math.sqrt(st.area), t: 0, dur: EXTRA.lava.life, dps: EXTRA.lava.mul * U * st.lava, seed: this.rng() * 10 });
      }
    }
    if (st.smite > 0) {
      this.smiteT -= dt;
      if (this.smiteT <= 0) {
        this.smiteT = EXTRA.smite.every;
        const n = EXTRA.smite.n0 + EXTRA.smite.nPer * (st.smite - 1);
        const pool = this.enemies.filter((e) => e.alive && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 300 * 300);
        pool.sort((a, b) => (b.boss || b.elite ? 1 : 0) - (a.boss || a.elite ? 1 : 0));
        const big = pool.filter((e) => e.boss || e.elite);
        const picks = big.slice(0, 1);
        while (picks.length < n && pool.length) {
          const e = pool[Math.floor(this.rng() * pool.length)];
          if (!picks.includes(e)) picks.push(e);
          if (picks.length >= pool.length) break;
        }
        for (const e of picks) {
          this.hit(e, EXTRA.smite.mul * U, { ...EX, quiet: false });
          if (this.fxOn) {
            this.fxBolt([e.x + (this.rng() - 0.5) * 30, e.y - 260, e.x, e.y], '#cfeeff', 0.28, 6);
            this.fxBoom(e.x, e.y, 26, '#cfeeff');
          }
        }
        if (picks.length) {
          this.shake = Math.min(10, this.shake + 2);
          this.sound('zap');
        }
      }
    }
    if (st.halo > 0) {
      this.haloT -= dt;
      if (this.haloT <= 0) {
        this.haloT = EXTRA.halo.every / st.halo;
        this.halo = { t: 0, dur: 0.75, R: EXTRA.halo.R, hit: new Set() };
        this.sound('shield');
      }
    }
    if (this.halo) {
      const h = this.halo;
      h.t += dt;
      const r = h.R * Math.min(1, h.t / h.dur);
      this.grid.radius(p.x, p.y, r + 14, (en) => {
        if (h.hit.has(en.id)) return;
        if ((en.x - p.x) ** 2 + (en.y - p.y) ** 2 > r * r) return;
        h.hit.add(en.id);
        const HX = { ...EX, noBuild: true };
        if (en.boss) this.hit(en, en.maxHp * EXTRA.halo.bossFrac, { ...HX, quiet: false });
        else if (en.elite) this.hit(en, en.maxHp * 0.25, { ...HX, quiet: false });
        else this.hit(en, en.hp + 1, HX);
      });
      for (const b of this.ebullets) if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < r * r) b.alive = false;
      if (h.t >= h.dur) this.halo = null;
    }
    if (this.bombs.length) {
      for (const b of this.bombs) {
        b.t += dt;
        if (b.t >= b.fuse) {
          b.done = true;
          if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r + p.r) ** 2) this.damagePlayer(b.dmg, { bomb: true });
          if (this.fxOn) {
            this.fxBoom(b.x, b.y, b.r, '#ff6a3a');
            this.fxBurst(b.x, b.y, 'fire', 10, 160);
          }
          this.sound('pop');
        }
      }
      this.bombs = this.bombs.filter((b) => !b.done);
    }
  }

  // 地面区域：每 0.25 秒结算一次，同一种区域每个敌人每次只吃一下（重叠不叠加）
  updateZones(dt) {
    if (!this.zones.length) return;
    for (const z of this.zones) z.t += dt;
    this.zoneT -= dt;
    if (this.zoneT <= 0) {
      this.zoneT = 0.25;
      const done = { lava: new Set(), pool: new Set() };
      const EX = { extra: true, crit: false, explode: false, burn: false, quiet: true };
      for (const z of this.zones) {
        const set = done[z.kind];
        this.grid.radius(z.x, z.y, z.R + 14, (en) => {
          if (set.has(en.id)) return;
          const rr = z.R + en.r * 0.5;
          if ((en.x - z.x) ** 2 + (en.y - z.y) ** 2 > rr * rr) return;
          set.add(en.id);
          this.hit(en, z.dps * 0.25, EX);
          if (z.slow) en.slowT = 0.4;
        });
      }
    }
    this.zones = this.zones.filter((z) => z.t < z.dur);
  }

  // ------------------------------------------------------------ 拳套罡气：向前推进的冲击波，命中后向附近敌人再传一次
  spawnWave(x, y, ang, dmg, gen, scale) {
    if (this.waves.length > 90) return;
    const spd = 380;
    this.waves.push({ x, y, ang, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, t: 0, life: (WAVE.len * scale) / spd, dmg, gen, w: WAVE.w * scale, hits: new Set(), spawned: 0, scale, tag: this.tag });
  }

  updateWaves(dt) {
    if (!this.waves.length) return;
    const add = [];
    for (const w of this.waves) {
      w.t += dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      const R = w.w / 2;
      this.grid.radius(w.x, w.y, R + 14, (en) => {
        if (w.hits.has(en.id)) return;
        if ((en.x - w.x) ** 2 + (en.y - w.y) ** 2 > (R + en.r) ** 2) return;
        w.hits.add(en.id);
        this.hit(en, w.dmg, { kx: w.vx, ky: w.vy, knock: 40, quiet: w.gen < 1, tag: w.tag });
        if (w.gen > 0 && w.spawned < WAVE.spreadN) {
          const near = this.nearestN(en.x, en.y, WAVE.spread, WAVE.spreadN + 1).filter((o) => o !== en && !w.hits.has(o.id));
          for (const o of near) {
            if (w.spawned >= WAVE.spreadN) break;
            w.spawned++;
            add.push([en.x, en.y, Math.atan2(o.y - en.y, o.x - en.x), w.dmg * 0.85, w.gen - 1, w.scale * 0.8, w.tag]);
          }
        }
      });
    }
    this.waves = this.waves.filter((w) => w.t < w.life);
    for (const a of add) {
      const tag = a.pop();
      const keep = this.tag;
      this.tag = tag;
      this.spawnWave(...a);
      this.tag = keep;
    }
  }

  // 电弧：飞行中的子弹与最近的同伴连线，周期性电到线上的敌人
  updateArcs(dt) {
    const st = this.st;
    if (!(st.arc > 0)) {
      if (this.arcs.length) this.arcs.length = 0;
      this.arcLinks.length = 0;
      return;
    }
    this.arcT -= dt;
    if (this.arcT <= 0) {
      this.arcT = 0.1;
      const list = [];
      for (const b of this.bullets) if (b.alive && b.arc) list.push(b);
      const links = this.arcLinks;
      links.length = 0;
      const R2 = ARC.linkR * ARC.linkR;
      const n = Math.min(list.length, 160);
      for (let i = 0; i < n; i++) {
        const a = list[i];
        let best = -1;
        let bd = R2;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const c = list[j];
          const d = (a.x - c.x) ** 2 + (a.y - c.y) ** 2;
          if (d < bd) {
            bd = d;
            best = j;
          }
        }
        // 去重：只保留编号小的一侧发起的连线，或对方最近的不是自己
        if (best >= 0 && (best > i || links.indexOf(list[best]) < 0)) links.push(a, list[best]);
      }
      if (st.arcPlayer) {
        const p = this.player;
        let best = null;
        let bd = R2;
        for (const b of list) {
          const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
          if (d < bd) {
            bd = d;
            best = b;
          }
        }
        if (best) links.push(p, best);
      }
    }
    const links = this.arcLinks;
    // 刷新连线坐标（端点在移动）
    const arr = this.arcs;
    const tags = this.arcTags || (this.arcTags = []);
    arr.length = 0;
    tags.length = 0;
    for (let i = 0; i < links.length; i += 2) {
      const a = links[i];
      const b = links[i + 1];
      if ((a.alive === false) || (b.alive === false)) continue;
      arr.push(a.x, a.y, b.x, b.y);
      tags.push(a.tag === 'shadow' || b.tag === 'shadow' ? 'shadow' : null);
    }
    this.arcDmgT -= dt;
    if (this.arcDmgT <= 0) {
      this.arcDmgT += ARC.tick;
      const dmg = ARC.mul * st.arc * st.dmg;
      const base = { crit: false, explode: false, burn: false, quiet: true, arc: true };
      const shadowSrc = { ...base, tag: 'shadow' };
      for (let i = 0; i < arr.length; i += 4) {
        const src = tags[i >> 2] ? shadowSrc : base;
        const x1 = arr[i];
        const y1 = arr[i + 1];
        const dx = arr[i + 2] - x1;
        const dy = arr[i + 3] - y1;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        this.forEnemiesNearSeg(x1, y1, ux, uy, len, 18, (en) => {
          let t = (en.x - x1) * ux + (en.y - y1) * uy;
          t = t < 0 ? 0 : t > len ? len : t;
          const qx = x1 + ux * t - en.x;
          const qy = y1 + uy * t - en.y;
          const r = en.r + ARC.catchR;
          if (qx * qx + qy * qy <= r * r) {
            this.hit(en, dmg, src);
            if (this.fxOn && this.rng() < 0.3) this.fxSpark(en.x, en.y, '#bff4ff');
          }
        });
      }
    }
  }

  updateEnemies(dt) {
    const p = this.player;
    const far2 = (Math.max(this.viewW, this.viewH) * 0.9 + 200) ** 2;
    const g = this.grid;
    const now = this.time;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.flash = Math.max(0, e.flash - dt);
      e.atkCd -= dt;
      e.orbCd -= dt;
      // 持续伤害：灼烧 / 中毒 / 腐蚀
      let dot = 0;
      if (e.burnT > 0) {
        e.burnT -= dt;
        dot += e.burnDps * dt;
      }
      if (e.poisonT > 0) {
        e.poisonT -= dt;
        dot += e.poisonDps * dt;
      }
      if (e.rotT > 0) {
        e.rotT -= dt;
        dot += e.rotDps * dt;
      }
      if (dot > 0) {
        if (e.frostT > 0) dot *= 1.25;
        const dealt = Math.min(dot, e.hp);
        e.hp -= dot;
        if (this.fxOn) e.numAcc += dot;
        this.afterDamage(dealt, { dot: true }, e);
        if (e.hp <= 0) {
          this.kill(e);
          continue;
        }
      }
      if (e.frostT > 0) e.frostT -= dt;
      // 积累衰减
      if (e.sb && now - e.sbT > STATUS_T.decayDelay) {
        for (const k in e.sb) e.sb[k] = Math.max(0, e.sb[k] - STATUS_T.decay * dt);
      }
      if (this.fxOn) {
        e.numT -= dt;
        if (e.numT <= 0) {
          // 普通伤害每 0.35 秒合并成一个数字，场上数字多时再放慢，减少满屏小数字
          e.numT = this.nums.length > 40 ? 0.6 : 0.35;
          if (e.numAcc > 0) this.flushNum(e);
        }
      }
      // 击退衰减
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      const kd = Math.exp(-9 * dt);
      e.kx *= kd;
      e.ky *= kd;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      const d = Math.sqrt(d2) || 1;
      if (!e.boss && d2 > far2) {
        const sp = this.spawnPoint();
        e.x = sp.x;
        e.y = sp.y;
        continue;
      }
      if (e.frz > 0) {
        e.frz -= dt;
        continue;
      }
      if (e.madT > 0) {
        this.madAI(e, dt);
        continue;
      }
      if (e.slowT > 0) e.slowT -= dt;
      let slow = (e.frostT > 0 ? 0.6 : 1) * (e.slowT > 0 ? 0.5 : 1) * this.enemySpd;
      if (e.def.dash) {
        e.dashCd -= dt;
        if (e.dashT > 0) {
          e.dashT -= dt;
          slow *= e.def.dash.spd;
        } else if (e.dashCd <= 0 && d < 260) {
          e.dashCd = e.def.dash.cd * (0.7 + this.rng() * 0.6);
          e.dashT = e.def.dash.dur;
          if (this.fxOn) this.fxRing(e.x, e.y, e.r * 1.6, '#c08aff', 0.25, 2);
        }
      }
      if (e.goblin) {
        // 宝箱怪：背着玩家跑，带一点之字形
        const w2 = Math.sin(this.time * 4 + e.seed) * 0.7;
        const ux = -dx / d;
        const uy = -dy / d;
        e.x += (ux - uy * w2) * e.spd * dt;
        e.y += (uy + ux * w2) * e.spd * dt;
        if (this.fxOn && this.rng() < 0.15) this.fxBurst(e.x, e.y + 6, 'ember', 1, 40, '#ffd76a');
        continue;
      }
      if (e.boss) {
        this.bossAI(e, dt, dx, dy, d, slow);
      } else {
        let vx = (dx / d) * e.spd * slow;
        let vy = (dy / d) * e.spd * slow;
        const rg = e.def.ranged;
        if (rg) {
          if (d < rg.keep) {
            vx *= -0.6;
            vy *= -0.6;
          } else if (d < rg.keep + 40) {
            vx = (-dy / d) * e.spd * 0.6;
            vy = (dx / d) * e.spd * 0.6;
          }
          e.shootCd -= dt;
          if (e.shootCd <= 0 && d < rg.range) {
            e.shootCd = rg.cd;
            this.enemyShot(e.x, e.y, Math.atan2(dy, dx), rg.spd, e.dmg * 0.5, 5, '#d68cff');
          }
        }
        if (e.def.flutter) {
          const w = Math.sin(this.time * 6 + e.seed) * 0.6;
          vx += (-dy / d) * e.spd * w;
          vy += (dx / d) * e.spd * w;
        }
        e.x += vx * dt;
        e.y += vy * dt;
        // 分离（幽灵可穿过同伴）
        if (!e.def.phase && d2 < 600 * 600) {
          const gx = Math.floor((e.x - g.ox) / g.cs);
          const gy = Math.floor((e.y - g.oy) / g.cs);
          for (let yy = gy - 1; yy <= gy + 1; yy++) {
            if (yy < 0 || yy >= g.n) continue;
            for (let xx = gx - 1; xx <= gx + 1; xx++) {
              if (xx < 0 || xx >= g.n) continue;
              for (let i = g.head[yy * g.n + xx]; i !== -1; i = g.next[i]) {
                const o = g.list[i];
                if (o === e || !o.alive || o.def.phase) continue;
                const ox = e.x - o.x;
                const oy = e.y - o.y;
                const od2 = ox * ox + oy * oy;
                const min = (e.r + o.r) * 0.8;
                if (od2 < min * min && od2 > 0.01) {
                  const od = Math.sqrt(od2);
                  const push = ((min - od) / od) * 0.25;
                  e.x += ox * push;
                  e.y += oy * push;
                }
              }
            }
          }
        }
      }
      // 接触伤害
      const cr = e.r + p.r - 2;
      if (d2 < cr * cr && e.atkCd <= 0) {
        e.atkCd = e.boss ? 0.6 : 0.8;
        this.damagePlayer(e.dmg, e);
      }
    }
  }

  // 癫狂：冲向最近的同伴并攻击，时间到了原地爆炸
  madAI(e, dt) {
    e.madT -= dt;
    e.madCd -= dt;
    if (e.madT <= 0) {
      e.madImmuneUntil = this.time + STATUS_T.madImmune;
      // 癫狂爆炸会把裂伤、冻伤等积累溅给周围，但不再积累癫狂（避免一路连锁）
      this.explosion(e.x, e.y, STATUS_T.madBoomR, e.madBoom, { crit: false, explode: false, burn: false, skip: 'madness', buildMul: 0.5 }, '#ffd84a');
      if (e.alive) this.hit(e, e.madBoom, { crit: false, explode: false, burn: false, noBuild: true, quiet: true });
      return;
    }
    let best = null;
    let bd = 140 * 140;
    this.grid.radius(e.x, e.y, 140, (o) => {
      if (o === e || o.madT > 0) return;
      const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
      if (d < bd) {
        bd = d;
        best = o;
      }
    });
    if (!best) return;
    const dx = best.x - e.x;
    const dy = best.y - e.y;
    const d = Math.sqrt(bd) || 1;
    if (d > e.r + best.r) {
      e.x += (dx / d) * e.spd * 1.6 * dt;
      e.y += (dy / d) * e.spd * 1.6 * dt;
    } else if (e.madCd <= 0) {
      e.madCd = 0.5;
      this.hit(best, e.madDmg, { crit: false, explode: false, burn: false, noBuild: true, kx: dx, ky: dy, knock: 40 });
      if (this.fxOn) this.fxHit(best.x, best.y, dx, dy, '#ffd84a', 4);
    }
  }

  enemyShot(x, y, a, spd, dmg, r, color) {
    if (this.ebullets.length > 300) return;
    this.ebullets.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, dmg, r, life: 5, color, alive: true });
  }

  bossAI(e, dt, dx, dy, d, slow = 1) {
    const b = e.boss;
    const enr = b.enraged ? 1.6 : 1;
    b.cd -= dt * enr;
    if (b.state === 'charge-wind') {
      b.t -= dt;
      if (b.t <= 0) {
        b.state = 'charge';
        b.t = 0.75;
      }
      return;
    }
    if (b.state === 'charge') {
      b.t -= dt;
      e.x += b.cx * 280 * enr * slow * dt;
      e.y += b.cy * 280 * enr * slow * dt;
      if (this.fxOn && this.rng() < 0.5) this.fxBurst(e.x, e.y, 'dust', 1, 40);
      if (b.t <= 0) b.state = 'chase';
      return;
    }
    if (b.state === 'spiral') {
      b.t -= dt;
      b.sa += dt * 3.2;
      b.st -= dt;
      if (b.st <= 0) {
        b.st = 0.09;
        for (let k = 0; k < 3; k++) this.enemyShot(e.x, e.y, b.sa + (k * TAU) / 3, 105, e.dmg * 0.15, 6, '#ff5ad1');
      }
      if (b.t <= 0) b.state = 'chase';
      e.x += (dx / d) * e.spd * 0.3 * dt;
      e.y += (dy / d) * e.spd * 0.3 * dt;
      return;
    }
    const sp = e.spd * slow * (b.enraged ? 1.25 : 1);
    e.x += (dx / d) * sp * dt;
    e.y += (dy / d) * sp * dt;
    if (b.cd <= 0) {
      b.cd = 3.2 + this.rng() * 1.8;
      const skill = b.skills[Math.floor(this.rng() * b.skills.length)];
      if (skill === 'charge') {
        b.state = 'charge-wind';
        b.t = 0.8;
        b.cx = dx / d;
        b.cy = dy / d;
        this.marks.push({ x: e.x, y: e.y, line: true, ang: Math.atan2(dy, dx), len: 280 * 0.75 * enr, t: 0, dur: 0.8, color: '#ff4040' });
      } else if (skill === 'ring') {
        const n = b.enraged ? 20 : 14;
        const a0 = this.rng() * TAU;
        for (let k = 0; k < n; k++) this.enemyShot(e.x, e.y, a0 + (k * TAU) / n, 95, e.dmg * 0.25, 6, '#ff8a3d');
        this.sound('boss');
      } else if (skill === 'spiral') {
        b.state = 'spiral';
        b.t = 2.6;
        b.sa = this.rng() * TAU;
        b.st = 0;
      } else if (skill === 'summon') {
        this.run.bossSummon(e, 6);
      }
    }
  }

  updateEnemyBullets(dt) {
    const p = this.player;
    for (const b of this.ebullets) {
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        b.alive = false;
        continue;
      }
      const r = b.r + p.r - 2;
      if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < r * r) {
        b.alive = false;
        this.damagePlayer(b.dmg, { ranged: true });
      }
    }
    if (this.ebullets.some((b) => !b.alive)) this.ebullets = this.ebullets.filter((b) => b.alive);
  }

  updatePickups(dt) {
    const p = this.player;
    const pr = this.st.pickup;
    const pr2 = pr * pr;
    if (this.magnetAll > 0) this.magnetAll -= dt;
    for (const k of this.pickups) {
      if (k.dead) continue;
      k.t += dt;
      const dx = p.x - k.x;
      const dy = p.y - k.y;
      const d2 = dx * dx + dy * dy;
      if (!k.pull && (d2 < pr2 || (this.magnetAll > 0 && k.kind === 'gem'))) k.pull = true;
      if (k.pull) {
        const d = Math.sqrt(d2) || 1;
        const sp = 160 + k.t * 30 + (this.magnetAll > 0 ? 300 : 0);
        k.x += (dx / d) * Math.min(d, sp * dt);
        k.y += (dy / d) * Math.min(d, sp * dt);
        if (d < p.r + 6) {
          k.dead = true;
          this.run.onPickup(k);
          if (this.fxOn && k.kind !== 'gem') this.fxRing(p.x, p.y, 22, '#ffe9a8', 0.25);
        }
      } else if (k.vx || k.vy) {
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vx *= Math.exp(-5 * dt);
        k.vy *= Math.exp(-5 * dt);
      }
    }
  }

  updateVortex(dt) {
    for (const v of this.vortex) {
      v.t += dt;
      this.grid.radius(v.x, v.y, v.R, (en) => {
        if (en.boss) return;
        const dx = v.x - en.x;
        const dy = v.y - en.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > v.R) return;
        const pull = Math.min(d, 220 * dt);
        en.x += (dx / d) * pull;
        en.y += (dy / d) * pull;
      });
      if (this.fxOn && this.parts.length < this.partCap) {
        const a = this.rng() * TAU;
        const r = v.R * (0.6 + this.rng() * 0.4);
        this.parts.push({ x: v.x + Math.cos(a) * r, y: v.y + Math.sin(a) * r, vx: -Math.cos(a) * 160 - Math.sin(a) * 90, vy: -Math.sin(a) * 160 + Math.cos(a) * 90, t: 0, dur: 0.6, color: '#c08aff', size: 2, kind: 'glow', drag: 0 });
      }
    }
    if (this.vortex.length) this.vortex = this.vortex.filter((v) => v.t < v.dur);
    for (const m of this.marks) m.t += dt;
    if (this.marks.length) this.marks = this.marks.filter((m) => m.t < m.dur);
  }

  // ------------------------------------------------------------ 特效（仅浏览器）
  // 伤害数字：普通伤害按敌人每 0.16 秒合并成一个数字，暴击和状态触发单独弹出
  flushNum(e) {
    if (e.numAcc <= 0) return;
    this.fxNum(e.x, e.y - e.r, e.numAcc, e.numCrit);
    e.numAcc = 0;
    e.numCrit = false;
  }
  fxNum(x, y, v, crit, color, label) {
    if (v < 0.5) return;
    if (this.nums.length >= PERF.maxNumbers) {
      if (!crit && !label) return;
      this.nums.shift();
    }
    const side = label ? (this.rng() < 0.5 ? -1 : 1) * 26 : (this.rng() - 0.5) * 40;
    this.nums.push({ x: x + (label ? 0 : (this.rng() - 0.5) * 22), y, v: Math.round(v), crit, color, label, t: 0, vx: side });
  }
  fxText(x, y, s, color, size = 1) {
    if (this.nums.length >= PERF.maxNumbers) this.nums.shift();
    this.nums.push({ x, y, s, color, size, t: 0, vx: 0 });
  }
  fxRing(x, y, r, color, dur = 0.3, width = 2.5) {
    if (this.rings.length > 90) return;
    this.rings.push({ x, y, r, color, t: 0, dur, width });
  }
  fxBolt(pts, color, dur = 0.18, width = 3) {
    if (this.bolts.length > 60) this.bolts.shift();
    this.bolts.push({ pts, color, t: 0, dur, width, seed: this.rng() * 1000 });
  }
  fxBoom(x, y, R, color) {
    if (this.booms.length > 40) this.booms.shift();
    this.booms.push({ x, y, r: R, color, t: 0, dur: 0.32 });
    this.fxBurst(x, y, 'ember', 6, R * 3, color);
  }
  fxSpark(x, y, color) {
    if (this.parts.length > this.partCap - 3) return;
    for (let i = 0; i < 2; i++) {
      const a = this.rng() * TAU;
      const s = 60 + this.rng() * 120;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, dur: 0.18, color, size: 1.6, kind: 'streak', drag: 6 });
    }
  }
  // 命中火花：沿子弹方向反弹出几道亮线
  fxHit(x, y, vx, vy, color, n = 4) {
    if (this.parts.length > this.partCap - n) return;
    const base = Math.atan2(-vy, -vx);
    for (let i = 0; i < n; i++) {
      const a = base + (this.rng() - 0.5) * 2.2;
      const s = 80 + this.rng() * 160;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, dur: 0.14 + this.rng() * 0.1, color: i === 0 ? '#ffffff' : color, size: 1.6, kind: 'streak', drag: 7 });
    }
  }
  fxBurst(x, y, kind, n, speed = 140, color) {
    const colors = color ? [color, '#ffffff'] : BURST_COLORS[kind] || BURST_COLORS.default;
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.partCap) break;
      const a = this.rng() * TAU;
      const s = speed * (0.25 + this.rng() * 0.75);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, dur: 0.35 + this.rng() * 0.35,
        color: colors[i % colors.length], size: 1.5 + this.rng() * 2.5, kind: i % 3 === 0 ? 'glow' : 'sq', drag: 4,
      });
    }
  }
  // 死亡：碎块 + 光圈；精英和 Boss 加大
  fxDeath(e) {
    const big = e.boss ? 3 : e.elite ? 2 : 1;
    this.fxBurst(e.x, e.y, e.def.id, 7 * big, 120 * big);
    this.fxRing(e.x, e.y, e.r * 1.6 * big, big > 1 ? '#ffe9a8' : '#ffffff', 0.22 + 0.1 * big, 1.5 * big);
    if (this.parts.length < this.partCap) this.parts.push({ x: e.x, y: e.y, vx: 0, vy: -40, t: 0, dur: 0.6, color: '#cfe8ff', size: 5, kind: 'soul', drag: 1 });
    if (big > 1) {
      this.shake = Math.min(14, this.shake + 4 * big);
      this.fxBoom(e.x, e.y, 40 * big, '#ffe9a8');
      if (e.boss) {
        this.slowmo(0.9, 0.25);
        this.flash = { color: '#fff3c8', t: 0, dur: 0.4 };
      } else this.slowmo(0.18, 0.4);
    }
  }
  // 异常触发：状态色的冲击环 + 碎片
  fxProc(e, s) {
    this.sound('proc');
    if (!this.fxOn) return;
    this.fxRing(e.x, e.y, e.r * 2.6, s.color, 0.35, 3);
    this.fxBurst(e.x, e.y, null, 10, 180, s.color);
    if (s.id !== 'bleed' && s.id !== 'frost' && s.id !== 'madness') this.fxText(e.x, e.y - e.r - 10, s.name, s.color, 1.1);
  }
  // 拳套：挥击弧光
  fxPunch(x, y, ang, R, arcW, heavy) {
    this.swipes.push({ x, y, ang, R, arc: arcW, t: 0, dur: heavy ? 0.22 : 0.13, heavy });
    if (this.swipes.length > 12) this.swipes.shift();
    this.fxBurst(x + Math.cos(ang) * R * 0.7, y + Math.sin(ang) * R * 0.7, null, heavy ? 14 : 4, heavy ? 240 : 140, heavy ? '#ffb36b' : '#ffd9b0');
    if (heavy) {
      this.shake = Math.min(8, this.shake + 2.5);
      this.fxRing(x + Math.cos(ang) * R * 0.6, y + Math.sin(ang) * R * 0.6, R * 0.8, '#ffb36b', 0.25, 4);
    }
  }
  fxAfterimage(x1, y1, x2, y2) {
    this.fxBolt([x1, y1, x2, y2], '#c8a8ff', 0.16, 2);
    if (this.parts.length < this.partCap) this.parts.push({ x: x2, y: y2, vx: 0, vy: 0, t: 0, dur: 0.2, color: '#c8a8ff', size: 7, kind: 'glow', drag: 1 });
  }
  // 吸血：红光从敌人飞向玩家
  fxDrain(x, y) {
    if (this.parts.length >= this.partCap) return;
    const p = this.player;
    this.parts.push({ x, y, vx: (p.x - x) * 3, vy: (p.y - y) * 3, t: 0, dur: 0.3, color: '#ff4a6a', size: 2.5, kind: 'glow', drag: 0 });
  }
  // 喷火粒子
  fxFlame(x, y, dir, half, R) {
    for (let i = 0; i < 5; i++) {
      if (this.parts.length >= this.partCap) return;
      const a = dir + (this.rng() - 0.5) * 2 * half * 0.9;
      const s = R * (2.4 + this.rng() * 1.4);
      this.parts.push({
        x: x + Math.cos(dir) * 8, y: y + Math.sin(dir) * 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0,
        dur: 0.3 + this.rng() * 0.12, color: '#ff9a3a', size: 4 + this.rng() * 4, kind: 'flame', drag: 2.2,
      });
    }
  }
  updateFx(dt) {
    for (const q of this.parts) {
      q.t += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const dr = Math.exp(-(q.drag ?? 4) * dt);
      q.vx *= dr;
      q.vy *= dr;
    }
    this.parts = this.parts.filter((q) => q.t < q.dur);
    for (const n of this.nums) {
      n.t += dt;
      n.y -= (n.t < 0.15 ? 90 : 22) * dt;
      n.x += n.vx * dt;
    }
    this.nums = this.nums.filter((n) => n.t < (n.label || n.s ? 1 : 0.75));
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.dur);
    for (const b of this.bolts) b.t += dt;
    this.bolts = this.bolts.filter((b) => b.t < b.dur);
    for (const b of this.booms) b.t += dt;
    this.booms = this.booms.filter((b) => b.t < b.dur);
    for (const w of this.swipes) w.t += dt;
    this.swipes = this.swipes.filter((w) => w.t < w.dur);
    if (this.muzzle) {
      this.muzzle.t += dt;
      if (this.muzzle.t > 0.06) this.muzzle = null;
    }
    if (this.flash) {
      this.flash.t += dt;
      if (this.flash.t > this.flash.dur) this.flash = null;
    }
    this.shake = Math.max(0, this.shake - dt * 30);
  }
}

const BURST_COLORS = {
  slime: ['#5be37a', '#9bff9b', '#d8ffd8'],
  bat: ['#a07050', '#e0a080', '#fff0e0'],
  rat: ['#9aa0a8', '#d0d4da', '#ffffff'],
  spider: ['#8a5ab0', '#c08ae0', '#f0d8ff'],
  ghost: ['#e8f0ff', '#a8b8d8', '#ffffff'],
  crab: ['#e04848', '#ff9a7a', '#ffe0d0'],
  mage: ['#a07040', '#e0c080', '#fff0c0'],
  cyclops: ['#e0a070', '#ffd0a0', '#fff0e0'],
  fire: ['#ff7040', '#ffd060', '#ff4020'],
  ice: ['#9fe8ff', '#ffffff', '#5ab8ff'],
  ember: ['#ffb347', '#ffffff'],
  dust: ['#a09080', '#d0c0b0'],
  blink: ['#ffffff', '#9fe8ff'],
  default: ['#ffffff', '#ffd060'],
};
