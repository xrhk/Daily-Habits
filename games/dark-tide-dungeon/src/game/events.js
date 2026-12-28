// 随机事件：地图上出现 NPC / 物件，玩家自己走过去触发。越厉害的事件越少见、奖励越丰厚。
//   merchant   商人：用局内金币买遗物、角色强化、回复、重掷
//   affixShop  词条商人：用金币买当前武器的词条
//   chaos      混沌商人：免费签混沌契约（强力正面 + 难受的负面）
//   goblin     宝箱怪：会逃跑的宝箱，打它掉金币，打死掉宝箱和命运骰
//   altar      战意祭坛：站上去 2 秒，获得 20 秒的强力临时增益（临时增益不计入怪物强度）
//   wizard     秘法试炼：接受后在法阵里限时击败守卫，通过则三选一秘法恩赐（追赶延迟最长）
//   meteor     陨星坠落：砸出陨坑，坑里有被守卫看守的陨星宝箱，里面是传说武器（追赶延迟最长）
// 新增事件：在 EVENTS 里加一项（权重、最早出现时间、每局上限），在 spawn / interact 里写行为。
import { CONFIG } from '../config.js';
import { TAU } from '../core/util.js';
import { SPECIALS, ENEMIES } from '../data/enemies.js';

export const EVENTS = [
  { id: 'merchant', name: '旅行商人', w: 26, from: 55, max: 9, life: 50 },
  { id: 'affixShop', name: '词条商人', w: 22, from: 90, max: 8, life: 50 },
  { id: 'goblin', name: '宝箱怪', w: 13, from: 40, max: 6, life: 16 },
  { id: 'altar', name: '战意祭坛', w: 11, from: 70, max: 5, life: 40 },
  { id: 'chaos', name: '混沌商人', w: 12, from: 150, max: 4, life: 45 },
  { id: 'wizard', name: '秘法试炼', w: 8, from: 170, max: 2, life: 45 },
  { id: 'meteor', name: '陨星坠落', w: 7, from: 200, max: 2, life: 120 },
];
export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

const NPC_LOOK = {
  merchant: { tile: 85, color: '#ffd76a', tag: '商' },
  affixShop: { tile: 99, color: '#c9a0ff', tag: '词' },
  chaos: { tile: 100, color: '#ff4a8a', tag: '混', tint: 'rgba(255,40,120,0.35)' },
  wizard: { tile: 84, color: '#7fd4ff', tag: '秘' },
  altar: { tile: -1, color: '#ff9a3a', tag: '坛' },
  chest: { tile: 91, color: '#ffe08a', tag: '宝' },
};

export class Events {
  constructor(run) {
    this.run = run;
    this.rng = run.rng;
    this.next = CONFIG.events.first + this.rng() * 15;
    this.count = {};
    this.trial = null;
    this.log = [];
  }

  get world() {
    return this.run.world;
  }

  active() {
    return this.world.npcs.filter((n) => !n.gone).length;
  }

  update(dt) {
    const run = this.run;
    const w = this.world;
    const t = run.t;
    if (t >= this.next && this.active() < CONFIG.events.maxActive) {
      this.next = t + CONFIG.events.every[0] + this.rng() * (CONFIG.events.every[1] - CONFIG.events.every[0]);
      const pool = EVENTS.filter((e) => t >= e.from && (this.count[e.id] || 0) < e.max && !(run.boss && (e.id === 'meteor' || e.id === 'wizard')) && !(e.id === 'wizard' && this.trial));
      // 商人更常见：玩家金币越多，商人权重越高（不一定找得到，所以多给几次机会）
      const coins = run.coins;
      const pick = this.rng.weighted(pool, (e) => e.w * (e.id === 'merchant' || e.id === 'affixShop' ? 1 + Math.min(1.5, coins / 150) : 1));
      if (pick) this.spawn(pick);
    }
    const p = w.player;
    for (const n of w.npcs) {
      n.t += dt;
      if (n.gone) {
        n.fade += dt;
        continue;
      }
      if (n.life !== Infinity && n.t > n.life && !n.busy) this.leave(n);
      const d2 = (n.x - p.x) ** 2 + (n.y - p.y) ** 2;
      n.near = d2 < (n.r + 26) ** 2;
      if (n.needLeave && !n.near) n.needLeave = false;
      if (n.kind === 'altar') this.altarTick(n, dt, n.near);
      else if (n.kind === 'chest') this.chestTick(n);
      else if (n.near && !n.used && !n.busy && !n.needLeave && !run.modal && n.t > 0.5) this.interact(n);
    }
    w.npcs = w.npcs.filter((n) => !(n.gone && n.fade > 0.8));
    if (this.trial) this.trialTick(dt);
    if (this.meteor) this.meteorTick(dt);
    // 宝箱怪：超时逃走
    for (const e of w.enemies) {
      if (e.goblin && e.alive && t - e.goblin.t0 > e.goblin.life) {
        e.alive = false;
        if (w.fxOn) w.fxBurst(e.x, e.y, 'blink', 18, 180);
        this.run.host.banner('宝箱怪逃走了');
      }
    }
  }

  // 生成位置：玩家附近 260~360 像素，屏幕外一点点，需要走过去
  spot(min = 260, max = 360) {
    const p = this.world.player;
    const a = this.rng() * TAU;
    const r = min + this.rng() * (max - min);
    return { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
  }

  addNpc(kind, pos, extra = {}) {
    const look = NPC_LOOK[kind] || NPC_LOOK.merchant;
    const n = { id: kind + Math.floor(this.rng() * 1e9), kind, x: pos.x, y: pos.y, r: 14, t: 0, fade: 0, life: Infinity, used: false, busy: false, gone: false, near: false, ...look, ...extra };
    this.world.npcs.push(n);
    return n;
  }

  leave(n) {
    if (n.gone) return;
    n.gone = true;
    n.fade = 0;
    if (this.world.fxOn) this.world.fxBurst(n.x, n.y, 'blink', 14, 140);
  }

  spawn(ev) {
    const run = this.run;
    // 天降神兵：极低概率把这次事件换成一个赤红神兵宝箱（每局最多一次）
    if (!this.godsent && run.rng() < CONFIG.rares.eventGodsend) {
      this.godsent = true;
      ev = { id: 'godsend', name: '天降神兵' };
    }
    this.count[ev.id] = (this.count[ev.id] || 0) + 1;
    this.log.push([run.t, ev.id]);
    run.events.push([run.t, 'event', ev.id]);
    const w = this.world;
    switch (ev.id) {
      case 'merchant':
      case 'affixShop':
      case 'chaos':
        this.addNpc(ev.id, this.spot(), { life: ev.life, name: ev.name });
        run.host.banner(`${ev.name}出现在附近`, 'event');
        break;
      case 'wizard':
        this.addNpc('wizard', this.spot(240, 320), { life: ev.life, name: '秘法师' });
        run.host.banner('秘法师在等待挑战者', 'event');
        break;
      case 'altar':
        this.addNpc('altar', this.spot(220, 320), { life: ev.life, name: '战意祭坛', r: 22, charge: 0 });
        run.host.banner('附近出现了战意祭坛', 'event');
        break;
      case 'goblin': {
        const d = run.director;
        const def = SPECIALS.goblin;
        const pos = this.spot(200, 260);
        const e = w.spawnEnemy(def, { hp: d.S * 5, dmg: 0 }, pos, { r: def.r, spd: def.spd, tile: def.tile, name: def.name, elite: true });
        e.goblin = { t0: run.t, life: ev.life, nextDrop: 0.92 };
        e.chest = false;
        run.host.banner('宝箱怪！别让它跑了', 'event');
        break;
      }
      case 'meteor':
        this.startMeteor();
        break;
      case 'godsend': {
        const n = this.addNpc('chest', this.spot(180, 240), { name: '赤红神兵', red: true, r: 16, color: '#ff3a46' });
        n.godsend = true;
        run.host.banner('天降神兵', 'mythic');
        if (w.fxOn) w.flash = { color: '#ff3a46', t: 0, dur: 0.6, radial: true };
        break;
      }
    }
    w.sound('event');
  }

  interact(n) {
    const run = this.run;
    n.busy = true;
    switch (n.kind) {
      case 'merchant':
        run.openShop('merchant', n);
        break;
      case 'affixShop':
        run.openShop('affix', n);
        break;
      case 'chaos':
        run.openPact(n);
        break;
      case 'wizard':
        run.openModal({ type: 'trialAsk', npc: n });
        break;
    }
  }

  // 商店 / 契约 / 试炼询问关闭后调用
  done(n, used = true) {
    if (!n) return;
    n.busy = false;
    if (used) {
      n.used = true;
      this.leave(n);
    } else {
      // 没买东西：NPC 留在原地，玩家走开再回来可以再次打开
      n.needLeave = true;
    }
  }

  // ------------------------------------------------------------ 战意祭坛
  altarTick(n, dt, near) {
    if (n.used) return;
    if (near) {
      n.charge += dt;
      if (n.charge >= 2) {
        n.used = true;
        this.run.altarBlessing(n);
        this.leave(n);
      }
    } else n.charge = Math.max(0, n.charge - dt * 2);
  }

  // ------------------------------------------------------------ 秘法试炼
  startTrial(n) {
    const run = this.run;
    const w = this.world;
    const d = run.director;
    const def = SPECIALS.trial;
    const waves = 2 + (run.t > 420 ? 1 : 0);
    this.trial = { npc: n, x: n.x, y: n.y, R: 170, t: 0, limit: 40, wave: 0, waves, ids: [], def, nextWave: 0 };
    n.busy = true;
    n.trial = true;
    run.host.banner('试炼开始：击败所有守卫', 'event');
    w.sound('boss');
    void d;
  }

  trialTick(dt) {
    const T = this.trial;
    const run = this.run;
    const w = this.world;
    T.t += dt;
    const alive = T.ids.filter((id) => w.enemies.some((e) => e.id === id && e.alive)).length;
    if (alive === 0 && T.wave < T.waves && T.t >= T.nextWave) {
      T.wave++;
      const d = run.director;
      const comp = d.composition(run.t);
      const n = 3 + T.wave;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + this.rng();
        const pos = { x: T.x + Math.cos(a) * T.R * 0.8, y: T.y + Math.sin(a) * T.R * 0.8 };
        const hp = d.S * T.def.hpSec * (0.8 + 0.2 * T.wave);
        const e = w.spawnEnemy(T.def, { hp, dmg: (d.out.a * T.def.dmg) / comp.dmgNorm }, pos, { elite: true, scale: T.def.scale, r: T.def.r, spd: T.def.spd, tile: T.def.tile, name: T.def.name, tint: T.def.tint });
        e.chest = false;
        e.trialGuard = true;
        T.ids.push(e.id);
        if (w.fxOn) w.fxRing(pos.x, pos.y, 26, '#7fd4ff', 0.4, 3);
      }
      T.nextWave = T.t + 1.5;
    }
    if (alive === 0 && T.wave >= T.waves) {
      this.trial = null;
      T.npc.trial = false;
      this.leave(T.npc);
      run.trialWon();
      return;
    }
    if (T.t > T.limit) {
      for (const e of w.enemies) if (T.ids.includes(e.id)) e.alive = false;
      this.trial = null;
      T.npc.trial = false;
      this.leave(T.npc);
      run.host.banner('试炼失败');
      run.coins += 10;
    }
  }

  // ------------------------------------------------------------ 陨星坠落
  startMeteor() {
    const run = this.run;
    const w = this.world;
    const pos = this.spot(230, 300);
    this.meteor = { x: pos.x, y: pos.y, t: 0, fall: 2.6, landed: false, ids: [], chest: null };
    w.marks.push({ x: pos.x, y: pos.y, r: 90, t: 0, dur: 2.6, color: '#ff8a3a' });
    run.host.banner('陨星坠落！', 'event');
  }

  meteorTick(dt) {
    const M = this.meteor;
    const run = this.run;
    const w = this.world;
    M.t += dt;
    if (!M.landed && M.t >= M.fall) {
      M.landed = true;
      // 冲击：伤害周围敌人和玩家（玩家只受少量伤害），留下陨坑
      w.explosion(M.x, M.y, 90, run.director.out.h * 3, { active: true, crit: false, explode: false, burn: false, noBuild: true }, '#ff8a3a');
      const p = w.player;
      if ((p.x - M.x) ** 2 + (p.y - M.y) ** 2 < 90 * 90) w.damagePlayer(p.maxHp * 0.15, { meteor: true });
      w.shake = 18;
      if (w.fxOn) {
        w.flash = { color: '#ffb060', t: 0, dur: 0.5, radial: true };
        w.fxBurst(M.x, M.y, 'fire', 40, 320);
        w.fxRing(M.x, M.y, 140, '#ffb060', 0.7, 6);
      }
      w.sound('boom');
      w.craters = w.craters || [];
      M.crater = { x: M.x, y: M.y, R: 80, t: 0, fade: -1 };
      w.craters.push(M.crater);
      // 守卫：一群没见过的异变体，或一只陨星守护者
      const d = run.director;
      const comp = d.composition(run.t);
      if (this.rng() < 0.45) {
        const def = SPECIALS.meteorBoss;
        const e = w.spawnEnemy(def, { hp: d.S * def.hpSec * (1 + run.diff.d * 0.5), dmg: (d.out.a * def.dmg) / comp.dmgNorm }, { x: M.x, y: M.y + 10 }, { elite: true, scale: def.scale, r: def.r, spd: def.spd, tile: def.tile, name: def.name, tint: def.tint });
        e.chest = false;
        e.guard = true;
        M.ids.push(e.id);
        run.host.banner('陨星守护者苏醒了', 'boss');
      } else {
        const a = ENEMIES[Math.floor(this.rng() * ENEMIES.length)];
        const b = ENEMIES[Math.floor(this.rng() * ENEMIES.length)];
        const def = d.mutantOf(a, b === a ? ENEMIES[(ENEMIES.indexOf(a) + 3) % ENEMIES.length] : b);
        const n = 10 + Math.floor(this.rng() * 5);
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * TAU;
          const st = d.statsFor(def, comp);
          const e = w.spawnEnemy(def, { hp: st.hp * 2.2, dmg: st.dmg * 1.2 }, { x: M.x + Math.cos(ang) * 50, y: M.y + Math.sin(ang) * 50 });
          e.guard = true;
          M.ids.push(e.id);
        }
        run.host.banner(`陨坑里爬出了${def.name}`, 'event');
      }
      M.chest = this.addNpc('chest', { x: M.x, y: M.y }, { name: '陨星宝箱', locked: true, r: 16 });
    }
    if (M.landed && M.chest) {
      const alive = M.ids.some((id) => w.enemies.some((e) => e.id === id && e.alive));
      if (!alive && M.chest.locked) {
        M.chest.locked = false;
        run.host.banner('陨星宝箱解封了', 'event');
        w.sound('powerup');
      }
      if (M.chest.gone && M.crater.fade < 0) M.crater.fade = 0;
    }
    if (M.crater && M.crater.fade >= 0) {
      M.crater.fade += dt;
      if (M.crater.fade > 8) {
        w.craters = w.craters.filter((c) => c !== M.crater);
        this.meteor = null;
      }
    }
  }

  chestTick(n) {
    if (n.locked || n.used || !n.near || this.run.modal) return;
    n.used = true;
    if (n.godsend) this.run.openGodsend(n);
    else this.run.openLegend(n);
  }
}

