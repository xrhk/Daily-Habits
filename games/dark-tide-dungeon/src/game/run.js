// 一局游戏：串起世界、导演、评分、奖励节奏和弹窗流程。不依赖 DOM。
// host 接口（浏览器 UI 或模拟器机器人实现）：
//   host.show(modal)   modal.type: levelup（含 comeback 绝境卡）| bagFull | activeFull | trial | chest | over
//                      | shop（商人 / 词条商人）| pact（混沌契约）| trialAsk（秘法试炼询问）| boon（秘法恩赐）| legend（传说武器）
//   host.banner(text, kind)  顶部提示；kind: 'comeback' | 'boss' | 'affix' | undefined
//   host.loot(info)    宝箱开出的东西（不弹窗、不暂停，只做一个不挡视线的提示）
//                      info = { items, big, n }
import { CONFIG } from '../config.js';
import { makeRng } from '../core/util.js';
import { WEAPONS, WEAPON_BY_ID } from '../data/weapons.js';
import { ACTIVE_BY_ID } from '../data/actives.js';
import { AFFIX_BY_ID } from '../data/affixes.js';
import { ELITES, BOSSES } from '../data/enemies.js';
import { computeStats, dominanceOf } from './stats.js';
import { RED_BY_ID, redOf } from '../data/artifacts.js';
import { evaluate, Correction, activeCd, weaponTheory, swarmCore, weaponReach, SINGLE, rhoAt, monsterSpeedAt } from './rating.js';
import { Director } from './director.js';
import { World } from './world.js';
import { Events } from './events.js';
import { buildOffers, buildComebackOffers, rollChest, buildShop, buildAffixShop, buildPacts, buildBoons, buildLegends, pickRed } from './rewards.js';
import { weaponTitle } from './naming.js';
import { legendOf } from '../data/boons.js';

const RW = CONFIG.rewards;
const CB = CONFIG.comeback;
const BOSS_PLAN = [
  [CONFIG.run.miniBossAt[0], 'mini1'],
  [CONFIG.run.miniBossAt[1], 'mini2'],
  [CONFIG.run.finalBossAt, 'final'],
];

export class Run {
  constructor(o) {
    this.opts = o;
    this.seed = o.seed ?? (Date.now() & 0x7fffffff);
    this.rng = makeRng(this.seed);
    this.diff = CONFIG.difficulties.find((d) => d.id === o.diff) || CONFIG.difficulties[1];
    const meta = o.meta || {};
    this.unlocked = o.unlocked || WEAPONS.filter((w) => !w.unlock).map((w) => w.id);
    this.loadout = {
      weapon: WEAPON_BY_ID[o.weapon] || WEAPONS[0],
      affixes: {},
      relics: [],
      actives: [null, null],
      meta,
      bag: CONFIG.bag.start + (meta.bag || 0),
      perks: {},
      pacts: [],
      boons: [],
      rares: [],
    };
    this.dominance = 1;
    this.host = o.host || { show() {}, banner() {} };
    this.world = new World(this, { fx: o.fx, sound: o.sound, viewW: o.viewW, viewH: o.viewH });
    this.world.banner = (s) => this.host.banner && this.host.banner(s);
    this.director = new Director(this);
    this.corr = new Correction();
    this.corrS = new Correction(CONFIG.rating.correctionS);
    this.engagedS = false;
    this.thS = 0;
    this.t = 0;
    this.level = 1;
    this.xp = 0;
    this.need = CONFIG.xp.need(1);
    this.kills = 0;
    this.coins = 0;
    this.coinsTotal = 0; // 本局累计拾取的金币（商店花掉也不影响结算）
    this.weaponPity = 0;
    this.pendingLevels = 0; // 攒着没用的升级次数（点 HUD 上的升级按钮使用）
    this.levelSession = false; // 正在连续升级（选完一张自动弹下一张）
    this.reactions = 0;
    this.danger = false;
    this.struggling = false;
    this.pHist = [];
    this.histT = 0;
    this.dmgTaken = 0;
    this.dmgDealt = 0;
    this.rerolls = CONFIG.offers.rerolls + (meta.reroll || 0);
    this.pity = 0;
    this.buffs = [];
    this.cds = [0, 0];
    this.modal = null;
    this.queue = [];
    this.trial = null;
    this.over = false;
    this.won = false;
    this.winAt = 0;
    this.lastReward = 0;
    this.lastBig = 0;
    this.nextElite = RW.eliteEvery[0] + this.rng() * (RW.eliteEvery[1] - RW.eliteEvery[0]);
    this.bossIdx = 0;
    this.boss = null;
    this.bossesKilled = 0;
    this.dps = 0;
    this.dpsBucket = 0;
    this.dpsT = 0;
    this.maxDps = 0;
    this.rateT = 0;
    this.densT = 0;
    this.engaged = false;
    this.thNow = 0;
    this.rho = CONFIG.rating.rho;
    this.autoCast = !!o.autoCast;
    // 绝境逢生
    this.recentHurt = []; // [时间, 伤害]
    this.cbNext = CB.firstAfter;
    this.cbRolled = false;
    this.cbRetry = 0;
    this.comebacks = 0;
    // 连杀
    this.combo = 0;
    this.maxCombo = 0;
    this.lastKillT = -9;
    this.procs = 0;
    this.events = []; // 模拟器统计用：[时间, 类型, 数据]
    this.ev = new Events(this);
    this.refresh();
    this.world.equip(this.loadout.weapon, this.st);
    this.world.player.hp = this.st.maxHp;
    this.world.player.maxHp = this.st.maxHp;
  }

  get ratio() {
    return this.corr.ratio;
  }

  get rhoStd() {
    return rhoAt(this.t);
  }

  get gainOpts() {
    return { ratio: this.ratio, ratioS: this.corrS.ratio, rho: this.rhoStd, mspd: monsterSpeedAt(this.t), hMul: this.hMul };
  }

  // 预计小怪血量用的倍率：难度 × 追赶延迟（导演就是这么刷怪的）
  get hMul() {
    const o = this.director ? this.director.out : null;
    return (1 + this.diff.d) * (o ? o.lag * (1 - o.relief) : 1);
  }

  // 当前武器的显示名（按词条命名）
  get weaponName() {
    return weaponTitle(this.loadout.weapon, this.loadout.affixes);
  }

  gainCoins(v) {
    const n = Math.round(v * this.st.gold);
    this.coins += n;
    this.coinsTotal += n;
    return n;
  }

  // 应用一个奖励并登记追赶延迟：怪物先按奖励前的玩家战力出怪，随机一段时间后才追上
  withLag(kind, fn) {
    const before = this.ratingDir.P;
    const r = fn();
    this.refresh();
    const gain = this.ratingDir.P / Math.max(1e-6, before) - 1;
    this.director.addLag(kind, gain);
    return r;
  }

  buffMods() {
    const out = [];
    for (const b of this.buffs) out.push(...b.mods);
    return out;
  }

  addBuff(id, mods, dur) {
    const b = this.buffs.find((x) => x.id === id);
    if (b) b.t = Math.max(b.t, dur);
    else this.buffs.push({ id, mods, t: dur, dur });
    this.refresh();
  }

  // 重新计算属性与评分（配装变化、增益变化、定时刷新时调用）
  refresh() {
    const L = this.loadout;
    const prevMax = this.st ? this.st.maxHp : null;
    const prevWeapon = this.st ? this.world.weapon : null;
    this.dominance = dominanceOf(L);
    this.stBase = computeStats(L);
    this.st = this.buffs.length ? computeStats(L, { buffs: this.buffMods() }) : this.stBase;
    // 子弹颜色跟着武器名字的颜色走（词条越多，越偏向主词条的颜色）
    const title = weaponTitle(L.weapon, L.affixes);
    this.stBase.color = title.color;
    this.st.color = title.color;
    const rho = this.rhoStd;
    const ratioS = this.corrS.ratio;
    const mspd = monsterSpeedAt(this.t);
    const hMul = this.hMul;
    this.rating = evaluate(L, { ratio: this.ratio, ratioS, st: this.stBase, rho, mspd, hMul });
    this.ratingDir = evaluate(L, { meta: false, ratio: this.ratio, ratioS, rho, mspd, hMul });
    this.director.setPlayer(this.ratingDir);
    const w = this.world;
    if (prevWeapon && prevWeapon !== L.weapon) w.equip(L.weapon, this.st);
    w.st = this.st;
    if (prevMax != null) {
      const p = w.player;
      if (this.st.maxHp > prevMax) p.hp += this.st.maxHp - prevMax;
      p.maxHp = this.st.maxHp;
      p.hp = Math.min(p.hp, p.maxHp);
    }
  }

  // ------------------------------------------------------------ 主循环
  update(dt, input) {
    if (this.over || this.modal) return;
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const t = this.t;

    if (this.buffs.length) {
      let expired = false;
      for (const b of this.buffs) {
        b.t -= dt;
        if (b.t <= 0) expired = true;
      }
      if (expired) {
        this.buffs = this.buffs.filter((b) => b.t > 0);
        this.refresh();
      }
    }
    for (let i = 0; i < this.cds.length; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);

    this.world.update(dt, input);
    if (this.over) return;

    // 实测校正：每 0.25 秒测一次作用半径内的密度，算该密度下的理论核心均伤
    this.densT -= dt;
    if (this.densT <= 0) {
      this.densT = 0.25;
      const st = this.st;
      const w = this.loadout.weapon;
      const reach = weaponReach(st, w);
      const p = this.world.player;
      const n = this.world.countNear(p.x, p.y, reach);
      this.rho = n / (Math.PI * reach * reach);
      this.engaged = n >= CONFIG.rating.correction.engagedMin;
      const Sw = weaponTheory(st, w, SINGLE);
      // 双持 / 幻身也走武器行为，实测伤害里有它们，分母也要算上
      this.thNow = swarmCore(st, w, this.rho, this.rating.hSelf, Sw) * (1 + 0.85 * (st.dual || 0) + 0.6 * (st.clone || 0));
      // 单体校正：射程内有精英或 Boss 时，按理论单体均伤采样
      let big = false;
      for (const e of this.world.enemies) {
        if (e.alive && (e.boss || e.elite) && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= reach * reach) {
          big = true;
          break;
        }
      }
      this.engagedS = big;
      this.thS = this.rating.coreS;
    }
    this.corr.tick(dt, this.engaged, this.thNow);
    this.corrS.tick(dt, this.engagedS, this.thS);

    this.dpsT += dt;
    if (this.dpsT >= 1) {
      this.dps = this.dps * 0.8 + (this.dpsBucket / this.dpsT) * 0.2;
      this.maxDps = Math.max(this.maxDps, this.dps);
      this.dpsBucket = 0;
      this.dpsT = 0;
    }

    this.rateT -= dt;
    if (this.rateT <= 0) {
      this.rateT = 0.5;
      this.refresh();
    }

    this.director.update(dt, t);
    this.director.spawnTick(dt, t, this.world, !!this.boss);
    this.ev.update(dt);

    // 濒危 / 吃力判定（影响救命卡和幽影镜的出现率）
    {
      const p = this.world.player;
      const since = t - CB.window;
      let recent = 0;
      for (const r of this.recentHurt) if (r[0] >= since) recent += r[1];
      this.danger = p.hp < p.maxHp * CONFIG.rescue.hpFrac || recent > p.maxHp * CONFIG.rescue.recentDmg;
      this.histT -= dt;
      if (this.histT <= 0) {
        this.histT = 5;
        this.pHist.push([t, this.ratingDir.P]);
        while (this.pHist.length && this.pHist[0][0] < t - CONFIG.struggle.window) this.pHist.shift();
      }
      const old = this.pHist[0];
      const slow = old && t - old[0] > CONFIG.struggle.window * 0.8 && this.ratingDir.P / old[1] - 1 < CONFIG.struggle.slowGrowth;
      this.struggling = slow || p.hp < p.maxHp * CONFIG.struggle.hpFrac;
    }

    // 奖励节奏兜底：太久没奖励就在身边刷一个小奖励；太久没大奖励就刷带宝箱的精英
    if (t - this.lastReward > RW.smallGuarantee + 6) {
      const p = this.world.player;
      const a = this.rng() * Math.PI * 2;
      this.dropSmall(p.x + Math.cos(a) * 70, p.y + Math.sin(a) * 70);
    }
    // 大奖励保底：普通时段刷宝箱精英；Boss 战期间直接在身边掉一个宝箱（Boss 战可能很长）
    // 场上已有没捡的宝箱：超时后自动飞向玩家（防止漏捡导致长时间没奖励）
    if (t - this.lastBig > RW.bigGuarantee + 8) {
      for (const k of this.world.pickups) if (k.kind === 'chest') k.pull = true;
    }
    // 普通时段先刷一只宝箱精英；精英 20 秒还没被打掉、或者正在打 Boss，就直接把宝箱送到身边
    if (t - this.lastBig > RW.bigGuarantee) {
      if (this.boss || t - this.lastBig > RW.bigGuarantee + 20) {
        const p = this.world.player;
        const a = this.rng() * Math.PI * 2;
        const ch = this.world.addPickup('chest', p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60, 1);
        if (ch) ch.pull = true;
        this.lastBig = t;
      } else if (!this.bigEliteAt || t - this.bigEliteAt > 20) {
        this.spawnElite();
        this.bigEliteAt = t;
      }
    }
    if (t >= this.nextElite) {
      this.nextElite = t + RW.eliteEvery[0] + this.rng() * (RW.eliteEvery[1] - RW.eliteEvery[0]);
      if (!this.boss) this.spawnElite();
    }

    if (this.trial) {
      this.trial.t -= dt;
      if (this.trial.t <= 0 && !this.modal) this.openModal({ type: 'trial', trial: this.trial, dpsNew: this.trial.dmg / CONFIG.trialSeconds, dpsOld: this.trial.dpsBefore });
    }

    if (this.bossIdx < BOSS_PLAN.length && t >= BOSS_PLAN[this.bossIdx][0]) {
      this.spawnBoss(BOSS_PLAN[this.bossIdx][1]);
      this.bossIdx++;
    }
    if (this.boss && this.boss.boss.def.id === 'final' && !this.boss.boss.enraged && t - this.boss.boss.t0 > CONFIG.run.bossEnrageAfter) {
      this.boss.boss.enraged = true;
      this.boss.dmg *= 1.5;
      this.host.banner('Boss 狂暴！');
    }
    if (this.winAt && t >= this.winAt) this.finish(true);

    this.checkComeback(dt);
    // 绝境卡延迟约 0.35 秒（游戏时间，子弹时间下约 1 秒真实时间）弹出，先让玩家看到冲击波
    if (this.cbPending && this.t >= this.cbPending.t && !this.modal) {
      const c = this.cbPending;
      this.cbPending = null;
      this.queue.unshift({ type: 'levelup', comeback: true, offers: c.offers, rerolls: 0, weak: c.offers.weak });
      this.openNext();
    }
    if (this.t - this.lastKillT > 1.6) this.combo = 0;

    if (this.autoCast) this.autoUseActives();
  }

  // ------------------------------------------------------------ 绝境逢生
  // 血量低且压力大时，有概率触发：冲击波推开敌人、回血、短暂无敌、怪物强度大幅下调，
  // 并给一次“命运垂青”选卡（针对当前短板，双倍效果）。每局还有一次致命一击时的死里逃生。
  checkComeback(dt) {
    const p = this.world.player;
    // 脱离危险（血量回到一半以上）或者超过重掷时间，下次濒危可以重新掷骰子
    if (this.cbRolled && (p.hp > p.maxHp * 0.5 || this.t > this.cbRetry)) this.cbRolled = false;
    if (this.t < this.cbNext || this.over || this.modal) return;
    if (p.hp > p.maxHp * CB.hpFrac) return;
    const since = this.t - CB.window;
    while (this.recentHurt.length && this.recentHurt[0][0] < since) this.recentHurt.shift();
    let recent = 0;
    for (const r of this.recentHurt) recent += r[1];
    const crowd = this.world.countNear(p.x, p.y, CB.crowdR);
    const pressure = recent >= p.maxHp * CB.pressureDmg || crowd >= CB.crowd || (this.boss && recent >= p.maxHp * 0.2);
    if (!pressure) return;
    if (this.cbRolled) return; // 这次濒危已经掷过骰子了
    this.cbRolled = true;
    this.cbRetry = this.t + CB.retryAfter;
    if (this.rng() < this.comebackChance) this.triggerComeback('low');
    else this.events.push([this.t, 'comebackMiss']);
  }

  // 第 n 次命运垂青的概率：1、0.1、0.01、0.001……
  get comebackChance() {
    return CB.firstChance * Math.pow(CB.decay, this.comebacks);
  }

  // 致命一击：同样按命运垂青的概率掷一次，成功就保留 1 点生命并触发
  onLethal() {
    if (this.t < 20 || this.over) return false;
    if (this.rng() >= this.comebackChance) return false;
    this.world.player.hp = 1;
    this.triggerComeback('lethal');
    return true;
  }

  triggerComeback(reason) {
    const w = this.world;
    const p = w.player;
    this.comebacks++;
    this.cbNext = this.t + CB.cooldown[0] + this.rng() * (CB.cooldown[1] - CB.cooldown[0]);
    w.shockwave(CB.shockR, CB.shockForce, 0.25);
    w.healPlayer(Math.max(p.maxHp * CB.heal, p.maxHp * 0.5 - p.hp));
    p.inv = Math.max(p.inv, CB.inv);
    this.director.addRelief('comeback');
    // 散落一圈经验宝石，捡完很快又能升级
    const need = Math.max(4, Math.round(this.need * CB.gemFrac));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      w.addPickup('gem', p.x + Math.cos(a) * 46, p.y + Math.sin(a) * 46, Math.max(1, Math.round(need / 10)));
    }
    w.slowmo(0.9, 0.2);
    w.flash = { color: '#ffd76a', t: 0, dur: 0.6, radial: true };
    w.sound('comeback');
    this.host.banner(reason === 'lethal' ? '死里逃生' : '绝境逢生', 'comeback');
    this.events.push([this.t, 'comeback', reason]);
    const offers = buildComebackOffers(this);
    if (offers.length) this.cbPending = { offers, t: this.t + 0.35 };
  }

  // ------------------------------------------------------------ 战斗回调
  onDealt(dealt, src, e) {
    this.dmgDealt += dealt;
    this.dpsBucket += dealt;
    // 校正只统计武器本身打普通小怪的伤害（理论值描述的就是小怪群）。
    // 不计：主动道具、Boss / 精英、额外效果（熔岩、天罚、圣环……单独计入评分）、影子（不计入评分）
    const skip = src.active || src.extra || src.tag === 'shadow';
    if (!skip && !(e && (e.boss || e.elite))) this.corr.add(dealt);
    if (!skip && e && (e.boss || e.elite)) this.corrS.add(dealt);
    // 宝箱怪：每掉 8% 生命掉一把金币
    if (e && e.goblin && e.alive && e.hp / e.maxHp < e.goblin.nextDrop) {
      e.goblin.nextDrop -= 0.08;
      this.world.addPickup('coin', e.x, e.y, 4 + Math.floor(this.rng() * 5));
    }
    if (this.trial) this.trial.dmg += dealt;
  }

  onHurt(amount) {
    this.dmgTaken += amount;
    this.recentHurt.push([this.t, amount]);
    if (this.recentHurt.length > 60) this.recentHurt.shift();
  }

  onStatus() {
    this.procs++;
  }

  onReaction() {
    this.reactions++;
  }

  onDeath() {
    this.finish(false);
  }

  onKill(e) {
    this.kills++;
    this.combo = this.t - this.lastKillT < 1.6 ? this.combo + 1 : 1;
    this.lastKillT = this.t;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const w = this.world;
    if (e.goblin) {
      w.addPickup('chest', e.x, e.y, 2);
      w.addPickup('dice', e.x + 10, e.y, 1);
      for (let i = 0; i < 4; i++) w.addPickup('coin', e.x + (this.rng() - 0.5) * 30, e.y + (this.rng() - 0.5) * 30, 6);
      this.host.banner('宝箱怪被击倒了', 'event');
      return;
    }
    if (e.boss) {
      this.bossesKilled++;
      w.addPickup('chest', e.x, e.y, 3);
      this.gainCoins(30);
      this.director.addRelief('chest', 0.1);
      this.events.push([this.t, 'bossKill', e.boss.def.id]);
      if (e.boss.def.id === 'final') this.winAt = this.t + 1.5;
      this.boss = null;
      return;
    }
    if (e.elite) {
      w.addPickup('gem', e.x, e.y, e.xp);
      if (e.chest) w.addPickup('chest', e.x + 8, e.y, 1);
      return;
    }
    w.addPickup('gem', e.x, e.y, 1);
    if (this.rng() < RW.coinDrop) w.addPickup('coin', e.x + 6, e.y, 1 + Math.floor(this.rng() * 3));
    if (this.rng() < 0.002) w.addPickup('dice', e.x - 6, e.y, 1);
    const since = this.t - this.lastReward;
    const p = RW.smallBase + Math.max(0, (since - RW.smallRampStart) / (RW.smallGuarantee - RW.smallRampStart)) * 0.2;
    if (since >= RW.smallGuarantee || this.rng() < p) this.dropSmall(e.x, e.y);
  }

  dropSmall(x, y) {
    const p = this.world.player;
    const miss = 1 - p.hp / p.maxHp;
    let gems = 0;
    for (const k of this.world.pickups) if (k.kind === 'gem') gems++;
    const kinds = [
      ['coin', 40],
      ['potion', 6 + 60 * miss],
      ['magnet', 6 + gems * 0.15],
      ['bomb', 6],
      ['frenzy', 10],
    ];
    const k = this.rng.weighted(kinds, (x) => x[1])[0];
    this.world.addPickup(k, x, y, k === 'coin' ? 3 + Math.floor(this.rng() * 6) : 1);
    this.lastReward = this.t;
    this.events.push([this.t, 'drop', k]);
  }

  onPickup(k) {
    const w = this.world;
    const p = w.player;
    if (k.kind !== 'gem' && k.kind !== 'chest') this.events.push([this.t, 'small', k.kind]);
    switch (k.kind) {
      case 'gem':
        this.addXp(k.v);
        w.sound('gem');
        break;
      case 'coin':
        this.gainCoins(k.v);
        w.sound('coin');
        break;
      case 'dice':
        this.rerolls += k.v;
        this.host.banner(`重掷 +${k.v}`, 'affix');
        w.sound('powerup');
        break;
      case 'potion':
        w.healPlayer(p.maxHp * 0.25);
        w.sound('heal');
        break;
      case 'magnet':
        w.magnetAll = 1.5;
        this.director.addRelief('small');
        w.sound('magnet');
        break;
      case 'bomb':
        for (const e of w.enemies) {
          if (!e.alive) continue;
          if (Math.abs(e.x - p.x) > w.viewW * 0.6 || Math.abs(e.y - p.y) > w.viewH * 0.6) continue;
          if (e.boss || e.elite) w.hit(e, e.maxHp * 0.15, { active: true, crit: false, explode: false, burn: false });
          else {
            this.onDealt(e.hp, { active: true });
            e.hp = 0;
            w.kill(e);
          }
        }
        w.shake = 10;
        if (w.fxOn) w.fxRing(p.x, p.y, Math.max(w.viewW, w.viewH) * 0.6, '#ffffff', 0.45);
        this.director.addRelief('small');
        w.sound('boom');
        break;
      case 'frenzy':
        this.addBuff('rush', [{ s: 'rate', pct: 0.6 }, { s: 'speed', pct: 0.2 }], 8);
        this.director.addRelief('small');
        this.host.banner('狂热：攻速 +60%');
        w.sound('powerup');
        break;
      case 'chest':
        this.lastBig = this.t;
        this.lastReward = this.t;
        this.openChest({ bonus: k.v >= 2 ? 1 : 0, big: k.v >= 3, n: k.v === 2 ? 3 : 0 });
        break;
    }
  }

  addXp(v) {
    this.xp += v * this.st.xp;
    while (this.xp >= this.need) {
      this.xp -= this.need;
      this.level++;
      this.need = CONFIG.xp.need(this.level);
      this.pendingLevels++;
      // 后期自动送行囊格子
      const B = CONFIG.bag;
      if (this.level >= B.grantFrom && (this.level - B.grantFrom) % B.grantEvery === 0) {
        this.loadout.bag++;
        this.host.banner('行囊 +1', 'affix');
      }
      this.lastReward = this.t;
      this.lastBig = this.t;
      this.events.push([this.t, 'level', this.level]);
      if (this.world.fxOn) this.world.levelBurst();
      this.world.sound('ding');
    }
    this.openNext();
  }

  // ------------------------------------------------------------ 升级：攒着的升级次数，点按钮进入连续升级
  makeLevelModal() {
    const m = { type: 'levelup', session: true };
    m.lucky = this.rng() < RW.luckyLevel;
    m.offers = buildOffers(this, m.lucky);
    m.rerolls = this.rerolls;
    return m;
  }

  // 打开升级界面。返回是否成功打开
  openLevelUp() {
    if (this.modal || this.over || this.pendingLevels <= 0) return false;
    const m = this.makeLevelModal();
    if (!m.offers.length) {
      this.pendingLevels--;
      this.gainCoins(10);
      return this.openLevelUp();
    }
    this.levelSession = true;
    this.openModal(m);
    return true;
  }

  // 选几张就先回去打：剩下的升级次数保留
  endLevelSession() {
    const m = this.modal;
    this.levelSession = false;
    if (m && m.type === 'levelup' && !m.comeback) {
      this.modal = null;
      this.openNext();
    }
  }

  // 一张卡用掉之后：连续升级中且还有次数，就直接弹下一组
  afterLevelPick(m) {
    if (!m.comeback) this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    if (this.modal) return; // 背包满、主动栏满等后续弹窗
    if (this.queue.length) return this.openNext();
    if (this.levelSession && this.pendingLevels > 0) this.openLevelUp();
    else this.levelSession = false;
  }

  // ------------------------------------------------------------ 弹窗流程
  openModal(m) {
    this.modal = m;
    this.host.show(m);
  }

  openNext() {
    if (this.modal || this.over || !this.queue.length) return;
    const m = this.queue.shift();
    this.openModal(m);
  }

  // 宝箱：里面全是自动发放的东西，没有要选的，所以直接到账，只给一个不挡视线的提示。
  // 遗物满了、主动道具栏满了的情况 rollChest 本来就不会开出来（只开词条、强化、已有遗物升级）。
  openChest(o = {}) {
    const items = this.withLag('chest', () => rollChest(this, o.bonus || 0, o.n || 0));
    this.director.addRelief('chest', 0.04 * items.length);
    this.events.push([this.t, 'chest', items.length]);
    const w = this.world;
    w.sound('chest');
    if (w.fxOn) {
      const p = w.player;
      w.fxBurst(p.x, p.y, null, 14 + items.length * 6, 200, '#ffd76a');
      w.fxRing(p.x, p.y, 40 + items.length * 8, '#ffe08a', 0.45, 3);
    }
    if (this.host.loot) this.host.loot({ items, big: !!o.big, n: items.length });
    return items;
  }

  closeModal() {
    this.modal = null;
    if (this.queue.length) return this.openNext();
    // 背包满等弹窗处理完后，继续之前的连续升级
    if (this.levelSession && this.pendingLevels > 0) this.openLevelUp();
    else this.levelSession = false;
  }

  // 升级选卡
  pick(i) {
    const m = this.modal;
    if (!m || m.type !== 'levelup') return;
    const c = m.offers[i];
    if (!c) return;
    this.events.push([this.t, 'pick', c.kind + ':' + c.id, c.gain]);
    this.modal = null;
    if (c.kind !== 'weapon' && !m.comeback) this.director.addRelief(m.lucky ? 'chest' : 'levelUp', c.gain);
    if (c.kind === 'weapon') this.applyOffer(c);
    else if (c.kind === 'rare' || c.kind === 'red') this.withLag('legend', () => this.applyOffer(c));
    else this.withLag(m.lucky || m.comeback || c.jackpot ? 'chest' : 'levelUp', () => this.applyOffer(c));
    if (c.kind === 'affix' && this.host.banner) this.host.banner(`${c.name} ${c.double ? '+2' : 'Lv' + (this.loadout.affixes[c.id] || 1)}`, 'affix');
    // 换武器要先试用 10 秒：结束连续升级，剩下的次数留着
    if (c.kind === 'weapon') this.levelSession = false;
    this.afterLevelPick(m);
  }

  reroll() {
    const m = this.modal;
    if (!m || m.type !== 'levelup' || m.comeback || this.rerolls <= 0) return;
    this.rerolls--;
    m.offers = buildOffers(this, m.lucky);
    m.rerolls = this.rerolls;
    this.host.show(m);
  }

  // 丢弃：四张都不要，换一点金币和经验
  discard() {
    const m = this.modal;
    if (!m || m.type !== 'levelup') return;
    const g = this.gainCoins(CONFIG.offers.discardGold + this.level);
    this.events.push([this.t, 'discard']);
    this.modal = null;
    this.host.banner(`丢弃 · 金币 +${g}`);
    this.afterLevelPick(m);
  }

  // 应用一张卡。auto=true 表示宝箱自动发放（不会触发二次选择）
  applyOffer(c, auto = false) {
    const L = this.loadout;
    const k = c.double ? 2 : 1;
    switch (c.kind) {
      case 'affix':
        L.affixes[c.id] = (L.affixes[c.id] || 0) + k;
        break;
      case 'relic': {
        const o = L.relics.find((x) => x.id === c.id);
        // 绝境卡的遗物在背包满时附送一个槽位
        if (!o && c.freeSlot && L.relics.length >= L.bag) L.bag++;
        if (o) o.lvl += k;
        else if (L.relics.length < L.bag) L.relics.push({ id: c.id, lvl: k });
        else if (!auto) return this.openModal({ type: 'bagFull', offer: c });
        break;
      }
      case 'active': {
        const s = L.actives.findIndex((x) => x && x.id === c.id);
        if (s >= 0) L.actives[s].lvl++;
        else {
          const f = L.actives.findIndex((x) => !x);
          if (f >= 0) {
            L.actives[f] = { id: c.id, lvl: 1 };
            this.cds[f] = 1;
          } else if (!auto) return this.openModal({ type: 'activeFull', offer: c });
        }
        break;
      }
      case 'weapon':
        this.startTrial(c);
        break;
      case 'bag':
        L.bag += 1;
        break;
      case 'gold':
        this.gainCoins(c.v);
        break;
      case 'perk':
        L.perks[c.id] = (L.perks[c.id] || 0) + k;
        break;
      case 'dice':
        this.rerolls += c.v || 2;
        break;
      case 'heal': {
        const p = this.world.player;
        this.world.healPlayer(p.maxHp * 0.6, false, true);
        p.inv = Math.max(p.inv, 3);
        break;
      }
      case 'shield': {
        const p = this.world.player;
        p.shield = Math.max(p.shield, p.maxHp * 0.5);
        break;
      }
      case 'temper':
        for (const id of c.ids) L.affixes[id] += 1;
        break;
      case 'pact':
        if (!L.pacts.includes(c.id)) L.pacts.push(c.id);
        break;
      case 'boon':
        if (!L.boons.includes(c.id)) L.boons.push(c.id);
        break;
      case 'legend':
        L.weapon = c.def;
        L.affixes = { ...c.affixes };
        break;
      case 'red':
        L.weapon = c.def;
        L.affixes = { ...c.affixes };
        this.onMythic(c);
        break;
      case 'rare':
        if (!L.rares.includes(c.id)) L.rares.push(c.id);
        if (c.def.grade === 'mythic') this.onMythic(c);
        break;
    }
    this.refresh();
  }

  // 拿到神话：红色大字 + 金光，记录一下
  onMythic(c) {
    this.host.banner(c.name, 'mythic');
    this.events.push([this.t, 'mythic', c.id]);
    if (this.world.fxOn) {
      this.world.levelBurst(true);
      this.world.flash = { color: '#ff3a46', t: 0, dur: 0.8, radial: true };
    }
    this.world.sound('comeback');
  }

  // ------------------------------------------------------------ 商人 / 混沌商人 / 秘法试炼 / 陨星宝箱
  openShop(kind, npc) {
    const items = kind === 'affix' ? buildAffixShop(this) : buildShop(this);
    this.openModal({ type: 'shop', kind, npc, items, bought: 0 });
  }

  buy(i) {
    const m = this.modal;
    if (!m || m.type !== 'shop') return false;
    const it = m.items[i];
    if (!it || it.sold || this.coins < it.price) return false;
    // 行囊已满时买遗物：直接扩一格（商人附赠）
    const L = this.loadout;
    if (it.kind === 'relic' && !it.owned && L.relics.length >= L.bag) it.freeSlot = true;
    this.coins -= it.price;
    it.sold = true;
    m.bought++;
    this.withLag('shop', () => this.applyOffer(it, true));
    this.events.push([this.t, 'buy', it.kind + ':' + it.id]);
    this.world.sound('coin');
    this.host.show(m);
    return true;
  }

  leaveShop() {
    const m = this.modal;
    if (!m || m.type !== 'shop') return;
    this.ev.done(m.npc, m.bought > 0);
    this.closeModal();
  }

  openPact(npc) {
    this.openModal({ type: 'pact', npc, items: buildPacts(this) });
  }

  signPact(i) {
    const m = this.modal;
    if (!m || m.type !== 'pact') return;
    const c = i >= 0 ? m.items[i] : null;
    if (c) {
      this.withLag(c.mythic ? 'legend' : 'pact', () => this.applyOffer(c));
      if (c.mythic) this.onMythic(c);
      this.events.push([this.t, 'pact', c.id]);
      this.host.banner(`契约：${c.name}`, 'surge');
      this.world.sound('boss');
    }
    this.ev.done(m.npc, !!c);
    this.closeModal();
  }

  answerTrial(yes) {
    const m = this.modal;
    if (!m || m.type !== 'trialAsk') return;
    const n = m.npc;
    this.modal = null;
    if (yes) this.ev.startTrial(n);
    else this.ev.done(n, false);
    this.openNext();
  }

  trialWon() {
    const items = buildBoons(this);
    this.world.sound('comeback');
    this.host.banner('试炼通过', 'comeback');
    this.events.push([this.t, 'trialWon']);
    if (items.length) {
      this.queue.unshift({ type: 'boon', items });
      this.openNext();
    }
  }

  chooseBoon(i) {
    const m = this.modal;
    if (!m || m.type !== 'boon') return;
    const c = m.items[i];
    if (c) {
      this.withLag('boon', () => this.applyOffer(c));
      this.events.push([this.t, 'boon', c.id]);
    }
    this.closeModal();
  }

  openLegend(npc) {
    // 拿着赤红神兵时，陨星宝箱改成一个 5 件的大宝箱（不会把神兵换掉）
    if (this.loadout.weapon.red) {
      this.ev.leave(npc);
      this.openChest({ bonus: 2, big: true, n: 5 });
      return;
    }
    const items = buildLegends(this).map((c) => (c.kind === 'red' ? c : { ...c, kind: 'legend' }));
    this.openModal({ type: 'legend', npc, items });
  }

  // 天降神兵：两把赤红神兵二选一
  openGodsend(npc) {
    this.openModal({ type: 'legend', npc, items: pickRed(this, 2), godsend: true });
  }

  chooseLegend(i) {
    const m = this.modal;
    if (!m || m.type !== 'legend') return;
    const c = m.items[i];
    if (c) {
      this.withLag('legend', () => this.applyOffer(c));
      this.events.push([this.t, 'legend', c.id]);
      if (c.kind !== 'red') {
        this.host.banner(c.name, 'comeback');
        this.world.levelBurst(true);
      }
    }
    this.ev.leave(m.npc);
    this.closeModal();
  }

  // 战意祭坛：20 秒强力临时增益（临时增益不进 stBase，导演不会追）
  altarBlessing() {
    const opts = [
      { name: '战意沸腾', mods: [{ s: 'rate', pct: 0.8 }, { s: 'proj', add: 2 }] },
      { name: '神速', mods: [{ s: 'speed', pct: 0.45 }, { s: 'rate', pct: 0.4 }, { s: 'pickup', pct: 2 }] },
      { name: '暴击风暴', mods: [{ s: 'cc', add: 0.5 }, { s: 'cm', add: 1 }] },
      { name: '狂暴', mods: [{ s: 'dmg', mul: 2 }, { s: 'area', pct: 0.4 }] },
    ];
    const o = this.rng.pick(opts);
    this.addBuff('altar', o.mods, 20);
    const p = this.world.player;
    this.world.healPlayer(p.maxHp * 0.3, false, true);
    this.host.banner(`${o.name} · 20 秒`, 'comeback');
    this.world.levelBurst(true);
    this.world.sound('powerup');
    this.events.push([this.t, 'altar', o.name]);
  }

  // 背包满：index = 要替换的遗物下标，-1 = 丢弃新遗物
  bagReplace(index) {
    const m = this.modal;
    if (!m || m.type !== 'bagFull') return;
    if (index >= 0 && index < this.loadout.relics.length) this.loadout.relics[index] = { id: m.offer.id, lvl: m.offer.double ? 2 : 1 };
    else this.coins += 5;
    this.refresh();
    this.closeModal();
  }

  activeReplace(slot) {
    const m = this.modal;
    if (!m || m.type !== 'activeFull') return;
    if (slot >= 0 && slot < this.loadout.actives.length) {
      this.loadout.actives[slot] = { id: m.offer.id, lvl: 1 };
      this.cds[slot] = 1;
    }
    this.refresh();
    this.closeModal();
  }

  // 兼容旧调用：宝箱已经不弹窗了
  chestDone() {}

  // ------------------------------------------------------------ 武器试用
  startTrial(c) {
    const L = this.loadout;
    this.trial = {
      t: CONFIG.trialSeconds,
      old: { weapon: L.weapon, affixes: { ...L.affixes } },
      offer: c,
      dmg: 0,
      dpsBefore: this.dps,
      corr: this.corr,
    };
    this.director.setPlayer(this.ratingDir);
    this.director.freeze(true);
    this.director.addRelief('weapon');
    L.weapon = c.def;
    L.affixes = { ...c.affixes };
    this.corr = new Correction();
    this.refresh();
    this.host.banner(`试用 ${this.weaponName.name} ${CONFIG.trialSeconds} 秒`);
  }

  trialDecide(keep) {
    const tr = this.trial;
    if (!tr) return;
    if (!keep) {
      this.loadout.weapon = tr.old.weapon;
      this.loadout.affixes = tr.old.affixes;
      this.corr = tr.corr;
    }
    this.events.push([this.t, 'trial', keep ? 'keep' : 'revert']);
    this.trial = null;
    this.director.freeze(false);
    this.director.addRelief('small');
    this.refresh();
    this.closeModal();
  }

  // ------------------------------------------------------------ 主动道具
  useActive(slot) {
    const a = this.loadout.actives[slot];
    if (!a || this.cds[slot] > 0 || this.modal || this.over) return false;
    const def = ACTIVE_BY_ID[a.id];
    this.world.castActive(def, this.rating.O);
    this.cds[slot] = activeCd(a, this.stBase);
    return true;
  }

  activeInfo(slot) {
    const a = this.loadout.actives[slot];
    if (!a) return null;
    return { def: ACTIVE_BY_ID[a.id], lvl: a.lvl, cd: this.cds[slot], max: activeCd(a, this.stBase) };
  }

  autoUseActives() {
    const w = this.world;
    const p = w.player;
    for (let i = 0; i < this.loadout.actives.length; i++) {
      const a = this.loadout.actives[i];
      if (!a || this.cds[i] > 0) continue;
      const def = ACTIVE_BY_ID[a.id];
      const near = w.countNear(p.x, p.y, 160);
      const hpf = p.hp / p.maxHp;
      let go = false;
      if (def.ch === 'O') go = near >= 6 || !!this.boss;
      else if (def.id === 'heal') go = hpf < 0.5;
      else if (def.id === 'blink') go = hpf < 0.6 && w.countNear(p.x, p.y, 40) >= 2;
      else go = near >= 10 || (hpf < 0.4 && near >= 3);
      if (go) this.useActive(i);
    }
  }

  // ------------------------------------------------------------ 精英与 Boss
  // 精英 / Boss 的血量倍率：平时 (1+难度)，有神话压制时 ÷ dom^1.5（几秒就能打死）
  get bigHpMul() {
    const dom = this.dominance;
    return dom > 1 ? 1 / Math.pow(dom, CONFIG.rares.bossHpExp) : 1 + this.diff.d;
  }

  spawnElite() {
    const def = this.rng.pick(ELITES);
    const d = this.director;
    const comp = d.composition(this.t);
    const hp = d.S * def.hpSec * this.bigHpMul;
    const dmg = (d.out.a * def.dmg) / comp.dmgNorm;
    this.world.spawnEnemy(def, { hp, dmg }, this.world.spawnPoint(), { elite: true, chest: true, scale: def.scale, r: def.r, spd: def.spd, xp: 10, tile: def.tile, name: def.name });
    this.events.push([this.t, 'elite']);
  }

  spawnBoss(key) {
    const def = BOSSES[key];
    const d = this.director;
    const comp = d.composition(this.t);
    const hp = d.S * def.hpSec * this.bigHpMul;
    const dmg = (d.out.a * def.dmg) / comp.dmgNorm;
    const e = this.world.spawnEnemy(def, { hp, dmg }, this.world.spawnPoint(), { scale: def.scale, r: def.r, spd: def.spd, tile: def.tile, name: def.name });
    e.boss = { def, key, skills: def.skills, cd: 2.5, state: 'chase', enraged: false, t0: this.t };
    this.boss = e;
    this.host.banner(`${def.name} 出现了！`);
    this.world.sound('boss');
    this.events.push([this.t, 'boss', key]);
  }

  bossSummon(e, n) {
    const d = this.director;
    const comp = d.composition(this.t);
    for (let i = 0; i < n; i++) {
      const def = d.pickType(comp);
      const a = (i / n) * Math.PI * 2;
      this.world.spawnEnemy(def, d.statsFor(def, comp), { x: e.x + Math.cos(a) * 50, y: e.y + Math.sin(a) * 50 });
    }
  }

  // ------------------------------------------------------------ 中途存档（意外退出后可以继续）
  // 只存“进度”：构筑、等级、时间、血量、导演状态。场上的怪、子弹、事件 NPC 不存，继续时清场重新刷。
  snapshot() {
    const L = this.loadout;
    const tr = this.trial;
    const weapon = tr ? tr.old.weapon : L.weapon;
    const p = this.world.player;
    const d = this.director;
    const corr = (c) => ({ N: c.N, D: c.D, n: c.n });
    return {
      v: 1,
      savedAt: Date.now(),
      diff: this.diff.id,
      seed: this.seed,
      weapon: weapon.id,
      legend: !!weapon.legend,
      red: weapon.red ? weapon.red.id : null,
      rares: (L.rares || []).slice(),
      affixes: { ...(tr ? tr.old.affixes : L.affixes) },
      relics: L.relics.map((r) => ({ ...r })),
      actives: L.actives.map((a) => (a ? { ...a } : null)),
      perks: { ...L.perks },
      pacts: L.pacts.slice(),
      boons: L.boons.slice(),
      bag: L.bag,
      unlocked: this.unlocked.slice(),
      t: this.t,
      level: this.level,
      xp: this.xp,
      pending: this.pendingLevels,
      kills: this.kills,
      coins: this.coins,
      coinsTotal: this.coinsTotal,
      rerolls: this.rerolls,
      pity: this.pity,
      weaponPity: this.weaponPity,
      cds: this.cds.slice(),
      bossIdx: this.bossIdx,
      bossesKilled: this.bossesKilled,
      boss: this.boss && this.boss.alive ? { key: this.boss.boss.key, hp: this.boss.hp / this.boss.maxHp, enraged: !!this.boss.boss.enraged } : null,
      winAt: this.winAt ? this.winAt - this.t : 0,
      cbNext: this.cbNext,
      comebacks: this.comebacks,
      maxCombo: this.maxCombo,
      dmgDealt: this.dmgDealt,
      dmgTaken: this.dmgTaken,
      nextElite: this.nextElite,
      hp: p.hp,
      shield: p.shield,
      dir: { Pf: d.Pf, On: d.On, Kn: d.Kn, S: d.S, lags: d.lags.map((l) => ({ ...l })), nextSurge: d.nextSurge, nextEvent: d.nextEvent },
      ev: { count: { ...this.ev.count }, next: this.ev.next },
      corr: corr(this.corr),
      corrS: corr(this.corrS),
    };
  }

  // 从存档恢复。o 为正常创建 Run 的参数（host、fx、sound 等），snap 为 snapshot() 的结果
  static restore(snap, o) {
    if (!snap || snap.v !== 1 || !WEAPON_BY_ID[snap.weapon]) throw new Error('存档格式不对');
    const run = new Run({ ...o, weapon: snap.weapon, diff: snap.diff, seed: (snap.seed + Math.floor(snap.t * 1000)) & 0x7fffffff, unlocked: snap.unlocked || o.unlocked });
    const L = run.loadout;
    if (snap.legend) L.weapon = legendOf(WEAPON_BY_ID[snap.weapon]);
    if (snap.red && RED_BY_ID[snap.red]) L.weapon = redOf(RED_BY_ID[snap.red], WEAPON_BY_ID);
    L.rares = (snap.rares || []).slice();
    L.affixes = { ...snap.affixes };
    L.relics = (snap.relics || []).filter((r) => r && r.id).map((r) => ({ id: r.id, lvl: Math.max(1, r.lvl | 0) }));
    L.actives = (snap.actives || [null, null]).map((a) => (a && ACTIVE_BY_ID[a.id] ? { id: a.id, lvl: Math.max(1, a.lvl | 0) } : null));
    L.perks = { ...(snap.perks || {}) };
    L.pacts = (snap.pacts || []).slice();
    L.boons = (snap.boons || []).slice();
    L.bag = snap.bag || L.bag;
    const num = (k, d = 0) => (Number.isFinite(snap[k]) ? snap[k] : d);
    run.t = num('t');
    run.level = Math.max(1, num('level', 1));
    run.need = CONFIG.xp.need(run.level);
    run.xp = num('xp');
    run.pendingLevels = num('pending');
    run.kills = num('kills');
    run.coins = num('coins');
    run.coinsTotal = num('coinsTotal');
    run.rerolls = num('rerolls');
    run.pity = num('pity');
    run.weaponPity = num('weaponPity');
    if (Array.isArray(snap.cds)) run.cds = snap.cds.map((x) => (Number.isFinite(x) ? x : 0));
    run.bossIdx = num('bossIdx');
    run.bossesKilled = num('bossesKilled');
    run.cbNext = num('cbNext', run.cbNext);
    run.comebacks = num('comebacks');
    run.maxCombo = num('maxCombo');
    run.dmgDealt = num('dmgDealt');
    run.dmgTaken = num('dmgTaken');
    run.nextElite = num('nextElite', run.t + 30);
    run.lastReward = run.t;
    run.lastBig = run.t;
    const c = (dst, src) => {
      if (!src) return;
      dst.N = src.N;
      dst.D = src.D;
      dst.n = src.n;
    };
    c(run.corr, snap.corr);
    c(run.corrS, snap.corrS);
    const d = run.director;
    if (snap.dir) {
      d.Pf = snap.dir.Pf;
      d.On = snap.dir.On;
      d.Kn = snap.dir.Kn;
      d.S = snap.dir.S;
      d.lags = (snap.dir.lags || []).map((l) => ({ ...l }));
      d.nextSurge = snap.dir.nextSurge;
      d.nextEvent = snap.dir.nextEvent;
    }
    if (snap.ev) {
      run.ev.count = { ...snap.ev.count };
      run.ev.next = Math.max(run.t + 10, snap.ev.next || 0);
    }
    run.refresh();
    run.world.equip(L.weapon, run.st);
    const p = run.world.player;
    p.maxHp = run.st.maxHp;
    p.hp = Math.min(p.maxHp, Math.max(1, num('hp', p.maxHp)));
    p.shield = num('shield');
    p.inv = 2; // 继续时给 2 秒无敌，免得一进来就被围
    if (snap.boss && BOSSES[snap.boss.key]) {
      run.spawnBoss(snap.boss.key);
      const b = run.boss;
      b.hp = b.maxHp * Math.max(0.05, Math.min(1, snap.boss.hp));
      if (snap.boss.enraged) {
        b.boss.enraged = true;
        b.dmg *= 1.5;
      }
    }
    if (snap.winAt > 0) run.winAt = run.t + snap.winAt;
    run.events.push([run.t, 'resume']);
    return run;
  }

  // ------------------------------------------------------------ 结算
  finish(won) {
    if (this.over) return;
    this.over = true;
    this.won = won;
    const goldMul = this.diff.gold;
    const earned = Math.round((this.coinsTotal * 0.6 + (this.t / 60) * 10 + this.bossesKilled * 40 + (won ? 150 : 0)) * goldMul);
    this.summary = {
      won,
      time: this.t,
      kills: this.kills,
      level: this.level,
      gold: earned,
      bosses: this.bossesKilled,
      diff: this.diff.id,
      weapon: this.loadout.weapon.id,
      P: this.rating.P,
      O: this.rating.O,
      maxDps: this.maxDps,
      dealt: this.dmgDealt,
      maxCombo: this.maxCombo,
      comebacks: this.comebacks,
      reactions: this.reactions,
      weaponName: this.weaponName.name,
    };
    this.events.push([this.t, won ? 'win' : 'death']);
    this.modal = { type: 'over', summary: this.summary };
    this.host.show(this.modal);
  }
}
