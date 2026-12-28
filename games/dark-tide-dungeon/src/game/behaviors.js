// 武器行为。每种行为包含两部分，二者必须描述同一套规则：
//   theory(st, env)            理论均伤（伤害/秒，不含异常状态，状态由 rating.js 统一计算）
//                              env = { rho: 敌人密度, single: 是否单体(Boss), h: 预计小怪血量 }
//   init(world, st) / update(world, ws, st, dt)   实际战斗逻辑
// 新增行为：在 BEHAVIORS 里加一个键，并在 data/weapons.js 里用 behavior 引用它。
// 理论和实际的偏差由 rating.js 的实测校正（Correction）兜底。
import { CONFIG } from '../config.js';
import { TAU, ePierce } from '../core/util.js';

const ER = CONFIG.rating.enemyR;
export const BOSS_R = 30;
const EXPLODE_R = 38;
const EXPLODE_MUL = 0.6;
const BOUNCE_R = 110;
const BOUNCE_MUL = 0.5;
export const PIERCE_MUL = 0.7; // 每穿透一个敌人，后续伤害 ×0.7
const BURN_EFF = 0.85; // 灼烧持续时间内敌人存活比例的期望
// 迸裂碎片：子弹第一次命中时向前方 ±35° 迸发，每片 32% 伤害，飞 90 像素
export const SHARD = { mul: 0.32, range: 90, spread: 1.2, speed: 320 };
// 电弧：飞行中的子弹与最近的同伴（130 像素内）连线，每 0.2 秒电一次线上（两侧 12 像素内）的敌人，每级 15% 武器伤害
export const ARC = { linkR: 130, tick: 0.2, mul: 0.15, catchR: 12 };

export const critFactor = (st) => 1 + st.cc * (st.cm - 1);

// 溢出效率：单发伤害 x 打血量 h 的怪，q = x/h。q<2 时约 1/(1+q/2)（最后一下平均浪费半发），q>=2 时为 h/x
export function overkill(q) {
  return q <= 0 ? 1 : q < 2 ? 1 / (1 + q / 2) : 1 / q;
}

// 每次命中的期望有效伤害（含暴击、灼烧、爆炸、斩杀、狂战、溢出）。
// e.h：该构筑预计面对的小怪血量（rating.selfH 按构筑自身的原始均伤推算，不读导演的实时值，避免正反馈）
export function perHit(st, e) {
  const exec = e.single ? 1 : 1 / (1 - st.execute);
  const berserk = 1 + st.berserk * 0.3; // 期望损失 30% 生命
  const h = !e.single && e.h > 0 ? e.h : 0;
  const x = st.dmg * critFactor(st);
  const main = x * (h ? overkill(x / h) : 1) + st.dmg * st.burn * BURN_EFF;
  const R = EXPLODE_R * st.area;
  const expT = e.single ? 1 : 1 + e.rho * Math.PI * R * R;
  const xe = EXPLODE_MUL * st.dmg;
  const expl = st.explode * xe * (h ? overkill(xe / h) : 1) * expT;
  return (main + expl) * exec * berserk;
}

// 扇形发射角度（相对瞄准方向）。弹丸足够多时铺满一圈
export function fanAngles(st) {
  const n = st.proj;
  if (n <= 1) return [0];
  const extra = Math.max(0, n - (st.projBase || 1));
  const step = (st.fanStep || 0.15) * (1 + (st.spreadGrow || 0) * extra);
  const out = new Array(n);
  if (step * n >= TAU) {
    for (let i = 0; i < n; i++) out[i] = i === 0 ? 0 : ((i + 1) >> 1) * (TAU / n) * (i % 2 ? 1 : -1);
    return out;
  }
  for (let i = 0; i < n; i++) out[i] = (i - (n - 1) / 2) * step;
  return out;
}

// 电弧理论：场上平均连线数 × 每条线每跳电到的敌人数 × 每秒跳数 × 每下伤害
export function arcTheory(st, e, pLine) {
  if (!(st.arc > 0)) return 0;
  const T = st.range / st.pspeed;
  const life = st.pierce > 0 ? Math.min(1, 1 - pLine / 2 + 0.17 * Math.min(3, st.pierce)) : 1 - pLine / 2;
  const nFly = st.rate * st.proj * T * life;
  const sc = st.pspeed / st.rate; // 前后两发的间距
  const qc = sc < ARC.linkR ? 1 : 0;
  let qf = 0;
  if (st.proj >= 2) {
    const angs = fanAngles(st);
    const step = Math.abs(angs[1] - angs[0]) || 0.2;
    qf = Math.min(1, ARC.linkR / step / st.range);
  }
  const q = Math.min(1, qc + qf);
  const links = nFly * q * 0.9 + (st.arcPlayer && q > 0 ? 0.8 : 0);
  const x = ARC.mul * st.arc * st.dmg;
  const exec = e.single ? 1 : 1 / (1 - st.execute);
  const berserk = 1 + st.berserk * 0.3;
  const per = x * exec * berserk * (e.h ? overkill(x / e.h) : 1);
  if (e.single) return q > 0 ? (0.8 / ARC.tick) * per : 0;
  const segL = qc ? Math.min(sc, ARC.linkR) : ARC.linkR * 0.5;
  // 快子弹飞过怪群的时间短、且弹道上的怪多半已被子弹本身打掉，实测效率按弹速衰减（tools 实测：电球≈1，手枪≈0.1）
  const eff = Math.min(1, Math.pow(170 / st.pspeed, 1.8));
  const hitsPerTick = e.rho * segL * 2 * (ER + ARC.catchR) * eff;
  return (links * hitsPerTick * per) / ARC.tick;
}

// ---------------------------------------------------------------- bullet
const bullet = {
  theory(st, e) {
    const ang = fanAngles(st);
    const hd = perHit(st, e);
    const aoeR = (st.aoe || 0) * st.area;
    if (e.single) {
      const D = Math.min(st.range * 0.7, 160);
      const th = Math.atan(BOSS_R / D);
      let s = 0;
      for (const a of ang) s += st.homing >= 1 ? 0.95 : Math.abs(a) <= th ? st.acc : 0;
      return st.rate * s * hd + arcTheory(st, e, 0);
    }
    const w = 2 * (ER + st.bulletR * Math.sqrt(st.area));
    const L = st.range;
    const pLine = 1 - Math.exp(-e.rho * w * L);
    // 追踪子弹穿透后会拐向下一个敌人，沿途遇敌期望 ×1.4
    const pierceX = ePierce(e.rho * w * L * 0.5 * (st.homing >= 1 ? 1.4 : 1), st.pierce, st.pierceMul || PIERCE_MUL);
    const pb = 1 - Math.exp(-e.rho * Math.PI * BOUNCE_R * BOUNCE_R);
    let bounceX = 0;
    let f = 1;
    for (let k = 1; k <= st.bounce; k++) {
      f *= pb * BOUNCE_MUL;
      bounceX += f;
    }
    let s = 0;
    for (const a of ang) s += st.homing >= 1 ? 0.97 : Math.max(pLine, st.acc * Math.exp(-Math.abs(a) / 0.3));
    const aoeT = aoeR > 0 ? 1 + e.rho * Math.PI * aoeR * aoeR : 1;
    // 击杀返还冷却（狙击枪）：每击杀 1 个敌人，下一发提前 killRefund × 射击间隔
    // 单发击杀概率按导演当前的小怪血量 e.h 估算；h 越低击杀越多、射速越快，h 升高后回落（负反馈，稳定）
    let rate = st.rate;
    if (st.killRefund > 0) {
      const pk = Math.min(1, (st.dmg * critFactor(st)) / Math.max(1, e.h || 10));
      const kills = s * (1 + pierceX) * pk;
      rate /= Math.max(0.5, 1 - st.killRefund * kills);
    }
    // 迸裂：每颗子弹第一次命中时迸发碎片
    const pShard = 1 - Math.exp(-e.rho * 2 * (ER + 2) * SHARD.range * 1.3);
    const shardX = st.split > 0 ? st.split * SHARD.mul * pShard * 1.1 : 0;
    return rate * s * (1 + pierceX + bounceX + shardX) * hd * aoeT + arcTheory(st, e, pLine);
  },
  init() {
    return { cd: 0.25 };
  },
  update(world, ws, st, dt) {
    ws.cd -= dt;
    if (ws.cd > 0) return;
    const p = world.player;
    const t = world.target(p.x, p.y, st.range * 0.95);
    if (!t) {
      ws.cd = 0.05;
      return;
    }
    const base = Math.atan2(t.y - p.y, t.x - p.x) + (st.aimOff || 0);
    const angs = fanAngles(st);
    let shots = 0;
    while (ws.cd <= 0 && shots < 3) {
      for (let i = 0; i < angs.length; i++) {
        const j = st.jitter ? (world.rng() - 0.5) * 2 * st.jitter : 0;
        world.spawnBullet(base + angs[i] + j, st, i === 0 ? t : null);
        world.lastShotTarget = t;
      }
      ws.cd += 1 / st.rate;
      shots++;
    }
    if (ws.cd < 0) ws.cd = 0;
    world.sound('shoot', st);
  },
};

// ---------------------------------------------------------------- chain（雷神之锤）
const chain = {
  theory(st, e) {
    const hd = perHit(st, e);
    if (e.single) return st.rate * st.proj * 0.98 * hd;
    const J = st.jump * st.area;
    const pj = 1 - Math.exp(-e.rho * Math.PI * J * J);
    let hits = 1;
    let f = 1;
    for (let k = 1; k <= st.chain; k++) {
      f *= pj;
      hits += f;
    }
    return st.rate * st.proj * 0.98 * hits * hd;
  },
  init() {
    return { cd: 0.3 };
  },
  update(world, ws, st, dt) {
    ws.cd -= dt;
    if (ws.cd > 0) return;
    const p = world.player;
    const first = world.nearestN(p.x, p.y, st.range, st.proj);
    if (!first.length) {
      ws.cd = 0.05;
      return;
    }
    ws.cd = 1 / st.rate;
    const J = st.jump * st.area;
    world.aimAng = Math.atan2(first[0].y - p.y, first[0].x - p.x);
    for (let i = 0; i < st.proj; i++) {
      const t0 = first[i % first.length];
      const hitSet = [t0.id];
      const pts = [t0.x + (world.rng() - 0.5) * 20, t0.y - 140, t0.x, t0.y];
      let cur = t0;
      world.hit(t0, st.dmg, { kx: t0.x - p.x, ky: t0.y - p.y });
      for (let k = 0; k < st.chain; k++) {
        const nx = world.nearest(cur.x, cur.y, J, hitSet);
        if (!nx) break;
        hitSet.push(nx.id);
        pts.push(nx.x, nx.y);
        world.hit(nx, st.dmg, { kx: nx.x - cur.x, ky: nx.y - cur.y });
        cur = nx;
      }
      world.fxBolt(pts, st.color);
    }
    world.sound('zap', st);
  },
};

// ---------------------------------------------------------------- beam（直线激光）
function distToSeg2(px, py, x1, y1, dx, dy, len) {
  // 方向 (dx,dy) 已归一化
  let t = (px - x1) * dx + (py - y1) * dy;
  if (t < 0) t = 0;
  else if (t > len) t = len;
  const qx = x1 + dx * t - px;
  const qy = y1 + dy * t - py;
  return qx * qx + qy * qy;
}

const beam = {
  theory(st, e) {
    const hd = perHit(st, e);
    if (e.single) return st.rate * hd;
    const W = st.width * st.area + 2 * ER;
    const L = st.range;
    const main = 1 + e.rho * W * L * 0.85;
    // 多条光束间隔 1 弧度，超过一圈（约 6 条）就开始重叠
    const extra = (Math.min(st.proj, TAU / (st.fanStep * 2)) - 1) * e.rho * W * L;
    return st.rate * hd * (main + extra);
  },
  init() {
    return { tick: 0, dirs: [], on: false, aim: 0 };
  },
  update(world, ws, st, dt) {
    const p = world.player;
    ws.ox = p.x;
    ws.oy = p.y;
    const t = world.target(p.x, p.y, st.range);
    ws.on = !!t;
    if (!t) {
      ws.tick = Math.min(ws.tick, 0);
      return;
    }
    const want = Math.atan2(t.y - p.y, t.x - p.x) + (st.aimOff || 0);
    // 光束转向有角速度上限，避免瞬间跳转
    let d = want - ws.aim;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    const turn = 7 * dt;
    ws.aim += Math.abs(d) < turn ? d : Math.sign(d) * turn;
    if (Math.abs(d) > 1.2) ws.aim = want;
    ws.dirs.length = 0;
    for (let i = 0; i < st.proj; i++) {
      const off = i === 0 ? 0 : ((i + 1) >> 1) * st.fanStep * (i % 2 ? 1 : -1) * 2;
      ws.dirs.push(ws.aim + off);
    }
    ws.len = st.range;
    ws.width = st.width * st.area;
    ws.tick -= dt;
    let n = 0;
    while (ws.tick <= 0 && n < 3) {
      ws.tick += 1 / st.rate;
      n++;
      for (const a of ws.dirs) {
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const half = ws.width / 2;
        world.forEnemiesNearSeg(p.x, p.y, dx, dy, ws.len, half + 14, (en) => {
          const rr = half + en.r;
          if (distToSeg2(en.x, en.y, p.x, p.y, dx, dy, ws.len) <= rr * rr) world.hit(en, st.dmg, { quiet: true });
        });
      }
    }
  },
};

// ---------------------------------------------------------------- sweep（旋风战斧）
// 从角色身上延伸出去的长柄战斧，绕身横扫：斧柄到斧刃整段都有伤害。
//   orbitR = 斧长（斧柄 + 斧刃），axeR = 斧刃半径，rate = 每秒转几圈，proj = 几柄斧（均匀分布）
//   每一帧检查这一帧扫过的扇形，扇形里的敌人挨一下；同一个敌人被同一组斧子命中有 ORBIT_CD 冷却
export const ORBIT_CD = 0.15;
const sweep = {
  theory(st, e) {
    const hd = perHit(st, e);
    const L = st.orbitR * Math.sqrt(st.area);
    const perEnemy = Math.min(st.proj * st.rate, 1 / ORBIT_CD);
    // 对 Boss：贴身作战，约 70% 的时间在斧长范围内
    if (e.single) return perEnemy * 0.7 * hd;
    // 对小怪：斧长画出的整个圆盘里的敌人每圈都挨一下（最里面贴身的一圈常被击退出去）
    return perEnemy * e.rho * Math.PI * (L + ER * 0.5) * (L + ER * 0.5) * 0.85 * hd;
  },
  init() {
    // hitCd：每个敌人被这一组战斧命中的冷却（每个实例独立，双持 / 幻身 / 影子的战斧互不干扰）
    return { ang: 0, blades: [], hitCd: new Map(), L: 60, head: 8 };
  },
  update(world, ws, st, dt) {
    const p = world.player;
    ws.ox = p.x;
    ws.oy = p.y;
    const n = st.proj;
    const L = st.orbitR * Math.sqrt(st.area);
    const head = st.axeR * Math.sqrt(st.area);
    const a0 = ws.ang;
    const da = TAU * st.rate * dt;
    ws.ang += da;
    ws.L = L;
    ws.head = head;
    ws.blades.length = 0;
    for (let i = 0; i < n; i++) ws.blades.push(ws.ang + (i * TAU) / n);
    const now = world.time;
    if (ws.hitCd.size > 400) for (const [k, v] of ws.hitCd) if (v < now) ws.hitCd.delete(k);
    world.forEnemiesInRadius(p.x, p.y, L + 16, (en) => {
      if ((ws.hitCd.get(en.id) || 0) > now) return;
      const dx = en.x - p.x;
      const dy = en.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > L + en.r + head * 0.5) return;
      const phi = Math.atan2(dy, dx);
      // 敌人越近，斧柄扫过它需要的角度越大（按敌人半径 + 斧柄半宽换算成角度）
      const margin = d < 8 ? Math.PI : Math.min(Math.PI, (en.r + 3) / d);
      for (let i = 0; i < n; i++) {
        let delta = (phi - (a0 + (i * TAU) / n)) % TAU;
        if (delta < 0) delta += TAU;
        if (delta <= da + margin || delta >= TAU - margin) {
          ws.hitCd.set(en.id, now + ORBIT_CD);
          // 击退方向：沿斧子挥动的切线方向，加一点向外
          const tx = -Math.sin(phi) + 0.6 * (dx / (d || 1));
          const ty = Math.cos(phi) + 0.6 * (dy / (d || 1));
          world.hit(en, st.dmg, { kx: tx, ky: ty, quiet: n > 4 });
          break;
        }
      }
    });
    if (world.fxOn && Math.random() < 0.5) world.sound('swish', st);
  },
};

// ---------------------------------------------------------------- summon（猎犬）
export function updateDog(world, dog, dt, o) {
  const p = world.player;
  const leash = o.range + 60;
  if (dog.t && (!dog.t.alive || Math.hypot(dog.t.x - p.x, dog.t.y - p.y) > leash)) dog.t = null;
  if (!dog.t) {
    dog.retarget -= dt;
    if (dog.retarget <= 0) {
      dog.retarget = 0.2;
      dog.t = world.nearestFrom(dog.x, dog.y, p.x, p.y, o.range);
    }
  }
  let tx;
  let ty;
  if (dog.t) {
    tx = dog.t.x;
    ty = dog.t.y;
  } else {
    const a = world.time * 1.3 + dog.seed;
    tx = p.x + Math.cos(a) * 26;
    ty = p.y + Math.sin(a) * 26;
  }
  const dx = tx - dog.x;
  const dy = ty - dog.y;
  const d = Math.hypot(dx, dy) || 1;
  const reach = dog.t ? dog.t.r + 7 : 4;
  dog.cd -= dt;
  dog.moving = d > reach;
  if (dog.moving) {
    const sp = Math.min(d - reach, o.speed * dt);
    dog.x += (dx / d) * sp;
    dog.y += (dy / d) * sp;
    dog.face = dx < 0 ? -1 : 1;
  }
  // 咬合距离比停步距离大一点，否则目标一移动就永远够不着
  if (dog.t && d <= reach + 8) {
    if (dog.cd <= 0) {
      dog.cd = 1 / o.rate;
      dog.bite = 0.12;
      const t = dog.t;
      world.hit(t, o.dmg, { kx: dx, ky: dy, crit: o.crit, companion: o.companion });
      if (o.cleave > 0) {
        world.forEnemiesInRadius(t.x, t.y, o.cleave + 12, (en) => {
          if (en === t) return;
          const rr = o.cleave + en.r * 0.5;
          if ((en.x - t.x) ** 2 + (en.y - t.y) ** 2 <= rr * rr) world.hit(en, o.dmg, { crit: o.crit, quiet: true, companion: o.companion });
        });
      }
    }
  }
  if (dog.bite > 0) dog.bite -= dt;
}

export function syncDogs(world, list, n) {
  const p = world.player;
  while (list.length < n) list.push({ x: p.x + (world.rng() - 0.5) * 30, y: p.y + (world.rng() - 0.5) * 30, t: null, cd: 0, retarget: 0, seed: world.rng() * 10, face: 1, bite: 0 });
  list.length = n;
}

const summon = {
  theory(st, e) {
    const hd = perHit(st, e);
    const u = e.single ? 0.85 : 0.5; // 实测：追咬路上的时间 + 溢出伤害
    const R = st.cleave * st.area;
    const t = e.single ? 1 : 1 + e.rho * Math.PI * R * R;
    return st.proj * st.rate * u * t * hd;
  },
  init() {
    return { dogs: [] };
  },
  update(world, ws, st, dt) {
    syncDogs(world, ws.dogs, st.proj);
    const o = { range: st.range, speed: st.dogSpeed, rate: st.rate, dmg: st.dmg, cleave: st.cleave * st.area, crit: true };
    for (const dog of ws.dogs) updateDog(world, dog, dt, o);
  },
};

// ---------------------------------------------------------------- cone（喷火枪）
export const coneHalf = (st) => st.cone * Math.sqrt(st.area);

const cone = {
  theory(st, e) {
    const hd = perHit(st, e);
    if (e.single) return st.rate * st.proj * 0.85 * hd;
    const a = coneHalf(st);
    const R = st.range;
    const inCone = e.rho * a * R * R * 0.85; // 扇形面积 a·R²，贴身的一圈常被清空
    // 多道火焰重叠的部分同一个敌人只算一次：有效道数最多铺满一圈
    const nEff = Math.min(st.proj, Math.max(1, TAU / Math.max(st.fanStep, 2 * a)));
    return st.rate * hd * (1 + inCone * nEff);
  },
  init() {
    return { tick: 0, aim: 0, on: false, dirs: [], fxT: 0 };
  },
  update(world, ws, st, dt) {
    const p = world.player;
    ws.ox = p.x;
    ws.oy = p.y;
    const t = world.target(p.x, p.y, st.range * 1.15);
    ws.on = !!t;
    if (!t) {
      ws.tick = Math.min(ws.tick, 0);
      return;
    }
    const want = Math.atan2(t.y - p.y, t.x - p.x) + (st.aimOff || 0);
    let d = want - ws.aim;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    const turn = 9 * dt;
    ws.aim += Math.abs(d) < turn ? d : Math.sign(d) * turn;
    if (Math.abs(d) > 1.6) ws.aim = want;
    const a = coneHalf(st);
    ws.half = a;
    ws.len = st.range;
    ws.dirs.length = 0;
    for (let i = 0; i < st.proj; i++) {
      const off = i === 0 ? 0 : ((i + 1) >> 1) * st.fanStep * (i % 2 ? 1 : -1);
      ws.dirs.push(ws.aim + off);
    }
    ws.tick -= dt;
    let n = 0;
    const R = st.range;
    while (ws.tick <= 0 && n < 3) {
      ws.tick += 1 / st.rate;
      n++;
      const hitSet = ws.dirs.length > 1 ? new Set() : null;
      for (const dir of ws.dirs) {
        const cx = Math.cos(dir);
        const cy = Math.sin(dir);
        const ca = Math.cos(a);
        world.forEnemiesInRadius(p.x + cx * R * 0.5, p.y + cy * R * 0.5, R * 0.5 + 16, (en) => {
          if (hitSet && hitSet.has(en.id)) return;
          const dx = en.x - p.x;
          const dy = en.y - p.y;
          const dd = Math.hypot(dx, dy) || 1;
          if (dd > R + en.r) return;
          // 夹角判断（带一点敌人半径的余量）
          if ((dx * cx + dy * cy) / dd < ca - en.r / dd) return;
          if (hitSet) hitSet.add(en.id);
          world.hit(en, st.dmg, { quiet: true, kx: dx, ky: dy });
        });
      }
    }
    ws.fxT -= dt;
    if (world.fxOn && ws.fxT <= 0) {
      ws.fxT = 1 / 45;
      for (const dir of ws.dirs) world.fxFlame(p.x, p.y, dir, a, R);
    }
    world.sound('flame', st);
  },
};

// ---------------------------------------------------------------- melee（拳套）
// 冲着最近的敌人出拳：前方扇形（arcW 弧度）内 range 距离的敌人全部受伤。
//   弹道：同时向 N 个不同方向的敌人出拳（每一拳单独判定扇形，同一个敌人一轮只挨一拳）
//   残影：每拳额外打到扇形外最近的 N 个敌人（120 像素内）
//   罡气：拳风变成向前推进的冲击波，打到的敌人再向外传一次（每级多传一次），每次 60% 伤害
//   重击：在 stats.js 里处理（攻速 ×0.5、伤害 ×2.4、范围 ×1.4）
export const WAVE = { mul: 0.35, len: 100, w: 30, spread: 70, spreadN: 2, maxGen: 3, perLv: 0.3 };
// 罡气等级不封顶：前 3 级每级多传一层，之后每级让罡气伤害 +30%
export const waveGen = (st) => Math.min(st.wave, WAVE.maxGen);
export const waveMul = (st) => WAVE.mul * (1 + WAVE.perLv * Math.max(0, st.wave - WAVE.maxGen));
export const AFTER_MUL = 0.6; // 残影追击的伤害倍率
const melee = {
  theory(st, e) {
    const hd = perHit(st, e);
    const R = st.range * Math.sqrt(st.area);
    // 近战需要贴身，真实出拳时间比例：对 Boss 0.85，对小怪 0.8（走位途中会断拳）
    if (e.single) return st.rate * 0.85 * hd + waveSingle(st, hd);
    const inArc = e.rho * 0.5 * st.arcW * 2 * R * R; // 扇形面积 = θ·R²（arcW 为半角）
    // 额外的拳：在出拳范围外一圈找得到其他目标的概率
    const nNear = e.rho * Math.PI * (R + 28) * (R + 28);
    const pFind = 1 - Math.exp(-nNear * 0.6);
    // 额外的拳、残影都受附近实际敌人数限制（不会无限增长）
    const swings = 1 + Math.min(st.proj - 1, nNear * 0.8) * pFind * 0.8;
    const nAfter = e.rho * Math.PI * 120 * 120;
    const hits = Math.max(1, 0.8 + inArc) * swings + AFTER_MUL * Math.min(st.afterimage, nAfter * 0.8) * (1 - Math.exp(-nAfter * 0.5));
    let waveHits = 0;
    if (st.wave > 0) {
      const first = e.rho * WAVE.len * WAVE.w * Math.sqrt(st.area);
      let gen = first;
      waveHits = first;
      const pn = 1 - Math.exp(-e.rho * Math.PI * WAVE.spread * WAVE.spread);
      for (let k = 1; k < waveGen(st) + 1; k++) {
        gen = Math.min(gen * WAVE.spreadN * pn * 0.5, 12);
        waveHits += gen;
      }
    }
    return st.rate * 0.8 * hd * (hits + waveHits * waveMul(st) * swings);
  },
  init() {
    return { cd: 0.2, swing: 0, aim: 0, side: 1, hits: [] };
  },
  update(world, ws, st, dt) {
    ws.cd -= dt;
    if (ws.swing > 0) ws.swing -= dt;
    if (ws.cd > 0) return;
    const p = world.player;
    const R = st.range * Math.sqrt(st.area);
    const t = world.target(p.x, p.y, R + 28);
    if (!t) {
      ws.cd = 0.05;
      return;
    }
    ws.cd = 1 / st.rate;
    ws.aim = Math.atan2(t.y - p.y, t.x - p.x);
    ws.ox = p.x;
    ws.oy = p.y;
    ws.side = -ws.side;
    ws.swing = 0.12;
    ws.R = R;
    const ca = Math.cos(st.arcW);
    // 第一拳打首选目标，其余的拳打最近的其他敌人（每拳一个方向）
    const targets = [t];
    if (st.proj > 1) for (const o of world.nearestN(p.x, p.y, R + 28, st.proj + 2)) if (targets.length < st.proj && !targets.includes(o)) targets.push(o);
    const hit = new Set();
    const aims = [];
    for (const tg of targets) {
      const aim = Math.atan2(tg.y - p.y, tg.x - p.x);
      // 同一方向附近已经出过拳就跳过（避免两拳叠在一起）
      if (aims.some((a) => Math.abs(Math.atan2(Math.sin(a - aim), Math.cos(a - aim))) < st.arcW * 0.6)) {
        hit.add(tg);
        continue;
      }
      aims.push(aim);
      const dx0 = Math.cos(aim);
      const dy0 = Math.sin(aim);
      world.forEnemiesInRadius(p.x, p.y, R + 16, (en) => {
        const dx = en.x - p.x;
        const dy = en.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > R + en.r) return;
        if ((dx * dx0 + dy * dy0) / d < ca - en.r / d) return;
        hit.add(en);
      });
      hit.add(tg);
    }
    for (const en of hit) world.hit(en, st.dmg, { kx: en.x - p.x, ky: en.y - p.y });
    // 残影追击
    if (st.afterimage > 0) {
      const ex = [...hit].map((e) => e.id);
      for (let i = 0; i < st.afterimage; i++) {
        const n = world.nearest(p.x, p.y, 120, ex);
        if (!n) break;
        ex.push(n.id);
        world.hit(n, st.dmg * AFTER_MUL, { kx: n.x - p.x, ky: n.y - p.y });
        if (world.fxOn) world.fxAfterimage(p.x, p.y, n.x, n.y);
      }
    }
    // 罡气：每一拳一道
    for (const aim of aims) {
      if (st.wave > 0) world.spawnWave(p.x, p.y, aim, st.dmg * waveMul(st), waveGen(st), Math.sqrt(st.area));
      if (world.fxOn) world.fxPunch(p.x, p.y, aim, R, st.arcW, st.heavy > 0);
    }
    world.sound(st.heavy > 0 ? 'heavy' : 'punch', st);
  },
};
function waveSingle(st, hd) {
  return st.wave > 0 ? st.rate * 0.85 * hd * waveMul(st) * 0.8 : 0;
}

export const BEHAVIORS = { bullet, chain, beam, sweep, summon, cone, melee };

// 伙伴犬（遗物“猎犬项圈”）：每只提供 COMPANION_SHARE × 当前武器单体均伤，不暴击
export const COMPANION = { share: 0.22, rate: 1.2, uptime: 0.75, cleave: 14, speed: 140, range: 220 };
