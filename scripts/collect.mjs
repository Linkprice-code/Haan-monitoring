// 매일 자동 수집: 네이버 쇼핑인사이트 클릭 지수 + 네이버 블로그 언급 수 (공식 API만 사용)
import path from 'node:path';
import { DATA, ROOT, kstDate, kstIso, addDays, monday, readJson, writeJson, sha1, norm, stripTags, matchesBrand, fetchJson } from './lib.mjs';

const cfg = readJson(path.join(ROOT, 'config/brands.json'));
const API = process.env.NAVER_API_BASE || 'https://naverapihub.apigw.ntruss.com';
const TODAY = process.env.RUN_DATE || kstDate();
const started = Date.now();
const env = process.env;
const brandOf = Object.fromEntries(cfg.brands.map((b) => [b.id, b]));
const nameOf = (b) => b.short || b.name; // 검색어에 쓰는 이름
const results = [];
const log = (collector, target, status, message = '') => {
  results.push({ collector, target, status, message: String(message).slice(0, 400) });
  console.log(`[${status}] ${collector} ${target} ${message}`);
};
const headersOf = (pre) => {
  const id = env[`NAVER_${pre}_CLIENT_ID`] || env.NAVER_CLIENT_ID, secret = env[`NAVER_${pre}_CLIENT_SECRET`] || env.NAVER_CLIENT_SECRET;
  return id && secret ? { 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': secret } : null;
};

/* ---------------- 쇼핑인사이트 ---------------- */
// 값은 클릭 수가 아니라 조회 묶음 안의 상대값이고 한 번에 5개까지만 조회된다.
// 그래서 모든 묶음에 같은 기준 검색어(anchor)를 넣고, 그 값으로 묶음끼리 척도를 맞춘다.
async function shoppingSeries(headers, anchorKw, keywords, start, unit) { // unit: 'week' | 'date'
  const out = {};
  let ref = null;
  const rest = keywords.filter((k) => k !== anchorKw);
  for (let i = 0; i < Math.max(rest.length, 1); i += 4) {
    const group = [anchorKw, ...rest.slice(i, i + 4)];
    const j = await fetchJson(`${API}/shopping/v1/category/keywords`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate: start, endDate: TODAY, timeUnit: unit, category: cfg.shopping.category, keyword: group.map((k, n) => ({ name: `k${n}`, param: [k] })) }),
    });
    const got = group.map(() => ({}));
    for (const r of j.results || []) for (const d of r.data || []) { const w = unit === 'week' ? monday(d.period) : d.period; const o = got[+r.title.slice(1)]; o[w] = (o[w] || 0) + d.ratio; }
    const sum = Object.values(got[0]).reduce((a, x) => a + x, 0);
    if (!sum) throw new Error(`기준 검색어 '${anchorKw}' 클릭 데이터가 없어 척도를 맞출 수 없음`);
    if (ref == null) { ref = sum; out[anchorKw] = got[0]; }
    group.slice(1).forEach((k, n) => { out[k] = Object.fromEntries(Object.entries(got[n + 1]).map(([w, v]) => [w, (v * ref) / sum])); });
  }
  return out;
}
const addUp = (list) => { const o = {}; for (const s of list) for (const [w, v] of Object.entries(s || {})) o[w] = +((o[w] || 0) + v).toFixed(6); return o; };

async function collectShopping() {
  const headers = headersOf('SHOP');
  const file = path.join(DATA, 'shopping.json');
  const old = readJson(file, { tables: {} });
  const start = addDays(monday(TODAY), -7 * (cfg.shopping.weeks - 1));
  const defs = [
    { id: 'all', name: '전체 경쟁사', brands: cfg.brands.filter((b) => b.main), words: (b) => b.shopKeywords, anchor: brandOf[cfg.shopping.anchor].shopKeywords[0] },
    ...cfg.groups.map((g) => ({ id: g.id, name: g.name, brands: g.brands.map((id) => brandOf[id]), words: (b) => [nameOf(b) + g.word], anchor: g.word, generic: true })),
  ];
  const tables = { ...old.tables };
  for (const t of defs) {
    if (!headers) { log('shopping', t.id, 'skipped', 'NAVER_CLIENT_ID/SECRET 미설정'); continue; }
    try {
      const kws = [...new Set(t.brands.flatMap(t.words))];
      const s = await shoppingSeries(headers, t.anchor, kws, start, 'week');
      const series = Object.fromEntries(t.brands.map((b) => [b.id, addUp(t.words(b).map((k) => s[k]))]));
      tables[t.id] = { updatedAt: kstIso(), startDate: start, endDate: TODAY, words: Object.fromEntries(t.brands.map((b) => [b.id, t.words(b)])), series, ...(t.generic ? { generic: s[t.anchor] } : {}), ...(old.tables[t.id]?.days ? { days: old.tables[t.id].days } : {}) };
      const n = Object.values(series).filter((o) => Object.values(o).some((v) => v > 0)).length;
      log('shopping', t.id, 'ok', `업체 ${t.brands.length}곳 중 클릭 데이터 있음 ${n}곳`);
      // 일별 값(주별과 척도가 다른 별도 상대값). 실패해도 주별 값은 그대로 저장
      try {
        const d = await shoppingSeries(headers, t.anchor, kws, start, 'date');
        tables[t.id].days = { updatedAt: kstIso(), startDate: start, endDate: TODAY, series: Object.fromEntries(t.brands.map((b) => [b.id, addUp(t.words(b).map((k) => d[k]))])), ...(t.generic ? { generic: d[t.anchor] } : {}) };
        log('shopping', `${t.id} 일별`, 'ok', `${start}부터`);
      } catch (e) { log('shopping', `${t.id} 일별`, 'error', e.message); }
    } catch (e) { log('shopping', t.id, 'error', e.message); } // 실패하면 직전 값 유지
  }
  if (Object.keys(tables).length) writeJson(file, { category: cfg.shopping.category, categoryName: cfg.shopping.categoryName, tables });
}

/* ---------------- 블로그 언급 ---------------- */
// 최신순으로 넘겨 가며 지난 수집일까지(첫 수집은 blog.weeks 주 전까지) 읽는다. 검색어당 최대 1,000건.
// from = 빠짐없이 읽었다고 볼 수 있는 가장 이른 날짜. 1,000건에서 끊기면 그 지점으로 당겨지고, 화면은 그 이전 주를 '미확인'으로 둔다.
async function collectBlog() {
  const headers = headersOf('BLOG');
  const file = path.join(DATA, 'blog.json');
  const db = readJson(file, { queries: {}, days: {} });
  const months = {};
  const monthFile = (m) => (months[m] ||= readJson(path.join(DATA, 'posts', `${m}.json`), {}));
  const lookback = addDays(monday(TODAY), -7 * (cfg.blog.weeks - 1));
  const jobs = [
    ...cfg.brands.filter((b) => b.main).flatMap((b) => cfg.blog.baseWords.map((w) => ({ b, scope: 'all', q: `${nameOf(b)} ${w}` }))),
    ...cfg.groups.flatMap((g) => g.brands.map((id) => ({ b: brandOf[id], scope: g.id, q: `${nameOf(brandOf[id])} ${g.word}` }))),
  ];
  for (const { b, scope, q } of jobs) {
    if (!headers) { log('blog', q, 'skipped', 'NAVER_CLIENT_ID/SECRET 미설정'); continue; }
    try {
      const prev = db.queries[q];
      const stop = prev ? addDays(prev.last, -3) : lookback; // 늦게 검색에 잡히는 글을 위해 3일 겹쳐 읽음
      let oldest = TODAY, reached = false, read = 0, added = 0;
      const found = [];
      for (let s = 1; s <= 901 && !reached; s += 100) {
        const j = await fetchJson(`${API}/search/v1/blog?query=${encodeURIComponent(q)}&display=100&start=${s}&sort=date&format=json`, { headers });
        const items = j.items || [];
        read += items.length;
        for (const it of items) {
          if (!/^\d{8}$/.test(it.postdate || '')) continue;
          const date = it.postdate.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
          if (date < oldest) oldest = date;
          if (date >= lookback && date <= TODAY) found.push({ date, url: it.link, title: stripTags(it.title), text: stripTags(`${it.title} ${it.description}`) });
        }
        if (items.length < 100 || oldest < stop) reached = true;
      }
      for (const p of found) {
        if (!matchesBrand(b, p.text)) continue;
        const t = norm(p.text);
        const scopes = cfg.groups.filter((g) => g.brands.includes(b.id) && t.includes(norm(g.word))).map((g) => g.id);
        if (b.main && cfg.blog.baseWords.some((w) => t.includes(norm(w)))) scopes.unshift('all');
        if (!scopes.length) continue;
        const m = monthFile(p.date.slice(0, 7)), id = sha1(`${b.id}|${p.url}`).slice(0, 16);
        const seen = m[id]?.scopes || [];
        const fresh = scopes.filter((x) => !seen.includes(x)); // 검색어마다 요약문이 달라 나중에 제품군이 확인되기도 함
        if (!fresh.length) continue;
        m[id] = { brand: b.id, date: m[id]?.date || p.date, title: p.title, url: p.url, scopes: [...seen, ...fresh] };
        const day = ((db.days[m[id].date] ||= {})[b.id] ||= {});
        for (const x of fresh) day[x] = (day[x] || 0) + 1;
        added++;
      }
      const from = reached ? prev?.from || lookback : addDays(oldest, 1);
      db.queries[q] = { brand: b.id, scope, from, last: TODAY };
      log('blog', q, 'ok', `${read}건 읽음 · 새 글 ${added}건${reached ? '' : ` · 1,000건 한도로 ${from} 이후만 확인`}`);
    } catch (e) { log('blog', q, 'error', e.message); }
  }
  if (!headers) return;
  db.days = Object.fromEntries(Object.entries(db.days).sort());
  db.updatedAt = kstIso();
  for (const [m, o] of Object.entries(months)) writeJson(path.join(DATA, 'posts', `${m}.json`), o);
  writeJson(file, db);
}

await collectShopping();
await collectBlog();

const runsFile = path.join(DATA, 'logs/runs.json');
const summary = { ok: 0, skipped: 0, error: 0 };
results.forEach((r) => summary[r.status]++);
writeJson(runsFile, [{ runAt: kstIso(), date: TODAY, durationMs: Date.now() - started, summary, results }, ...readJson(runsFile, [])].slice(0, 60));
console.log('summary', summary);
