// فحص تاب «سجل العمليات» على Worker وهمي بنفس منطق buildLogFilterSQL/orderByClause.
//   node docs/log-table-check.mjs <مسار assets/eco-table في المهارة> [نسخة index.html قديمة للمقارنة]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const [KIT, OLD] = process.argv.slice(2), ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { checkTables } = await import(pathToFileURL(path.resolve(KIT, 'suite.mjs'))); const { chromium } = createRequire(import.meta.url)('playwright');
let pass = 0, fail = 0; const is = (ok, m, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? '✅' : '❌'} ${m}${ok ? '' : `  ← ${JSON.stringify(d).slice(0, 400)}`}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms)), T = ['created', 'skipped', 'error'], NOW = Date.now();
const LOGS = Array.from({ length: 237 }, (_, i) => ({ id: i + 1, tool: 'wc_order_transfer', type: T[(i * 7) % 5 % 3], order_id: i % 9 ? String(7000 + i) : null, order_name: i % 9 ? `#${64000 + i}` : null, employee: null,
  timestamp: new Date(NOW - i * 3.7 * 3600e3).toISOString(), notes: i % 4 ? `نقل ${i} <b>تجربة</b>` : null, extra: i % 5 ? JSON.stringify({ wc_order_id: 9000 + i, wc_total: 100.4 * i }) : null }));
const calls = []; let failLogs = false;
function worker(u) {
  const q = u.searchParams, a = q.get('action'); if (!a) return {}; if (/^get_logs/.test(a)) calls.push([a, Object.fromEntries([...q].filter(([k]) => k !== 'action'))]);
  if (failLogs && /^get_logs/.test(a)) return { ok: false, error: 'D1 down' };
  const ty = (q.get('types') || '').split(',').filter(Boolean), s = q.get('search'), f = q.get('dateFrom'), t = q.get('dateTo');
  let r = LOGS.filter(e => (!ty.length || ty.includes(e.type)) && (!s || (e.order_name || '').includes(s) || (e.notes || '').includes(s)) && (!f || e.timestamp.slice(0, 10) >= f) && (!t || e.timestamp.slice(0, 10) <= t));
  if (a === 'get_logs_count') return { ok: true, total: r.length };
  const col = { date: 'timestamp', time: 'timestamp', orderName: 'order_name', type: 'type' }[q.get('sortBy')] || 'timestamp', d = q.get('sortDir') === 'asc' ? 1 : -1;
  const cmp = (x, y) => (x == null ? (y == null ? 0 : -1) : y == null ? 1 : x < y ? -1 : x > y ? 1 : 0);
  r = [...r].sort((x, y) => cmp(x[col], y[col]) * d || cmp(y.timestamp, x.timestamp));
  if (a === 'get_logs') return { ok: true, entries: r.slice(+q.get('offset'), +q.get('offset') + +q.get('limit')) };
  if (a === 'get_logs_export') return { ok: true, entries: r, cap: 50, total: r.length, truncated: true };
  return { ok: true, version: '9.9.9', employees: [], rows: [], checks: [], counts: {}, ledger: {} };
}
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: ['--no-sandbox'] } : {}), errs = [];
async function open(file) {
  const page = await b.newPage({ viewport: { width: 1440, height: 950 } }); page.on('pageerror', e => errs.push(e.message));
  await page.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === 't.local') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(file) }); if (/workers\.dev$/.test(u.hostname)) return r.fulfill({ json: worker(u), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); return r.abort(); });
  await page.addInitScript(() => localStorage.setItem('wc_order_transfer_worker_secret', 'x')); await page.goto('http://t.local/'); await sleep(200);
  await page.evaluate(() => { currentEmployee = { username: 't', displayName: 'ت' }; document.getElementById('loginOverlay').classList.add('hidden'); switchMainTab('log'); }); await sleep(400); return page;
}
const n = await open(path.join(ROOT, 'index.html'));
const read = p => p.evaluate(() => { const r = document.getElementById('panelLog'); return { n: (r.querySelector('.et-results-count') || r.querySelector('#filteredCount')).textContent, rows: [...r.querySelectorAll('tbody tr')].map(t => [...t.cells].map(c => c.innerHTML.trim() || '—')) }; });
const last = a => calls.filter(c => c[0] === a).at(-1)?.[1];
if (OLD) {
  console.log('— مقارنة قبل/بعد على نفس البيانات (الخلية الفاضية بقت «—» عن قصد)'); const o = await open(OLD);
  const same = async (m, fo, fn) => { await o.evaluate(fo); await sleep(650); const pa = JSON.stringify(last('get_logs')), A = await read(o); await n.evaluate(fn); await sleep(650); const pb = JSON.stringify(last('get_logs')), B = await read(n);
    const sortP = x => JSON.stringify(Object.entries(JSON.parse(x)).sort()); is(A.n === B.n && A.rows.length > 1 && JSON.stringify(A.rows) === JSON.stringify(B.rows), `${m}: نفس الصفوف والعدّاد (${B.n})`, [A.n, B.n, A.rows[0], B.rows[0]]); is(sortP(pa) === sortP(pb), `${m}: نفس الطلب للـ Worker`, [pa, pb]); };
  const q = v => { document.querySelector('[data-flt="orderName"]').click(); const i = document.querySelector('.et-pop [data-q]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); logTable.closePopups(); };
  await same('من غير فلاتر', () => fetchLog(), () => logTable.reload());
  await same('نوعين', () => { msToggleItem('type', 'error'); msToggleItem('type', 'skipped'); }, () => logTable.setFilter('type', ['error', 'skipped']));
  await same('+ ترتيب', () => toggleSort('orderName'), () => document.querySelector('[data-sort="orderName"]').click());
  await same('مسح الفلاتر والترتيب باقي', () => clearAllFilters(), () => logTable.clear());
  await same('صفحة 2', () => goPage(1), () => document.querySelector('[data-pg="1"]').click());
  await same('بحث', () => { const s = document.getElementById('searchInput'); s.value = '6400'; onSearchInput(s); }, new Function(`(${q})('6400')`));
  await same('+ آخر 7 أيام', () => applyRangePreset('last7'), () => { document.querySelector('[data-flt="date"]').click(); document.querySelector('.et-pop [data-preset="last7"]').click(); logTable.closePopups(); });
  await o.close(); await n.evaluate(() => { logTable.reset(); return logTable.reload(); });
}
console.log('— السلوك العام'); const s = await checkTables(n, { ids: ['log'] }); pass += s.pass; fail += s.fail;
console.log('— الخاص بالأداة');
await n.evaluate(() => logTable.setFilter('type', ['error'])); await sleep(200);
await n.evaluate(() => { window.ExcelJS = { Workbook: class { constructor() { this.xlsx = { writeBuffer: async () => new ArrayBuffer(1) }; } addWorksheet() { return { getRow: () => ({}), addRow() {} }; } } }; HTMLAnchorElement.prototype.click = () => {}; return exportLogXLSX(); });
is(JSON.stringify(last('get_logs_export')) === '{"types":"error"}', 'التصدير بنفس فلاتر الشاشة', last('get_logs_export')); is(await n.locator('.et-banner .export-warn').count() === 1, 'بانر «التصدير اتقص» ظاهر');
await n.evaluate(() => logTable.clear()); is(await n.locator('.export-warn').count() === 0, 'البانر بيختفي مع تغيير الفلتر'); await sleep(200);
failLogs = true; await n.evaluate(() => logTable.reload()); is(await n.locator('.et-err').count() === 1, 'فشل السجل ظاهر'); failLogs = false;
await n.evaluate(() => performLogout()); is(await n.evaluate(() => logTable.rows().length === 0 && !logTable.anyActive()), 'الخروج بيفضّي السجل والفلاتر');
is(!errs.length, 'صفر أخطاء JS', errs); if (process.env.SHOT) { await n.evaluate(() => { document.getElementById('loginOverlay').classList.add('hidden'); currentEmployee = {}; switchMainTab('log'); }); await sleep(400); await n.screenshot({ path: process.env.SHOT }); }
await b.close(); console.log(`${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل`); process.exit(fail ? 1 : 0);
