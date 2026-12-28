// 构建：node tools/build.mjs [--zip | --dev]
// 产物是单文件 index.html：JS 内联，5KB 的图集以 data URI 内嵌，所以双击就能运行（file://），也能部署到任意子路径。
//   dist/index.html      正式产物；同时复制一份到项目根目录 index.html，方便直接双击
//   dist/licenses/       素材许可
//   --zip  额外生成 release/*.zip 并做自检
//   --dev  输出到 dist-dev/，暴露 window.__dbg 供浏览器自动化测试使用，不要提交这个目录
// 页面模板在 src/index.html，根目录的 index.html 是生成物，不要手改。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dev = process.argv.includes('--dev');
const dist = path.join(root, dev ? 'dist-dev' : 'dist');
const zipMode = process.argv.includes('--zip') && !dev;

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'licenses'), { recursive: true });

const tiles = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets/tiles.png')).toString('base64');

// ------------------------------------------------------------ 字体子集
// 标题、卡牌、词条、数字用站酷小薇（OFL）。只保留界面上会用这个字体显示的字符，
// 长段说明文字用系统字体，不进子集。新增文案后重新构建即可，缺字时浏览器自动回退到系统字体。
async function fontFace() {
  const src = path.join(root, 'assets/fonts/ZCOOLXiaoWei-Regular.ttf');
  if (!fs.existsSync(src)) return '';
  const { default: subsetFont } = await import('subset-font');
  const imp = (p) => import(path.join(root, p));
  const [{ WEAPONS }, { AFFIXES }, { RELICS }, { ACTIVES }, { META }, { STATUS }, { ENEMIES, ELITES, BOSSES }, { CONFIG, RARITY }, { STAT_LABEL }] = await Promise.all(
    ['src/data/weapons.js', 'src/data/affixes.js', 'src/data/relics.js', 'src/data/actives.js', 'src/data/meta.js', 'src/data/status.js', 'src/data/enemies.js', 'src/config.js', 'src/game/stats.js'].map(imp),
  );
  let text = '';
  for (const list of [WEAPONS, AFFIXES, RELICS, ACTIVES, META, STATUS, ENEMIES, ELITES, Object.values(BOSSES), CONFIG.difficulties, RARITY])
    for (const x of list) text += (x.name || '') + (x.badge || '') + (list === ACTIVES ? x.desc : '');
  for (const v of Object.values(STAT_LABEL)) text += v[0];
  // 去掉注释，只留字符串和页面文字
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');
  const files = ['src/ui/ui.js', 'src/game/run.js', 'src/game/director.js', 'src/game/world.js', 'src/game/events.js', 'src/game/rewards.js', 'src/game/naming.js', 'src/main.js', 'src/index.html'];
  // 数据表：名字、短描述都会用展示字体显示（长说明虽然用系统字体，但扫进来也不多）
  for (const f of fs.readdirSync(path.join(root, 'src/data'))) files.push('src/data/' + f);
  for (const f of files) text += strip(fs.readFileSync(path.join(root, f), 'utf8'));
  text += '0123456789+-×%.,:/!?·…（）ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz◆ ';
  // 站酷小薇里个别字形是坏的（渲染成实心方块），从子集里剔除，浏览器会自动用后备字体画这些字。
  // 检测方法：逐字对比展示字体和系统字体的墨迹覆盖率，覆盖率高出 20% 以上的就是可疑字形。
  const BAD_GLYPHS = new Set(['回']);
  const chars = [...new Set([...text].filter((c) => c.codePointAt(0) >= 0x20 && !/\s/.test(c) && !BAD_GLYPHS.has(c)))].join('') + ' ';
  const out = await subsetFont(fs.readFileSync(src), chars, { targetFormat: 'woff2' });
  console.log(`字体子集：${[...chars].length} 字，${out.length} 字节`);
  return `@font-face{font-family:GameFont;src:url(data:font/woff2;base64,${out.toString('base64')}) format("woff2");font-display:block}`;
}
const fontCss = await fontFace();

const res = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'iife',
  target: ['es2017', 'chrome61', 'safari11'],
  write: false,
  legalComments: 'none',
  define: { __DEV__: dev ? 'true' : 'false', __TILES__: JSON.stringify(tiles) },
  logLevel: 'warning',
});
// 内联进 <script> 前转义 “</script”，防止提前闭合标签
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
html = html.replace(/<style>([\s\S]*?)<\/style>/, (_, css) => {
  const min = css
    .replace(/\/\*(?!__FONT__)[\s\S]*?\*\//g, '')
    .replace(/\s*\n\s*/g, '')
    .replace(/\s*([{};,>])\s*/g, '$1');
  return `<style>${min.replace('/*__FONT__*/', () => fontCss)}</style>`;
});
const tag = '<script src="./game.js"></script>';
if (!html.includes(tag)) throw new Error('src/index.html 里找不到 ' + tag);
// 用函数做替换，避免压缩后代码里的 “$&” “$1” 被当成替换模式
html = html.replace(tag, () => `<script>${js}</script>`);
html = html.replace('<!doctype html>', () => '<!doctype html>\n<!-- 由 tools/build.mjs 生成，请修改 src/ 下的源码后重新构建 -->');
fs.writeFileSync(path.join(dist, 'index.html'), html);
for (const f of fs.readdirSync(path.join(root, 'licenses'))) fs.copyFileSync(path.join(root, 'licenses', f), path.join(dist, 'licenses', f));
if (!dev) fs.copyFileSync(path.join(dist, 'index.html'), path.join(root, 'index.html'));

// ------------------------------------------------------------ 自检
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error('发现符号链接：' + p);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(dist);
const total = files.reduce((s, f) => s + fs.statSync(f).size, 0);
const bad = files.filter((f) => /\.(exe|sh|bat|cmd|php|jsp|py|map|env)$/i.test(f) || path.basename(f).startsWith('.'));
const lower = new Set();
const dup = [];
for (const f of files) {
  const k = path.relative(dist, f).toLowerCase();
  if (lower.has(k)) dup.push(f);
  lower.add(k);
}
const ext = [];
for (const f of files.filter((x) => /\.(js|html|css)$/.test(x))) {
  const s = fs.readFileSync(f, 'utf8');
  const m = s.match(/(?:src|href|url)\s*[=(]\s*["']?(?:https?:)?\/\/[^"')\s]+/gi);
  if (m) ext.push(...m.map((x) => path.relative(dist, f) + ': ' + x));
  if (/(?:src|href)=["']\//.test(s)) ext.push(path.relative(dist, f) + ': 绝对路径');
}

console.log('dist 文件：');
for (const f of files) console.log(`  ${path.relative(dist, f).padEnd(40)} ${fs.statSync(f).size} B`);
console.log(`共 ${files.length} 个文件，${total} 字节（${(total / 1024).toFixed(1)} KB）`);
const checks = [
  ['入口 index.html 在根目录', fs.existsSync(path.join(dist, 'index.html'))],
  ['解压后 ≤ 52,428,800 字节', total <= 52428800],
  ['文件数 ≤ 300', files.length <= 300],
  ['无禁止文件类型 / sourcemap / 隐藏文件', bad.length === 0],
  ['无大小写重名', dup.length === 0],
  ['无外部 URL / 绝对路径引用', ext.length === 0],
];

if (zipMode) {
  const rel = path.join(root, 'release');
  fs.mkdirSync(rel, { recursive: true });
  const zip = path.join(rel, 'dark-tide-dungeon.zip');
  fs.rmSync(zip, { force: true });
  execFileSync('zip', ['-r', '-X', '-q', zip, '.', '-x', '*.DS_Store', '__MACOSX/*'], { cwd: dist });
  const zsize = fs.statSync(zip).size;
  const list = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  checks.push(['ZIP ≤ 20,971,520 字节', zsize <= 20971520]);
  checks.push(['ZIP 根目录直接是 index.html', list.includes('index.html')]);
  checks.push(['ZIP 内无 ../ 或绝对路径', list.every((n) => !n.startsWith('/') && !n.includes('..'))]);
  console.log(`ZIP：${zip}（${zsize} 字节）`);
}
let ok = true;
for (const [name, pass] of checks) {
  console.log(`${pass ? '通过' : '失败'}  ${name}`);
  ok &&= pass;
}
if (bad.length) console.log('禁止文件：', bad);
if (ext.length) console.log('外部引用：', ext);
if (!ok) process.exit(1);
