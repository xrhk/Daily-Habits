// 本地存档。读写失败（隐私模式、容量不足、数据损坏）时按无存档继续。
import { CONFIG } from '../config.js';
import { WEAPONS } from '../data/weapons.js';

const DEFAULT = () => ({
  v: 3,
  gold: 0,
  meta: {},
  unlocked: WEAPONS.filter((w) => !w.unlock).map((w) => w.id),
  best: {},
  runs: 0,
  settings: { sound: true, autoCast: false, debug: false, numbers: true, diff: 'normal', weapon: 'mage' },
});

export function loadSave() {
  const d = DEFAULT();
  try {
    const raw = localStorage.getItem(CONFIG.saveKey);
    if (!raw) return d;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return d;
    d.gold = Number.isFinite(s.gold) ? Math.max(0, Math.floor(s.gold)) : 0;
    if (s.meta && typeof s.meta === 'object') for (const k in s.meta) if (Number.isFinite(s.meta[k])) d.meta[k] = s.meta[k];
    if (Array.isArray(s.unlocked)) d.unlocked = [...new Set([...d.unlocked, ...s.unlocked.filter((id) => WEAPONS.some((w) => w.id === id))])];
    if (s.best && typeof s.best === 'object') d.best = s.best;
    d.runs = s.runs | 0;
    if (s.settings && typeof s.settings === 'object') Object.assign(d.settings, s.settings);
    // v1/v2 存档迁移：移除原第一职业后，将旧存档的默认选择迁移到专属魔法师。
    if ((s.v | 0) < 3) d.settings.weapon = 'mage';
    d.v = 3;
    if (!d.unlocked.includes(d.settings.weapon)) d.settings.weapon = d.unlocked[0];
  } catch (e) {
    /* 损坏的存档：按无存档继续 */
  }
  return d;
}

// 中途存档单独存一个键，体积小、写得勤，坏了也不影响主存档
const RUN_KEY = CONFIG.saveKey + '_run';
export function loadRunSnap() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.v !== 1 || !Number.isFinite(s.t) || !WEAPONS.some((w) => w.id === s.weapon)) return null;
    return s;
  } catch (e) {
    return null;
  }
}
export function writeRunSnap(snap) {
  try {
    localStorage.setItem(RUN_KEY, JSON.stringify(snap));
    return true;
  } catch (e) {
    return false;
  }
}
export function clearRunSnap() {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch (e) {
    /* 忽略 */
  }
}

export function writeSave(s) {
  try {
    localStorage.setItem(CONFIG.saveKey, JSON.stringify(s));
    return true;
  } catch (e) {
    return false;
  }
}
