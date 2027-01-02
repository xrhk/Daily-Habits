// DOM 界面：主菜单、局外成长、设置、HUD、各类弹窗。战斗画面由 Canvas 绘制。
// 对玩家只展示游戏内的直观数值（伤害、攻速、生命……），评分器、校正系数等后台数据不展示；
// 开发者在地址栏加 ?debug 可以打开数值面板。
import { CONFIG, RARITY } from '../config.js';
import { WEAPONS, WEAPON_BY_ID } from '../data/weapons.js';
import { AFFIX_BY_ID } from '../data/affixes.js';
import { RELIC_BY_ID } from '../data/relics.js';
import { ACTIVE_BY_ID } from '../data/actives.js';
import { META } from '../data/meta.js';
import { STATUS, REACTIONS } from '../data/status.js';
import { PERK_BY_ID } from '../data/perks.js';
import { PACT_BY_ID } from '../data/pacts.js';
import { BOON_BY_ID } from '../data/boons.js';
import { describeMods, activeSets } from '../game/stats.js';
import { weaponTitle } from '../game/naming.js';
import { evaluate } from '../game/rating.js';
import { fmtNum, fmtTime } from '../core/util.js';
import { writeSave } from '../core/save.js';
import { makeLogo } from '../render/title.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (v, d = 1) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
const KIND = { rare: '奇物', red: '赤红神兵', affix: '武器词条', relic: '遗物', active: '主动道具', weapon: '武器', bag: '行囊', gold: '金币', perk: '角色强化', heal: '救急', shield: '救急', dice: '重掷', temper: '淬火', pact: '混沌契约', boon: '秘法恩赐', legend: '传说武器' };
const KIND_COLOR = { rare: '#ffd76a', red: '#ff3a46', affix: '#e8c27a', relic: '#b58cff', active: '#ff9a5a', weapon: '#ffd76a', bag: '#8fe0a0', gold: '#ffd23f', perk: '#8fffd0', heal: '#6dff8a', shield: '#9fe8ff', dice: '#ffd76a', temper: '#ffb36b', pact: '#ff4a8a', boon: '#ffe9a8', legend: '#ffb02e' };

// 把 “伤害 +15%，攻速 +10%” 拆成高亮片段
function effectHtml(text, color) {
  if (!text) return '';
  return text
    .split('，')
    .map((s) => {
      const m = s.match(/^(.*?)\s*([+\-×][\d.]+%?)$/);
      if (!m) return `<span class="ef">${esc(s)}</span>`;
      return `<span class="ef"><i>${esc(m[1])}</i><b style="color:${color || '#ffe7a8'}">${esc(m[2])}</b></span>`;
    })
    .join('');
}

export class UI {
  constructor(app, game) {
    this.app = app;
    this.game = game;
    this.root = document.getElementById('screen');
    this.hud = document.getElementById('hud');
    this.bannerEl = document.getElementById('banner');
    this.paused = false;
    this.lockUntil = 0;
    this.hudT = 0;
    this.stick = { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0, R: 42 };
    this.lastAffixSig = '';
    // CC0 battle BGM: HydroGene, JRPG Epic Rock Battle Theme #1
    this.bgm = new Audio('https://raw.githubusercontent.com/tegnike/aozora-islands/main/src/assets/audio/battle_music_final_loop.mp3');
    this.bgm.loop = true;
    this.bgm.preload = 'auto';
    this.bgm.volume = 0.42;
    this.bgmMuted = false;
    this.bgmReady = false;
    this.bgm.addEventListener('error', () => console.warn('背景音乐加载失败'));
    this.startBgm = () => {
      if (this.bgmMuted) return;
      this.bgm.play().then(() => { this.bgmReady = true; }).catch(() => {});
    };
    this.buildHud();
  }

  get save() {
    return this.game.save;
  }

  persist() {
    if (!writeSave(this.save)) this.toast('存档写入失败，本次进度可能不会保存');
  }

  click() {
    this.game.sfx.unlock();
    this.game.sfx.play('click');
  }

  // ------------------------------------------------------------ 通用面板
  open(html, cls = '') {
    this.root.innerHTML = `<div class="panel ${cls}">${html}</div>`;
    this.root.className = 'show';
    if (this.game.run) this.titleWeapon = null;
    this.hud.classList.add('dim');
    this.bannerEl.className = '';
    this.root.scrollTop = 0;
    return this.root.firstElementChild;
  }

  close() {
    this.root.className = '';
    this.root.innerHTML = '';
    this.hud.classList.remove('dim');
  }

  bind(panel, sel, fn) {
    panel.querySelectorAll(sel).forEach((el) =>
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (performance.now() < this.lockUntil) return;
        this.click();
        fn(el, ev);
      }),
    );
  }

  toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }

  banner(text, kind = '') {
    const b = this.bannerEl;
    b.className = '';
    const tagText = { affix: '获得', event: '事件', surge: '警告', mythic: '神话降临' }[kind];
    b.innerHTML = tagText ? `<small>${tagText}</small>${esc(text)}` : esc(text);
    void b.offsetWidth;
    b.className = `show ${kind}`;
    if (kind === 'affix') this.game.sfx.play('affix');
  }

  // ------------------------------------------------------------ 标题画面（主菜单）
  // 画面由 Canvas 绘制（render/title.js）：祭坛、火盆、怪物剪影、手持当前武器的主角；
  // DOM 只放 Logo、武器切换、难度、出征按钮和底部的锻炉 / 设置入口。
  traitsOf(w) {
    if (!this._traits) {
      const all = {};
      for (const x of WEAPONS) {
        const L = { weapon: x, affixes: {}, relics: [], actives: [null, null], meta: {}, bag: 3, perks: {}, pacts: [], boons: [], rares: [] };
        const hi = evaluate(L, { rho: CONFIG.rating.rho * 2.5 });
        const st = hi.st;
        all[x.id] = { aoe: hi.O, single: hi.S, reach: x.behavior === 'melee' || x.behavior === 'sweep' ? 60 : x.behavior === 'summon' ? 200 : st.range, sustain: hi.K * (1 + 8 * (st.ls || 0)) };
      }
      const keys = ['aoe', 'single', 'reach', 'sustain'];
      const out = {};
      for (const key of keys) {
        const vals = WEAPONS.map((x) => Math.log(all[x.id][key]));
        const lo = Math.min(...vals);
        const hi = Math.max(...vals);
        for (const x of WEAPONS) (out[x.id] ||= {})[key] = 1 + Math.round((4 * (Math.log(all[x.id][key]) - lo)) / Math.max(1e-6, hi - lo));
      }
      this._traits = out;
    }
    return this._traits[w.id];
  }

  showMenu() {
    this.hud.classList.add('hidden');
    const s = this.save;
    const st = s.settings;
    if (!this.logoURL) {
      try {
        this.logoURL = makeLogo('GameFont,"Songti SC","STSong",serif').toDataURL();
      } catch (e) {
        this.logoURL = '';
      }
    }
    const idx = Math.max(0, WEAPONS.findIndex((w) => w.id === st.weapon));
    const cur = WEAPONS[idx];
    const own = s.unlocked.includes(cur.id);
    this.titleWeapon = { weapon: cur, color: cur.color };
    const diffI = Math.max(0, CONFIG.difficulties.findIndex((d) => d.id === st.diff));
    const diff = CONFIG.difficulties[diffI];
    const best = s.best[st.diff];
    const snap = this.game.runSnap();
    const tr = this.traitsOf(cur);
    const pips = (n) => Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    const tag = (cur.desc.split(/[。：]/)[0] || '').slice(0, 26);
    const resume = snap
      ? `<div class="tresume"><div><b>上一局还没打完</b><small>${esc((WEAPON_BY_ID[snap.weapon] || WEAPONS[0]).name)} · ${esc((CONFIG.difficulties.find((d) => d.id === snap.diff) || {}).name || '')} · ${fmtTime(snap.t)} · 等级 ${snap.level}</small></div><button class="tbtn cont">继续</button><button class="tbtn ghost drop">放弃</button></div>`
      : '';
    const flames = CONFIG.difficulties.map((d, i) => `<button class="flame ${i <= diffI ? 'on' : ''} ${i === diffI ? 'cur' : ''}" data-i="${i}" aria-label="${esc(d.name)}"></button>`).join('');
    const go = own
      ? `<button class="tgo start"><span>出 征</span></button>`
      : `<button class="tgo lock unlock"><span>解 锁</span><small><span class="coin"></span>${cur.unlock}</small></button>`;
    this.root.innerHTML = `<div class="tscreen">
      <div class="tlogo">${this.logoURL ? `<img src="${this.logoURL}" alt="暗潮地牢">` : '<div class="title">暗潮地牢</div>'}</div>
      ${resume}
      <div class="tstage"></div>
      <div class="twpn">
        <button class="tarrow prev" aria-label="上一把"></button>
        <div class="wn" style="--wc:${cur.color}">
          <b>${esc(cur.name)}</b>
          <span>${esc(tag)}</span>
          <small>${idx + 1} / ${WEAPONS.length}${own ? '' : ' · 未解锁'}</small>
        </div>
        <button class="tarrow next" aria-label="下一把"></button>
      </div>
      <div class="ttraits">
        <div><span>群伤</span><em>${pips(tr.aoe)}</em></div>
        <div><span>单体</span><em>${pips(tr.single)}</em></div>
        <div><span>射程</span><em>${pips(tr.reach)}</em></div>
        <div><span>生存</span><em>${pips(tr.sustain)}</em></div>
      </div>
      <div class="tdiff"><span class="lbl">难度</span><div class="flames">${flames}</div><b>${esc(diff.name)}</b></div>
      ${go}
      <div class="tbest">${best ? `${esc(diff.name)}最佳 · ${best.won ? '已通关 · ' : ''}存活 ${fmtTime(best.time)} · 击杀 ${best.kills}` : '踏入暗潮，活过 12 分钟'}</div>
      <div class="tdock">
        <button class="dk meta"><i class="ic forge"></i><span>锻炉</span></button>
        <div class="dk gold"><span class="coin"></span><b>${s.gold}</b></div>
        <button class="dk set"><i class="ic gear"></i><span>设置</span></button>
      </div>
    </div>`;
    this.root.className = 'show titlemode';
    this.root.scrollTop = 0;
    const p = this.root.firstElementChild;
    // 音乐控制常驻主菜单；首次触摸/点击后解锁 iOS Safari 音频播放。
    p.insertAdjacentHTML('beforeend', '<button class="bgm-toggle" type="button" aria-label="背景音乐" style="position:fixed;right:18px;top:calc(14px + env(safe-area-inset-top));z-index:40;padding:8px 12px;border:1px solid rgba(217,178,106,.55);border-radius:20px;background:rgba(12,8,16,.88);color:#f3d28b;font-size:12px;letter-spacing:1px">♫ 音乐开</button>');
    const bgmBtn = p.querySelector('.bgm-toggle');
    const syncBgmButton = () => {
      bgmBtn.textContent = this.bgmMuted ? '♫ 音乐关' : '♫ 音乐开';
      bgmBtn.classList.toggle('muted', this.bgmMuted);
    };
    syncBgmButton();
    p.addEventListener('pointerdown', () => this.startBgm(), { once: true });
    bgmBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.bgmMuted = !this.bgmMuted;
      if (this.bgmMuted) this.bgm.pause();
      else this.startBgm();
      syncBgmButton();
    });
    const pick = (d) => {
      const n = WEAPONS.length;
      st.weapon = WEAPONS[(idx + d + n) % n].id;
      this.persist();
      this.showMenu();
      const wn = this.root.querySelector('.twpn .wn');
      if (wn) wn.classList.add(d > 0 ? 'in-r' : 'in-l');
    };
    this.bind(p, '.prev', () => pick(-1));
    this.bind(p, '.next', () => pick(1));
    // 左右滑动切换武器
    const stage = p.querySelector('.tstage');
    let sx = null;
    stage.addEventListener('pointerdown', (e) => (sx = e.clientX));
    stage.addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 40) {
        this.click();
        pick(dx < 0 ? 1 : -1);
      }
    });
    this.bind(p, '.flame', (el) => {
      st.diff = CONFIG.difficulties[+el.dataset.i].id;
      this.persist();
      this.showMenu();
    });
    this.bind(p, '.start', () => {
      this.titleWeapon = null;
      this.root.className = '';
      this.game.startRun();
    });
    this.bind(p, '.unlock', (el) => {
      if (s.gold < cur.unlock) return this.toast(`需要 ${cur.unlock} 金币解锁${cur.name}`);
      if (!el.classList.contains('confirm')) {
        el.classList.add('confirm');
        el.querySelector('span').textContent = '确认解锁';
        return;
      }
      s.gold -= cur.unlock;
      s.unlocked.push(cur.id);
      this.persist();
      this.toast(`已解锁${cur.name}`);
      this.showMenu();
    });
    this.bind(p, '.cont', () => {
      this.titleWeapon = null;
      this.root.className = '';
      this.game.resumeRun(snap);
    });
    this.bind(p, '.drop', (el) => {
      if (!el.classList.contains('confirm')) {
        el.classList.add('confirm');
        el.textContent = '确认';
        return;
      }
      this.game.dropRunSnap();
      this.showMenu();
    });
    this.bind(p, '.meta', () => this.showMeta());
    this.bind(p, '.set', () => this.showSettings());
  }

  showMeta() {
    const s = this.save;
    const rows = META.map((m) => {
      const lv = s.meta[m.id] || 0;
      const max = lv >= m.max;
      const cost = max ? 0 : m.cost(lv);
      const pips = Array.from({ length: m.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="mrow"><span class="sig">${esc(m.badge)}</span>
        <div class="mtxt"><b>${esc(m.name)}</b><span>${esc(m.desc)}</span><div class="pips">${pips}</div></div>
        <button class="buy ${max || s.gold < cost ? 'off' : ''}" data-id="${m.id}">${max ? '已满' : `<span class="coin"></span>${cost}`}</button></div>`;
    }).join('');
    const p = this.open(
      `<div class="h2">局外成长</div><div class="purse"><span class="coin"></span><b>${s.gold}</b></div>
      <div class="note">局外加成是永久的真实优势，不会被难度抵消。</div>
      <div class="mlist">${rows}</div><button class="btn back">返回</button>`,
      'meta',
    );
    this.bind(p, '.buy', (el) => {
      const m = META.find((x) => x.id === el.dataset.id);
      const lv = s.meta[m.id] || 0;
      if (lv >= m.max) return;
      const cost = m.cost(lv);
      if (s.gold < cost) return this.toast('金币不足');
      s.gold -= cost;
      s.meta[m.id] = lv + 1;
      this.persist();
      this.showMeta();
    });
    this.bind(p, '.back', () => this.showMenu());
  }

  showSettings(fromPause = false) {
    const st = this.save.settings;
    const item = (k, name, desc) => `<button class="tog ${st[k] ? 'on' : ''}" data-k="${k}"><div><b>${name}</b><small>${desc}</small></div><i></i></button>`;
    const p = this.open(
      `<div class="h2">设置</div>
      ${item('sound', '音效', '')}
      ${item('numbers', '伤害数字', '')}
      <button class="tog ${st.fx !== 'low' ? 'on' : ''}" data-k="fx"><div><b>华丽特效</b><small>关闭可提升低端机流畅度</small></div><i></i></button>
      ${item('autoCast', '自动释放主动道具', '敌人密集或血量低时自动使用')}
      <button class="btn back">返回</button>
      <div class="note credit">美术素材 Kenney Tiny Dungeon（CC0）· 字体 站酷小薇（OFL）· 音效为程序实时合成</div>`,
      'settings',
    );
    this.bind(p, '.tog', (el) => {
      const k = el.dataset.k;
      if (k === 'fx') st.fx = st.fx === 'low' ? 'high' : 'low';
      else st[k] = !st[k];
      this.persist();
      this.game.applySettings();
      this.showSettings(fromPause);
    });
    this.bind(p, '.back', () => (fromPause ? this.showPause() : this.showMenu()));
  }

  // ------------------------------------------------------------ HUD
  buildHud() {
    this.hud.innerHTML = `
      <div class="xp"><i></i></div>
      <div class="top">
        <div class="lvl"><span></span></div>
        <div class="bars">
          <div class="hp"><i></i><em></em><span></span></div>
          <div class="affs"></div>
        </div>
        <div class="clock"><b></b><small></small></div>
        <button class="pause" aria-label="暂停"><i></i><i></i></button>
      </div>
      <div class="boss hidden"><span></span><div><i></i></div></div>
      <div class="trial hidden"></div>
      <div class="combo hidden"><b></b><small>连杀</small></div>
      <div class="dbg hidden"></div>
      <div class="loots"></div>
      <button class="lvbtn hidden"><b>升级</b><span></span></button>
      <div class="acts"><button class="act" data-i="0"></button><button class="act" data-i="1"></button></div>`;
    const q = (s) => this.hud.querySelector(s);
    this.el = {
      xp: q('.xp i'),
      hp: q('.hp i'),
      hpLag: q('.hp em'),
      hpT: q('.hp span'),
      lv: q('.lvl span'),
      affs: q('.affs'),
      time: q('.clock b'),
      sub: q('.clock small'),
      boss: q('.boss'),
      bossN: q('.boss span'),
      bossB: q('.boss i'),
      trial: q('.trial'),
      combo: q('.combo'),
      comboN: q('.combo b'),
      dbg: q('.dbg'),
      lvbtn: q('.lvbtn'),
      loots: q('.loots'),
      lvN: q('.lvbtn span'),
      acts: [...this.hud.querySelectorAll('.act')],
    };
    this.lootEl = this.el.loots;
    this.el.lvbtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.game.sfx.unlock();
      const run = this.game.run;
      if (run && !this.paused && run.openLevelUp()) this.click();
    });
    this.hpLag = 1;
    q('.pause').addEventListener('click', (e) => {
      e.stopPropagation();
      this.click();
      this.showPause();
    });
    for (const b of this.el.acts) {
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.game.sfx.unlock();
        const run = this.game.run;
        if (run && !this.paused) run.useActive(+b.dataset.i);
      });
    }
  }

  updateHud(dt, force = false) {
    const run = this.game.run;
    if (!run) return;
    this.hudT -= dt;
    if (this.hudT > 0 && !force) return;
    this.hudT = 0.08;
    const e = this.el;
    const p = run.world.player;
    const hpF = Math.max(0, p.hp / p.maxHp);
    this.hpLag = Math.max(hpF, this.hpLag - 0.02);
    e.xp.style.width = `${Math.min(100, (run.xp / run.need) * 100)}%`;
    e.hp.style.width = `${hpF * 100}%`;
    e.hpLag.style.width = `${this.hpLag * 100}%`;
    e.hpT.textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
    e.hp.parentNode.classList.toggle('low', hpF < 0.3);
    e.lv.textContent = run.level;
    const left = CONFIG.run.seconds - run.t;
    e.time.textContent = left > 0 ? fmtTime(left) : run.boss ? '决战' : '0:00';
    e.sub.textContent = `击杀 ${run.kills} · 金币 ${run.coins}`;
    // 词条条：变化时重建
    const sig = run.loadout.weapon.id + JSON.stringify(run.loadout.affixes);
    if (sig !== this.lastAffixSig) {
      this.lastAffixSig = sig;
      const wt = weaponTitle(run.loadout.weapon, run.loadout.affixes);
      e.affs.innerHTML =
        `<span class="wchip t${wt.tier}" style="--wc:${wt.color}">${esc(wt.name)}</span>` +
        Object.entries(run.loadout.affixes)
          .map(([id, lv]) => {
            const a = AFFIX_BY_ID[id];
            return `<span class="achip" style="--ac:${a.color}">${esc(a.name)}<b>${lv}</b></span>`;
          })
          .join('');
    }
    if (run.boss) {
      e.boss.classList.remove('hidden');
      e.bossN.textContent = run.boss.name + (run.boss.boss.enraged ? ' · 狂暴' : '');
      e.bossB.style.width = `${Math.max(0, (run.boss.hp / run.boss.maxHp) * 100)}%`;
    } else e.boss.classList.add('hidden');
    if (run.trial) {
      e.trial.classList.remove('hidden');
      e.trial.textContent = `试用 ${run.weaponName.name} · ${Math.ceil(run.trial.t)}`;
    } else e.trial.classList.add('hidden');
    // 攒着的升级
    if (run.pendingLevels > 0 && !run.over) {
      e.lvbtn.classList.remove('hidden');
      const n = String(run.pendingLevels);
      if (e.lvN.textContent !== n) {
        e.lvN.textContent = n;
        e.lvbtn.classList.remove('bump');
        void e.lvbtn.offsetWidth;
        e.lvbtn.classList.add('bump');
      }
    } else e.lvbtn.classList.add('hidden');
    if (run.combo >= 10) {
      e.combo.classList.remove('hidden');
      if (e.comboN.textContent !== String(run.combo)) {
        e.comboN.textContent = run.combo;
        e.combo.classList.remove('bump');
        void e.combo.offsetWidth;
        e.combo.classList.add('bump');
      }
      e.combo.classList.toggle('hot', run.combo >= 100);
    } else e.combo.classList.add('hidden');
    for (let i = 0; i < 2; i++) {
      const info = run.activeInfo(i);
      const b = e.acts[i];
      if (!info) {
        b.className = 'act empty';
        b.innerHTML = '';
        continue;
      }
      const ready = info.cd <= 0;
      b.className = `act ${ready ? 'ready' : ''}`;
      const f = ready ? 0 : info.cd / info.max;
      b.innerHTML = `<span>${esc(info.def.badge)}</span><small>${ready ? esc(info.def.name) : Math.ceil(info.cd)}</small>`;
      b.style.setProperty('--cd', `${f * 360}deg`);
    }
    if (this.game.debug) {
      const r = run.rating;
      const d = run.director.out;
      e.dbg.classList.remove('hidden');
      e.dbg.innerHTML = [
        `P ${r.P.toFixed(2)} · O ${fmtNum(r.O)} · S ${fmtNum(r.S)} · K ${r.K.toFixed(1)} · 实测 ${fmtNum(run.dps)}`,
        `校正 O ${run.corr.raw.toFixed(2)}→×${r.cf.toFixed(2)} · S ×${r.cfS.toFixed(2)}`,
        `怪物 ×${(d.Pm / Math.max(1e-6, run.ratingDir.P)).toFixed(2)}（难度 +${Math.round(run.diff.d * 100)}% 波动 ${pct(d.wave - 1, 0)} 爽感 -${Math.round(d.relief * 100)}% ${run.director.reliefLeft().toFixed(0)}s）`,
        `小怪血 ${fmtNum(d.h)} 伤 ${d.a.toFixed(1)} ${d.r.toFixed(1)}/s 场上 ${run.world.enemies.length} 绝境 ${run.comebacks}`,
      ].join('<br>');
    } else e.dbg.classList.add('hidden');
  }

  // ------------------------------------------------------------ 弹窗（Run 回调）
  show(m) {
    this.stick.active = false;
    this.lockUntil = performance.now() + 420;
    const sfx = this.game.sfx;
    switch (m.type) {
      case 'levelup':
        sfx.play(m.comeback ? 'comeback' : m.lucky ? 'lucky' : 'levelup');
        return this.showLevelUp(m);
      case 'bagFull':
        return this.showBagFull(m);
      case 'activeFull':
        return this.showActiveFull(m);
      case 'trial':
        return this.showTrial(m);
      case 'over':
        sfx.play(m.summary.won ? 'win' : 'lose');
        return this.game.onOver(m.summary);
      case 'shop':
        return this.showShop(m);
      case 'pact':
        sfx.play('boss');
        return this.showPact(m);
      case 'trialAsk':
        return this.showTrialAsk(m);
      case 'boon':
        sfx.play('lucky');
        return this.showPick(m, 'boon');
      case 'legend':
        sfx.play('chest');
        return this.showPick(m, 'legend');
    }
  }

  showShop(m) {
    const run = this.game.run;
    const isAffix = m.kind === 'affix';
    const small = (c) => c.kind === 'heal' || c.kind === 'dice' || c.kind === 'bag';
    const cards = m.items.map((c, i) => (small(c) ? '' : this.cardHtml(c, i, { price: c.price, afford: run.coins >= c.price, sold: c.sold, shop: true }))).join('');
    const tiles = m.items
      .map((c, i) =>
        small(c)
          ? `<button class="tile ${c.sold ? 'sold' : ''}" data-i="${i}"><span class="sig sm" style="--sc:${c.color || KIND_COLOR[c.kind]}">${esc(c.badge)}</span><b>${esc(c.name)}</b><small>${esc(c.effect)}</small><span class="price ${run.coins >= c.price ? '' : 'no'}"><span class="coin"></span>${c.price}</span></button>`
          : '',
      )
      .join('');
    const p = this.open(
      `<div class="ttl">${isAffix ? '词条商人' : '旅行商人'}<small>${isAffix ? '为当前武器镶上词条' : '用局内金币换取补给'}</small></div>
      <div class="purse"><span class="coin"></span><b>${run.coins}</b></div>
      <div class="cards shop">${cards}</div>
      ${tiles ? `<div class="tiles">${tiles}</div>` : ''}
      <button class="btn leave">离开</button>`,
      'lvup shopp',
    );
    this.lockUntil = performance.now() + 250;
    this.bind(p, '.card, .tile', (el) => {
      const it = m.items[+el.dataset.i];
      if (it.sold) return;
      if (run.coins < it.price) return this.toast('金币不足');
      if (!run.buy(+el.dataset.i)) this.toast('行囊已满，无法购买');
    });
    this.bind(p, '.leave', () => {
      run.leaveShop();
      this.afterAction();
    });
  }

  showPact(m) {
    const run = this.game.run;
    const rows = m.items
      .map((c, i) => {
        const tier = RARITY[c.tier];
        return `<button class="card pact t${c.tier}" data-i="${i}" style="--tc:${tier.color};--d:${i * 0.08}s">
          <div class="cframe"></div>
          <div class="chead"><span class="sig" style="--sc:#ff4a8a">契</span><div class="cname"><span class="kind">${c.mythic ? '神话契约' : '混沌契约 · ' + '◆'.repeat(c.def.tier)}</span><b>${esc(c.name)}</b></div></div>
          <div class="eff">${effectHtml(c.good, '#8fffb0')}</div>
          <div class="bad"><span>代价</span>${effectHtml(c.bad, '#ff6a7a')}</div>
        </button>`;
      })
      .join('');
    const p = this.open(
      `<div class="ttl chaos">混沌商人<small>力量越强，代价越重。契约签下后整局生效</small></div>
      <div class="cards">${rows}</div>
      <button class="btn leave">拒绝</button>`,
      'lvup pactp',
    );
    this.bind(p, '.card', (el) => {
      run.signPact(+el.dataset.i);
      this.afterAction();
    });
    this.bind(p, '.leave', () => {
      run.signPact(-1);
      this.afterAction();
    });
  }

  showTrialAsk(m) {
    const run = this.game.run;
    const p = this.open(
      `<div class="ttl">秘法试炼<small>在 40 秒内击败法阵中出现的所有守卫</small></div>
      <div class="note big">通过试炼后，从三种秘法恩赐中选择一种：圣环、双持、幻身……<br>恩赐的力量会让怪物很长时间都追不上你。</div>
      <div class="row"><button class="btn gold yes">接受试炼</button><button class="btn no">以后再说</button></div>`,
      'trialask',
    );
    this.bind(p, '.yes', () => {
      run.answerTrial(true);
      this.afterAction();
    });
    this.bind(p, '.no', () => {
      run.answerTrial(false);
      this.afterAction();
    });
  }

  showPick(m, kind) {
    const run = this.game.run;
    const title = kind === 'boon' ? '<div class="ttl fate">秘法恩赐<small>选择一种永久的力量</small></div>' : '<div class="ttl fate">陨星宝箱<small>选择一把传说武器</small></div>';
    const p = this.open(`${title}<div class="cards">${m.items.map((c, i) => this.cardHtml(c, i)).join('')}</div>`, 'lvup fate');
    this.lockUntil = performance.now() + 700;
    this.bind(p, '.card', (el) => {
      if (kind === 'boon') run.chooseBoon(+el.dataset.i);
      else run.chooseLegend(+el.dataset.i);
      this.afterAction();
    });
  }

  afterAction() {
    const run = this.game.run;
    if (run && !run.modal) this.close();
  }

  cardHtml(c, i, opts = {}) {
    const tier = RARITY[c.tier] || RARITY[0];
    const run = this.game.run;
    let lvl = '';
    if (c.kind === 'affix' || c.kind === 'relic' || c.kind === 'active') {
      const from = c.lvl - 1;
      const to = c.double ? from + 2 : c.lvl;
      lvl = from > 0 ? `${from} → ${to}` : c.double ? `新 · ${to}级` : '新';
    }
    if (c.kind === 'perk' && c.lvl) lvl = c.lvl > 1 ? `${c.lvl - 1} → ${c.double ? c.lvl + 1 : c.lvl}` : '新';
    const color = c.color || (c.kind === 'affix' ? c.def.color : KIND_COLOR[c.kind]);
    const sig = c.kind === 'weapon' || c.kind === 'legend' || c.kind === 'red' ? `<span class="sig wsig" style="--sc:${c.color}">${esc(c.badge)}</span>` : `<span class="sig" style="--sc:${color}">${esc(c.badge)}</span>`;
    let body = '';
    if (c.kind === 'weapon' || c.kind === 'legend' || c.kind === 'red') {
      const chips = (c.chips || []).map((x) => `<span class="achip" style="--ac:${x.color}">${esc(x.name)}<b>${x.lv}</b></span>`).join('');
      const head = c.kind === 'legend' || c.kind === 'red' ? `<div class="eff big leg">${esc(c.effect)}</div>` : `<div class="eff big">更换武器 <small>可试用 ${CONFIG.trialSeconds} 秒再决定</small></div>`;
      body = `${head}${chips ? `<div class="chips">${chips}</div>` : ''}<div class="desc">${esc(c.kind === 'legend' && c.keep ? '保留当前全部词条' : c.note)}</div>`;
    } else if (c.kind === 'heal' || c.kind === 'shield' || c.kind === 'dice' || c.kind === 'temper' || c.kind === 'boon') {
      body = `<div class="eff act">${esc(c.effect)}</div>`;
    } else if (c.kind === 'active') {
      body = `<div class="eff act">${esc(c.effect)}</div><div class="desc">${esc(c.note)}</div>`;
    } else if (!c.effect && c.note) {
      body = `<div class="eff act">${esc(c.note)}</div>`;
    } else {
      body = `<div class="eff">${effectHtml(c.effect, color)}</div>${c.note ? `<div class="desc">${esc(c.note)}</div>` : ''}`;
    }
    if (c.set) body += `<div class="setc" style="--sc:${c.set.color}">${esc(c.set.tag)} · ${esc(c.set.text)}</div>`;
    const bagFull = c.kind === 'relic' && !c.owned && run.loadout.relics.length >= run.loadout.bag;
    let extra = '';
    if (bagFull && (opts.shop || c.freeSlot)) extra = '<div class="gift">附赠一个行囊槽位</div>';
    else if (bagFull) extra = '<div class="warn">行囊已满，需要替换一件遗物</div>';
    const dbl = (c.mythic ? '<span class="dbl myth">神话</span>' : c.exalted ? '<span class="dbl">绝品</span>' : '') + (c.double ? `<span class="dbl">${c.jackpot ? '大奖 · 双倍' : '双倍'}</span>` : '') + (c.rescue ? '<span class="dbl res">救命</span>' : '') + (c.late ? '<span class="dbl wild">狂野</span>' : '');
    const dbg = this.game.debug && !c.utility ? `<span class="dbgv">${pct(c.gain)}</span>` : '';
    const price = opts.price != null ? `<span class="price ${opts.afford ? '' : 'no'}"><span class="coin"></span>${opts.price}</span>` : '';
    return `<button class="card t${c.tier} ${opts.cls || ''} ${opts.sold ? 'sold' : ''}" data-i="${i}" style="--tc:${tier.color};--d:${i * 0.06}s">${price}
      <div class="cframe"></div>
      <div class="chead">${sig}<div class="cname"><span class="kind">${KIND[c.kind]}${dbl}</span><b>${esc(c.name)}</b></div><span class="lv">${lvl}</span></div>
      ${body}${extra}
      <span class="rar">${tier.name}</span>${dbg}
    </button>`;
  }

  showLevelUp(m) {
    const run = this.game.run;
    let title;
    if (m.comeback) title = `<div class="ttl fate">命运垂青<small>${m.weak === 'K' ? '为你的生存补强' : '为你的火力补强'} · 效果加倍</small></div>`;
    else if (m.lucky) title = `<div class="ttl lucky">幸运升级<small>品质提升 · 等级 ${run.level}</small></div>`;
    else title = `<div class="ttl">升级<small>等级 ${run.level}${m.comeback ? '' : ` · 还可升级 ${run.pendingLevels} 次`}</small></div>`;
    const p = this.open(
      `${title}
      <div class="cards n${m.offers.length}">${m.offers.map((c, i) => this.cardHtml(c, i)).join('')}</div>
      <div class="row">${m.comeback ? '' : `<button class="btn reroll ${m.rerolls > 0 ? '' : 'off'}">重掷 · ${m.rerolls}</button><button class="btn discard">丢弃 · <span class="coin"></span>${CONFIG.offers.discardGold + run.level}</button>`}<button class="btn build">构筑</button></div>
      ${m.comeback ? '' : `<button class="btn later">先去战斗${run.pendingLevels > 1 ? `（保留 ${run.pendingLevels} 次升级）` : '（保留这次升级）'}</button>`}`,
      `lvup ${m.lucky ? 'lucky' : ''} ${m.comeback ? 'fate' : ''} c${m.offers.length}`,
    );
    this.bind(p, '.discard', () => {
      run.discard();
      this.afterAction();
    });
    this.bind(p, '.later', () => {
      run.endLevelSession();
      this.afterAction();
    });
    this.bind(p, '.card', (el) => {
      run.pick(+el.dataset.i);
      this.afterAction();
    });
    this.bind(p, '.reroll', () => {
      if (m.rerolls <= 0) return this.toast('没有重掷次数了');
      run.reroll();
    });
    this.bind(p, '.build', () => this.showBuild(() => this.showLevelUp(m)));
  }

  showBagFull(m) {
    const run = this.game.run;
    const L = run.loadout;
    const rows = L.relics
      .map((r, i) => {
        const def = RELIC_BY_ID[r.id];
        return `<button class="slot" data-i="${i}"><span class="sig" style="--sc:${KIND_COLOR.relic}">${esc(def.badge)}</span>
        <div><b>${esc(def.name)} <small>${r.lvl} 级</small></b><span class="eff sm">${effectHtml(describeMods(def.per, r.lvl), KIND_COLOR.relic)}</span></div><em>替换</em></button>`;
      })
      .join('');
    const o = m.offer;
    const p = this.open(
      `<div class="ttl">行囊已满<small>选择一件遗物替换，或放弃新遗物</small></div>
      <div class="newitem"><span class="sig" style="--sc:${KIND_COLOR.relic}">${esc(o.badge)}</span><div><b>${esc(o.name)}</b><span class="eff sm">${effectHtml(o.effect, KIND_COLOR.relic)}</span></div></div>
      <div class="slots">${rows}</div>
      <button class="btn discard">放弃新遗物（+5 金币）</button>`,
      'bag',
    );
    this.bind(p, '.slot', (el) => {
      run.bagReplace(+el.dataset.i);
      this.afterAction();
    });
    this.bind(p, '.discard', () => {
      run.bagReplace(-1);
      this.afterAction();
    });
  }

  showActiveFull(m) {
    const run = this.game.run;
    const rows = run.loadout.actives
      .map((a, i) => {
        const def = ACTIVE_BY_ID[a.id];
        return `<button class="slot" data-i="${i}"><span class="sig" style="--sc:${KIND_COLOR.active}">${esc(def.badge)}</span><div><b>${esc(def.name)} <small>${a.lvl} 级</small></b><span class="desc">${esc(def.desc)}</span></div><em>替换</em></button>`;
      })
      .join('');
    const p = this.open(
      `<div class="ttl">主动道具栏已满<small>新道具：${esc(m.offer.name)}</small></div><div class="note">${esc(m.offer.effect)}</div>
      <div class="slots">${rows}</div><button class="btn discard">放弃新道具</button>`,
      'bag',
    );
    this.bind(p, '.slot', (el) => {
      run.activeReplace(+el.dataset.i);
      this.afterAction();
    });
    this.bind(p, '.discard', () => {
      run.activeReplace(-1);
      this.afterAction();
    });
  }

  // 试用结束：不显示数字，只给对比条和推荐
  showTrial(m) {
    const run = this.game.run;
    const tr = m.trial;
    const L = run.loadout;
    const oldL = { ...L, weapon: tr.old.weapon, affixes: tr.old.affixes };
    const pOld = evaluate(oldL, { ratio: tr.corr.ratio, ratioS: run.corrS.ratio, rho: run.rhoStd }).P;
    const pNew = run.rating.P;
    const keepBetter = pNew >= pOld;
    const mx = Math.max(m.dpsNew, m.dpsOld, 1);
    const chips = (a) =>
      Object.entries(a)
        .map(([id, lv]) => `<span class="achip" style="--ac:${AFFIX_BY_ID[id].color}">${esc(AFFIX_BY_ID[id].name)}<b>${lv}</b></span>`)
        .join('') || '<span class="none">无词条</span>';
    const p = this.open(
      `<div class="ttl">试用结束<small>换武器会失去旧武器的全部词条，遗物和主动道具保留</small></div>
      <div class="cmp">
        <div class="side ${keepBetter ? 'rec' : ''}" style="--wc:${weaponTitle(L.weapon, L.affixes).color}"><b>${esc(weaponTitle(L.weapon, L.affixes).name)}</b><div class="chips">${chips(L.affixes)}</div>
          <div class="meter"><i style="width:${(m.dpsNew / mx) * 100}%"></i></div><small>试用期间输出</small>${keepBetter ? '<span class="tag">推荐</span>' : ''}</div>
        <div class="side ${keepBetter ? '' : 'rec'}" style="--wc:${weaponTitle(tr.old.weapon, tr.old.affixes).color}"><b>${esc(weaponTitle(tr.old.weapon, tr.old.affixes).name)}</b><div class="chips">${chips(tr.old.affixes)}</div>
          <div class="meter"><i style="width:${(m.dpsOld / mx) * 100}%"></i></div><small>换枪前输出</small>${keepBetter ? '' : '<span class="tag">推荐</span>'}</div>
      </div>
      <div class="row"><button class="btn gold keep">保留新武器</button><button class="btn revert">换回原武器</button></div>`,
      'trial',
    );
    this.bind(p, '.keep', () => {
      run.trialDecide(true);
      this.afterAction();
    });
    this.bind(p, '.revert', () => {
      run.trialDecide(false);
      this.afterAction();
    });
  }

  // 宝箱战利品提示：左下角、摇杆上方的一小块区域，夹在角色和摇杆之间，宽度不超过屏幕的 40%。
  // 不暂停游戏、不拦截点击（pointer-events:none），不和角色、顶部信息、右侧按钮、摇杆重叠。
  // 每个宝箱一张小卡：一行标题 + 一串小标签（最多 6 个，其余折叠成“+N”）；同时最多留 2 张。
  loot(info) {
    const box = this.lootEl;
    if (!box) return;
    const MAX = 6;
    const chips = info.items.slice(0, MAX).map((c) => {
      const tier = RARITY[c.tier] || RARITY[0];
      const color = c.color || (c.kind === 'affix' && c.def ? c.def.color : KIND_COLOR[c.kind] || '#d8ccb4');
      const txt = c.kind === 'gold' ? `金币+${c.v}` : c.kind === 'dice' ? `重掷+${c.v || 1}` : c.name;
      const lv = c.lvl ? `<b>${c.lvl}</b>` : '';
      return `<span style="--tc:${tier.color};--ic:${color}">${esc(txt)}${lv}</span>`;
    });
    if (info.items.length > MAX) chips.push(`<span class="more">+${info.items.length - MAX}</span>`);
    const best = Math.max(0, ...info.items.map((c) => c.tier || 0));
    const card = document.createElement('div');
    card.className = `loot t${best} ${info.big ? 'big' : ''}`;
    card.innerHTML = `<div class="lh"><em></em>${info.big ? 'Boss 宝箱' : '宝箱'}<small>已获得 ${info.n} 件</small></div><div class="lc">${chips.join('')}</div>`;
    box.appendChild(card);
    while (box.children.length > 2) box.firstElementChild.remove();
    const life = 2400 + Math.min(info.items.length, MAX) * 300;
    setTimeout(() => card.classList.add('out'), life);
    setTimeout(() => card.remove(), life + 450);
  }

  showPause() {
    const run = this.game.run;
    if (!run || run.over) return;
    this.paused = true;
    this.stick.active = false;
    const p = this.open(
      `<div class="ttl">暂停</div>
      <button class="btn gold resume">继续</button>
      <button class="btn build">查看构筑</button>
      <button class="btn set">设置</button>
      <button class="btn quit">放弃本局</button>`,
      'pause',
    );
    this.bind(p, '.resume', () => this.resume());
    this.bind(p, '.build', () => this.showBuild(() => this.showPause()));
    this.bind(p, '.set', () => this.showSettings(true));
    this.bind(p, '.quit', (el) => {
      if (!el.classList.contains('confirm')) {
        el.classList.add('confirm');
        el.textContent = '确认放弃？（按当前进度结算金币）';
        return;
      }
      this.paused = false;
      this.close();
      run.finish(false);
    });
  }

  resume() {
    const cur = this.game.run;
    if (cur && cur.over) return;
    this.paused = false;
    this.game.sfx.resume();
    this.game.resetClock();
    const run = this.game.run;
    if (run && run.modal) this.show(run.modal);
    else this.close();
  }

  showBuild(back) {
    const run = this.game.run;
    const L = run.loadout;
    const w = L.weapon;
    const st = run.stBase;
    const affs =
      Object.entries(L.affixes)
        .map(([id, lv]) => {
          const a = AFFIX_BY_ID[id];
          return `<li style="--ac:${a.color}"><span class="sig sm" style="--sc:${a.color}">${esc(a.badge)}</span><div><b>${esc(a.name)} <small>${lv} 级</small></b><span class="eff sm">${effectHtml(describeMods(a.per, lv, w.affixPower || 1), a.color)}</span></div></li>`;
        })
        .join('') || '<li class="none">暂无词条</li>';
    const rel =
      L.relics
        .map((x) => {
          const d = RELIC_BY_ID[x.id];
          return `<li><span class="sig sm" style="--sc:${KIND_COLOR.relic}">${esc(d.badge)}</span><div><b>${esc(d.name)} <small>${x.lvl} 级</small></b><span class="eff sm">${effectHtml(describeMods(d.per, x.lvl), KIND_COLOR.relic)}</span></div></li>`;
        })
        .join('') || '<li class="none">暂无遗物</li>';
    const act =
      L.actives
        .map((a, i) => {
          if (!a) return '';
          const d = ACTIVE_BY_ID[a.id];
          const info = run.activeInfo(i);
          return `<li><span class="sig sm" style="--sc:${KIND_COLOR.active}">${esc(d.badge)}</span><div><b>${esc(d.name)} <small>${a.lvl} 级 · 冷却 ${info.max.toFixed(0)} 秒</small></b><span class="desc">${esc(d.desc)}</span></div></li>`;
        })
        .join('') || '<li class="none">暂无主动道具</li>';
    const perks =
      Object.entries(L.perks || {})
        .map(([id, lv]) => {
          const d = PERK_BY_ID[id];
          return `<span class="achip" style="--ac:${d.color}">${esc(d.name)}<b>${lv}</b></span>`;
        })
        .join('') || '<span class="none">暂无</span>';
    const pacts = (L.pacts || [])
      .map((id) => {
        const d = PACT_BY_ID[id];
        return `<li><span class="sig sm" style="--sc:#ff4a8a">契</span><div><b>${esc(d.name)}</b><span class="eff sm">${effectHtml(d.goodDesc || describeMods(d.good), '#8fffb0')}</span><span class="eff sm">${effectHtml(d.badDesc || describeMods(d.bad), '#ff6a7a')}</span></div></li>`;
      })
      .join('');
    const boons = (L.boons || [])
      .map((id) => {
        const d = BOON_BY_ID[id];
        return `<li><span class="sig sm" style="--sc:${d.color}">${esc(d.badge)}</span><div><b>${esc(d.name)}</b><span class="desc">${esc(d.desc)}</span></div></li>`;
      })
      .join('');
    const sets = activeSets(L.relics)
      .filter((a) => a.count > 0)
      .map((a) => {
        const tiers = a.set.tiers.map((t, i) => `<span class="${i < a.tier ? 'on' : ''}">${t.n}件：${esc(describeMods(t.per))}</span>`).join('');
        return `<li style="--ac:${a.set.color}"><span class="sig sm" style="--sc:${a.set.color}">${esc(a.set.tag)}</span><div><b>${esc(a.set.name)} <small>${a.count} 件</small></b><span class="tiers">${tiers}</span></div></li>`;
      })
      .join('');
    const reacts = REACTIONS.filter((re) => st[re.trigger] > 0 && st[re.on] > 0)
      .map((re) => `<li><span class="sig sm" style="--sc:${re.color}">${esc(re.name[0])}</span><div><b>${esc(re.name)}</b><span class="desc">${esc(re.desc)}</span></div></li>`)
      .join('');
    const statuses = STATUS.filter((s) => st[s.id] > 0)
      .map((s) => `<span class="achip" style="--ac:${s.color}">${esc(s.name)}<b>${Math.round(st[s.id])}</b></span>`)
      .join('');
    const stat = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
    const p = this.open(
      `<div class="ttl">构筑</div>
      <div class="wbanner" style="--wc:${run.weaponName.color}"><b>${esc(run.weaponName.name)}</b><span>${esc(w.legend ? w.legend.desc : w.desc)}</span></div>
      <div class="stats">
        ${stat('单发伤害', st.dmg.toFixed(1))}${stat('攻速', st.rate.toFixed(2))}${stat('弹道', st.proj)}
        ${stat('暴击', Math.round(st.cc * 100) + '%')}${stat('暴伤', '×' + st.cm.toFixed(1))}${stat('穿透', st.pierce)}
        ${stat('生命', Math.round(st.maxHp))}${stat('减伤', Math.round((1 - st.dmgTaken) * 100) + '%')}${stat('移速', Math.round(st.speed))}
      </div>
      ${statuses ? `<div class="sec"><span>异常积累</span><small>每次命中</small></div><div class="chips">${statuses}</div>` : ''}
      <div class="sec"><span>武器词条</span><small>${Object.keys(L.affixes).length}/6</small></div><ul class="blist">${affs}</ul>
      <div class="sec"><span>遗物</span><small>${L.relics.length}/${L.bag}</small></div><ul class="blist">${rel}</ul>
      ${sets ? `<div class="sec"><span>遗物共鸣</span></div><ul class="blist">${sets}</ul>` : ''}
      ${reacts ? `<div class="sec"><span>状态反应</span></div><ul class="blist">${reacts}</ul>` : ''}
      <div class="sec"><span>角色强化</span></div><div class="chips">${perks}</div>
      ${boons ? `<div class="sec"><span>秘法恩赐</span></div><ul class="blist">${boons}</ul>` : ''}
      ${pacts ? `<div class="sec"><span>混沌契约</span></div><ul class="blist">${pacts}</ul>` : ''}
      <div class="sec"><span>主动道具</span></div><ul class="blist">${act}</ul>
      <button class="btn back">返回</button>`,
      'build',
    );
    this.bind(p, '.back', back);
  }

  showOver(sum, isNewBest) {
    this.hud.classList.add('hidden');
    const diff = CONFIG.difficulties.find((d) => d.id === sum.diff);
    const p = this.open(
      `<div class="ttl ${sum.won ? 'win' : 'lose'}">${sum.won ? '凯旋' : '倒下了'}<small>${esc(diff.name)} · ${esc(WEAPON_BY_ID[sum.weapon].name)}</small></div>
      <div class="stats">
        <div><span>存活</span><b>${fmtTime(sum.time)}</b></div>
        <div><span>击杀</span><b>${sum.kills}</b></div>
        <div><span>等级</span><b>${sum.level}</b></div>
        <div><span>最高连杀</span><b>${sum.maxCombo}</b></div>
        <div><span>Boss</span><b>${sum.bosses}</b></div>
        <div><span>总伤害</span><b>${fmtNum(sum.dealt)}</b></div>
      </div>
      <div class="purse big"><span class="coin"></span><b>+${sum.gold}</b></div>
      ${isNewBest ? '<div class="newbest">新纪录</div>' : ''}
      <button class="btn gold again">再来一局</button><button class="btn home">返回主菜单</button>`,
      'over',
    );
    this.lockUntil = performance.now() + 800;
    this.bind(p, '.again', () => this.game.startRun());
    this.bind(p, '.home', () => {
      this.game.endRun();
      this.showMenu();
    });
  }
}
