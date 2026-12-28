// 无渲染数值模拟：node tools/sim.mjs --weapons=pistol,rifle --diff=normal --skill=good --seeds=3 [--log]
// 临时改参数：--set=rating.tRef:12,director.contactRate:2
import { CONFIG } from '../src/config.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? '1'];
  }),
);
if (args.set) {
  for (const kv of args.set.split(',')) {
    const [path, val] = kv.split(':');
    const keys = path.split('.');
    let o = CONFIG;
    while (keys.length > 1) o = o[keys.shift()];
    o[keys[0]] = +val;
  }
}
const { Run } = await import('../src/game/run.js');
const { Bot } = await import('../src/game/bot.js');
const { WEAPONS } = await import('../src/data/weapons.js');
const weapons = (args.weapons || 'all') === 'all' ? WEAPONS.map((w) => w.id) : args.weapons.split(',');
const diffs = (args.diff || 'normal').split(',');
const skills = (args.skill || 'good').split(',');
const seeds = +(args.seeds || 2);
const maxT = +(args.max || 800);
const dt = 1 / 30;
const verbose = !!args.log;

function simOne(weapon, diff, skill, seed) {
  const bot = new Bot(skill, args.pick || 'best');
  const run = new Run({ weapon, diff, seed, host: bot, fx: false, unlocked: WEAPONS.map((w) => w.id), meta: {} });
  bot.attach(run);
  const tl = [];
  let nextLog = 0;
  let ratioAcc = 0;
  let ratioN = 0;
  let corrAcc = 0;
  let corrN = 0;
  let nextC = 30;
  while (!run.over && run.t < maxT) {
    if (run.modal) {
      bot.resolve(run.modal);
      continue;
    }
    run.update(dt, bot.think(dt));
    const o = run.director.out;
    ratioAcc += o.Pm / Math.max(1e-6, run.ratingDir.P);
    ratioN++;
    if (run.t >= nextC) {
      nextC += 10;
      corrAcc += Math.log(Math.max(1e-3, run.corr.raw || 1));
      corrN++;
    }
    if (run.t >= nextLog) {
      nextLog += 60;
      tl.push({
        t: Math.round(run.t),
        lv: run.level,
        P: +run.rating.P.toFixed(2),
        O: Math.round(run.rating.O),
        dps: Math.round(run.dps),
        corr: +run.corr.raw.toFixed(2),
        rho: +(run.rho * 1e4).toFixed(1),
        m: +(o.Pm / run.ratingDir.P).toFixed(2),
        alive: run.world.enemies.length,
        hp: Math.round(run.world.player.hp) + '/' + Math.round(run.world.player.maxHp),
        h: Math.round(o.h),
        a: +o.a.toFixed(1),
        r: +o.r.toFixed(2),
      });
    }
  }
  // 奖励间隔
  const rewardTimes = run.events.filter((e) => ['level', 'chest', 'drop'].includes(e[1])).map((e) => e[0]);
  let maxGap = 0;
  let prev = 0;
  for (const t of rewardTimes) {
    maxGap = Math.max(maxGap, t - prev);
    prev = t;
  }
  const bigs = run.events.filter((e) => e[1] === 'level' || e[1] === 'chest').map((e) => e[0]);
  let maxBigGap = 0;
  prev = 0;
  for (const t of bigs) {
    maxBigGap = Math.max(maxBigGap, t - prev);
    prev = t;
  }
  const levels = run.events.filter((e) => e[1] === 'level').map((e) => e[0]);
  let maxLvGap = 0;
  prev = 0;
  for (const t of levels) {
    maxLvGap = Math.max(maxLvGap, t - prev);
    prev = t;
  }
  return {
    weapon,
    diff,
    skill,
    seed,
    t: Math.round(run.t),
    won: run.won,
    lv: run.level,
    kills: run.kills,
    P: +run.rating.P.toFixed(2),
    corr: +run.corr.raw.toFixed(2),
    corrAvg: +Math.exp(corrAcc / Math.max(1, corrN)).toFixed(2),
    mAvg: +(ratioAcc / ratioN).toFixed(2),
    maxGap: +maxGap.toFixed(1),
    maxLvGap: +maxLvGap.toFixed(1),
    maxBigGap: +maxBigGap.toFixed(1),
    chests: run.events.filter((e) => e[1] === 'chest').length,
    bosses: run.bossesKilled,
    taken: Math.round(run.dmgTaken),
    tl,
    picks: run.events.filter((e) => e[1] === 'pick').map((e) => e[2]),
  };
}

const rows = [];
const t0 = Date.now();
for (const d of diffs)
  for (const s of skills)
    for (const w of weapons)
      for (let i = 0; i < seeds; i++) {
        const r = simOne(w, d, s, 1000 + i * 7919);
        rows.push(r);
        if (verbose) {
          console.log(`\n== ${w} ${d} ${s} seed${i}`);
          console.table(r.tl);
          console.log('picks:', r.picks.join(' '));
        }
        const { tl, picks, ...brief } = r;
        console.log(JSON.stringify(brief));
      }
console.log(`\n${rows.length} runs in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
// 汇总
const by = {};
for (const r of rows) {
  const k = `${r.diff}/${r.skill}/${r.weapon}`;
  (by[k] ||= []).push(r);
}
const summary = Object.entries(by).map(([k, rs]) => ({
  key: k,
  avgT: Math.round(rs.reduce((s, r) => s + r.t, 0) / rs.length),
  win: rs.filter((r) => r.won).length + '/' + rs.length,
  lv: Math.round(rs.reduce((s, r) => s + r.lv, 0) / rs.length),
  P: +(rs.reduce((s, r) => s + r.P, 0) / rs.length).toFixed(2),
  corr: +Math.exp(rs.reduce((s, r) => s + Math.log(r.corrAvg), 0) / rs.length).toFixed(2),
  maxGap: Math.max(...rs.map((r) => r.maxGap)),
  maxLvGap: Math.max(...rs.map((r) => r.maxLvGap)),
  maxBigGap: Math.max(...rs.map((r) => r.maxBigGap)),
}));
console.table(summary);
