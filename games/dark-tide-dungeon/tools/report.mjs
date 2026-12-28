// 打印各武器理论数值与每个词条/遗物的收益：node tools/report.mjs
import { WEAPONS } from '../src/data/weapons.js';
import { AFFIXES } from '../src/data/affixes.js';
import { RELICS } from '../src/data/relics.js';
import { evaluate, gainOf } from '../src/game/rating.js';
import { CONFIG } from '../src/config.js';

const empty = (w) => ({ weapon: w, affixes: {}, relics: [], actives: [null, null], meta: {}, bag: 3 });
const rows = [];
for (const w of WEAPONS) {
  const L = empty(w);
  const e = evaluate(L);
  const lo = evaluate(L, { rho: CONFIG.rating.rho * 0.4 });
  const hi = evaluate(L, { rho: CONFIG.rating.rho * 2.5 });
  rows.push({ weapon: w.id, h: +e.hSelf.toFixed(1), O: +e.O.toFixed(1), S: +e.S.toFixed(1), K: +e.K.toFixed(2), P: +e.P.toFixed(3), 'O@0.4ρ': +lo.O.toFixed(1), 'O@2.5ρ': +hi.O.toFixed(1) });
}
console.log('基础数值（标准密度 ρ=' + CONFIG.rating.rho + '）');
console.table(rows);

const g = (L, f) => +(gainOf(L, f).gain * 100).toFixed(1);
const aff = [];
for (const w of WEAPONS) {
  const L = empty(w);
  const row = { weapon: w.id };
  for (const a of AFFIXES) row[a.id] = g(L, (l) => (l.affixes[a.id] = 1));
  aff.push(row);
}
console.log('1 级词条战力收益 %（基础武器）');
console.table(aff);
const rel = [];
for (const w of WEAPONS) {
  const L = empty(w);
  const row = { weapon: w.id };
  for (const r of RELICS) row[r.id] = g(L, (l) => l.relics.push({ id: r.id, lvl: 1 }));
  rel.push(row);
}
console.log('遗物战力收益 %（基础武器）');
console.table(rel);
