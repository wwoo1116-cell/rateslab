/* 계단 밖 글자크기·반경 재고 — `node docs/design-audit-2026-12-08/inventory.cjs src`
 * CDS 계단: fontSize {13,14,16,20,28,40,48,64} · borderRadius {4,8,12,16,24,32,40,48,56}
 */
const fs = require('fs'), path = require('path');
const OK = new Set([64, 48, 40, 28, 20, 16, 14, 13]);
const SCALE = new Set([4, 8, 12, 16, 24]);
function walk(d, o = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, o);
    else if (/\.(css|tsx|ts)$/.test(e.name)) o.push(p);
  }
  return o;
}
const font = {}, rad = {};
for (const f of walk(process.argv[2] || 'src')) {
  const t = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rel = f.split(path.sep).join('/');
  for (const m of t.matchAll(/font-size:\s*([0-9.]+)px/g)) {
    const v = +m[1]; if (!OK.has(v)) { (font[v] ||= {}); font[v][rel] = (font[v][rel] || 0) + 1; }
  }
  for (const m of t.matchAll(/fontSize[:=]\s*\{?\s*'?([0-9.]+)'?/g)) {
    const v = +m[1]; if (!OK.has(v)) { (font[v] ||= {}); font[v][rel] = (font[v][rel] || 0) + 1; }
  }
  for (const m of t.matchAll(/border-?[Rr]adius:\s*'?([0-9.]+)px/g)) {
    const v = +m[1]; (rad[v] ||= {}); rad[v][rel] = (rad[v][rel] || 0) + 1;
  }
}
const srt = (o) => Object.entries(o).sort((a, b) => a[0] - b[0]);
console.log('=== FONT px outside CDS scale ===');
for (const [v, m] of srt(font)) console.log(String(v).padStart(5), '|', Object.entries(m).map(([k, c]) => k + ' x' + c).join(' | '));
console.log('=== RADIUS raw px ===');
for (const [v, m] of srt(rad)) console.log(String(v).padStart(5), SCALE.has(+v) ? '(on-scale)' : '(off-scale)', '|', Object.entries(m).map(([k, c]) => k + ' x' + c).join(' | '));
