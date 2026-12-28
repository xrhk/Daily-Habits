// 稀有奇物出现率核对：用机器人跑若干局，统计每局有多少次“机会”（升级界面、混沌商人、陨星宝箱、随机事件），
// 再按 config.rares 的概率算出“一局里至少出现一次神话 / 绝品”的概率。
//   node tools/rares.mjs --runs=40
import { CONFIG } from '../src/config.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const RUNS = +(args.runs || 30);
const { Run } = await import('../src/game/run.js');
const { Bot } = await import('../src/game/bot.js');
const { WEAPONS } = await import('../src/data/weapons.js');

const RC = CONFIG.rares;
const stat = { screens: [], chaos: [], meteor: [], events: [], hounds: 0, seenExalted: 0, seenMythic: 0 };
for (let i = 0; i < RUNS; i++) {
  const wid = WEAPONS[i % WEAPONS.length].id;
  const bot = new Bot('good');
  const run = new Run({ weapon: wid, diff: ['normal', 'hard'][i % 2], seed: 9000 + i * 37, host: bot, unlocked: WEAPONS.map((w) => w.id), meta: {} });
  bot.attach(run);
  let screens = 0;
  let chaos = 0;
  let meteor = 0;
  let exalted = false;
  let mythic = false;
  const mk = run.makeLevelModal.bind(run);
  run.makeLevelModal = () => {
    const m = mk();
    screens++;
    if (m.offers.some((c) => c.exalted)) exalted = true;
    if (m.offers.some((c) => c.mythic)) mythic = true;
    return m;
  };
  const op = run.openPact.bind(run);
  run.openPact = (n) => {
    chaos++;
    return op(n);
  };
  const ol = run.openLegend.bind(run);
  run.openLegend = (n) => {
    meteor++;
    return ol(n);
  };
  while (!run.over && run.t < 800) {
    if (run.modal) {
      bot.resolve(run.modal);
      continue;
    }
    run.update(1 / 30, bot.think(1 / 30));
  }
  stat.screens.push(screens);
  stat.chaos.push(chaos);
  stat.meteor.push(meteor);
  stat.events.push(run.events.filter((e) => e[1] === 'event').length);
  if (exalted) stat.seenExalted++;
  if (mythic) stat.seenMythic++;
}
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
// 每局神话概率：对每局的机会数分别计算再取平均（局与局之间机会数差别很大）
let pm = 0;
let pe = 0;
for (let i = 0; i < RUNS; i++) {
  const none = Math.pow(1 - RC.mythic, stat.screens[i]) * Math.pow(1 - RC.chaosMythic, stat.chaos[i]) * Math.pow(1 - RC.meteorRed, stat.meteor[i]) * Math.pow(1 - RC.eventGodsend, stat.events[i]);
  pm += 1 - none;
  pe += 1 - Math.pow(1 - RC.exalted * (1 - RC.mythic), stat.screens[i]);
}
pm /= RUNS;
pe /= RUNS;
console.log(`${RUNS} 局：平均每局 升级界面 ${avg(stat.screens).toFixed(1)} 次，混沌商人 ${avg(stat.chaos).toFixed(2)} 次，陨星宝箱 ${avg(stat.meteor).toFixed(2)} 次，随机事件 ${avg(stat.events).toFixed(1)} 次`);
console.log(`按概率计算：一局出现神话的概率 ${(pm * 100).toFixed(2)}%（约 ${Math.round(1 / pm)} 局一次）`);
console.log(`按概率计算：一局至少见到一张绝品的概率 ${(pe * 100).toFixed(1)}%（驯犬哨更高）`);
console.log(`本次实际：见到绝品的局 ${stat.seenExalted}/${RUNS}，见到神话的局 ${stat.seenMythic}/${RUNS}`);
