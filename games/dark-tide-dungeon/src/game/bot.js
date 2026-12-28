// 模拟器用的自动玩家。skill: idle 站桩 | kite 只躲怪 | good 躲怪+捡东西
// pick: best 选战力收益最高 | random 随机选
import { evaluate, weaponReach } from './rating.js';

export class Bot {
  constructor(skill = 'good', pick = 'best') {
    this.skill = skill;
    this.pickMode = pick;
    this.run = null;
    this.input = { x: 0, y: 0 };
    this.wander = 0;
  }

  attach(run) {
    this.run = run;
    run.autoCast = this.skill !== 'idle';
  }

  // host 接口：只记录，下一帧再处理，避免重入
  show() {}
  banner() {}

  resolve(m) {
    const run = this.run;
    switch (m.type) {
      case 'levelup': {
        let best = 0;
        if (this.pickMode === 'random') best = Math.floor(run.rng() * m.offers.length);
        else {
          let bs = -Infinity;
          // 全是垃圾卡时，有重掷就重掷
          const maxGain = Math.max(...m.offers.map((c) => c.gain || 0));
          if (!m.comeback && maxGain < 0.01 && run.rerolls > 0 && !this.rerolledAt) {
            this.rerolledAt = true;
            run.reroll();
            return;
          }
          this.rerolledAt = false;
          m.offers.forEach((c, i) => {
            let s = c.gain;
            if (c.kind === 'dice') s = 0.012;
            if (c.kind === 'bag') s = run.loadout.relics.length >= run.loadout.bag ? 0.06 : 0.01;
            if (c.utility && c.kind !== 'bag') s = 0.015;
            if (c.kind === 'weapon') s = c.gain - 0.02;
            if (c.kind === 'relic' && !c.owned && run.loadout.relics.length >= run.loadout.bag) s -= this.weakestRelicLoss();
            if (s > bs) {
              bs = s;
              best = i;
            }
          });
        }
        run.pick(best);
        break;
      }
      case 'bagFull': {
        const loss = this.relicLosses();
        let idx = -1;
        let low = Infinity;
        loss.forEach((l, i) => {
          if (l < low) {
            low = l;
            idx = i;
          }
        });
        run.bagReplace(m.offer.gain > low ? idx : -1);
        break;
      }
      case 'activeFull':
        run.activeReplace(-1);
        break;
      case 'trial':
        run.trialDecide(m.dpsNew > m.dpsOld * 1.05);
        break;
      case 'shop': {
        // 买收益最高、买得起的；生命药剂在半血以下优先
        const p = run.world.player;
        let best = -1;
        let bs = 0.004;
        m.items.forEach((it, i) => {
          if (it.sold || it.price > run.coins) return;
          let s = it.gain || 0;
          if (it.kind === 'heal') s = p.hp < p.maxHp * 0.5 ? 0.2 : 0;
          if (it.kind === 'dice') s = 0.006;
          if (it.kind === 'bag') s = run.loadout.relics.length >= run.loadout.bag ? 0.05 : 0.005;
          s /= Math.sqrt(it.price);
          if (s > bs) {
            bs = s;
            best = i;
          }
        });
        if (best >= 0 && run.buy(best)) return;
        run.leaveShop();
        break;
      }
      case 'pact': {
        let best = -1;
        let bs = 0.05;
        m.items.forEach((c, i) => {
          if (c.gain > bs) {
            bs = c.gain;
            best = i;
          }
        });
        run.signPact(best);
        break;
      }
      case 'trialAsk':
        run.answerTrial(true);
        break;
      case 'boon':
      case 'legend': {
        let best = 0;
        m.items.forEach((c, i) => {
          if (c.gain > m.items[best].gain) best = i;
        });
        if (m.type === 'boon') run.chooseBoon(best);
        else run.chooseLegend(best);
        break;
      }
    }
  }

  relicLosses() {
    const run = this.run;
    const L = run.loadout;
    const base = run.rating.P;
    return L.relics.map((r, i) => {
      const l2 = { ...L, relics: L.relics.filter((_, j) => j !== i) };
      return base / evaluate(l2, run.gainOpts).P - 1;
    });
  }

  weakestRelicLoss() {
    const l = this.relicLosses();
    return l.length ? Math.min(...l) : 0;
  }

  think(dt) {
    const run = this.run;
    const w = run.world;
    const p = w.player;
    this.input.x = 0;
    this.input.y = 0;
    // 有攒着的升级就马上用掉
    if (run.pendingLevels > 0 && !run.modal) run.openLevelUp();
    if (this.skill === 'idle') return this.input;
    let fx = 0;
    let fy = 0;
    // 近战武器（飞斧）需要贴近，躲避半径随武器作用半径缩小
    const R = Math.max(55, Math.min(150, weaponReach(run.st, run.loadout.weapon) * 0.75));
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      const rr = R + (e.boss ? 80 : 0);
      if (d2 > rr * rr) continue;
      const d = Math.sqrt(d2) || 1;
      const wgt = (e.boss ? 3 : e.elite ? 1.5 : 1) / Math.max(18, d - e.r) ** 2;
      fx += (dx / d) * wgt;
      fy += (dy / d) * wgt;
    }
    for (const b of w.ebullets) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 90 * 90) continue;
      const d = Math.sqrt(d2) || 1;
      // 往子弹速度的垂直方向躲
      const s = Math.hypot(b.vx, b.vy) || 1;
      const side = (dx * b.vy - dy * b.vx) / s >= 0 ? 1 : -1;
      const wgt = 2.5 / Math.max(12, d) ** 2;
      fx += (-b.vy / s) * side * wgt;
      fy += (b.vx / s) * side * wgt;
    }
    for (const m of w.marks) {
      if (!m.line) continue;
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const ca = Math.cos(m.ang);
      const sa = Math.sin(m.ang);
      const along = dx * ca + dy * sa;
      const perp = -dx * sa + dy * ca;
      if (along > -20 && along < m.len + 30 && Math.abs(perp) < 50) {
        const side = perp >= 0 ? 1 : -1;
        fx += -sa * side * 0.02;
        fy += ca * side * 0.02;
      }
    }
    const fm = Math.hypot(fx, fy);
    if (this.skill === 'good') {
      // 安全时去捡东西
      let best = null;
      let bd = 260 * 260;
      for (const k of w.pickups) {
        const d2 = (k.x - p.x) ** 2 + (k.y - p.y) ** 2;
        const bonus = k.kind === 'chest' ? 4 : k.kind === 'potion' && p.hp < p.maxHp * 0.7 ? 3 : 1;
        if (d2 / bonus < bd) {
          bd = d2 / bonus;
          best = k;
        }
      }
      if (best) {
        const dx = best.x - p.x;
        const dy = best.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = fm < 0.0012 ? 0.0012 : 0.0003;
        fx += (dx / d) * pull;
        fy += (dy / d) * pull;
      }
    }
    // 事件 NPC：安全时走过去（商人、祭坛、解封的陨星宝箱、试炼法阵）
    if (this.skill === 'good') {
      let tgt = null;
      for (const n of w.npcs) {
        if (n.gone || n.used || n.busy || n.locked) continue;
        if (n.kind === 'chaos' || n.kind === 'merchant' || n.kind === 'affixShop') if (run.coins < 30 && n.kind !== 'chaos') continue;
        tgt = n;
        break;
      }
      const T = run.ev.trial;
      if (T) tgt = { x: T.x, y: T.y };
      if (tgt) {
        const dx = tgt.x - p.x;
        const dy = tgt.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = fm < 0.0015 ? 0.0016 : 0.0004;
        fx += (dx / d) * pull;
        fy += (dy / d) * pull;
      }
    }
    if (Math.hypot(fx, fy) < 0.0002) {
      this.wander += dt * 0.4;
      fx = Math.cos(this.wander);
      fy = Math.sin(this.wander);
    }
    // 加一点切向分量，绕圈风筝，避免被逼进死角
    const a = 0.45;
    const rx = fx * Math.cos(a) - fy * Math.sin(a);
    const ry = fx * Math.sin(a) + fy * Math.cos(a);
    const m = Math.hypot(rx, ry) || 1;
    this.input.x = rx / m;
    this.input.y = ry / m;
    return this.input;
  }
}
