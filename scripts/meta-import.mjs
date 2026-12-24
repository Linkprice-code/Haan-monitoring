// 메타 광고 라이브러리 조회 결과 → data/meta/YYYY-MM-DD.json
// 사용: node scripts/meta-import.mjs <raw.json> [YYYY-MM-DD]
// raw.json: { "searches": [ { "brand": "shark", "by": "page" | "keyword", "results": <ads_library_search 결과(문자열 또는 객체)> }, ... ] }
// 업체 광고로 보는 기준: 공식 페이지(metaPageIds) 광고이거나, 링크 제목에 업체 단어(metaKeywords)가 있는 광고.
// 같은 업체·같은 링크 제목·같은 공식 여부의 광고는 한 건으로 묶고 광고 수를 함께 적습니다.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, ROOT, kstDate, readJson, writeJson, norm } from './lib.mjs';

const [rawFile, dateArg] = process.argv.slice(2);
if (!rawFile) { console.error('사용: node scripts/meta-import.mjs <raw.json> [YYYY-MM-DD]'); process.exit(1); }
const DATE = dateArg || kstDate();
const cfg = readJson(path.join(ROOT, 'config/brands.json'));
const brands = Object.fromEntries(cfg.brands.map((b) => [b.id, b]));
const raw = JSON.parse(fs.readFileSync(rawFile, 'utf8').replace(/^\uFEFF/, ''));

const parse = (r) => {
  let x = typeof r === 'string' ? JSON.parse(r) : r;
  if (typeof x?.results === 'string') x = JSON.parse(x.results); else if (x?.results?.ads) x = x.results;
  if (!Array.isArray(x?.ads)) throw new Error('조회 결과에 ads 배열이 없음');
  return x;
};
// '|' 로 이어진 반복 구간과 {{product.name}} 같은 자동 채움 자리, 페이지 이름만 있는 구간을 정리
const cleanTitle = (t, page) => {
  const parts = [...new Set(String(t || '').split('|').map((s) => s.trim()).filter((s) => s && s !== page && !/^\{\{.*\}\}$/.test(s)))];
  return parts.slice(0, 3).join(' | ').slice(0, 200) + (parts.length > 3 ? ' 외' : '');
};

const groups = new Map(), seen = new Set(), status = {};
for (const s of raw.searches || []) {
  const b = brands[s.brand];
  if (!b) { console.warn('알 수 없는 업체', s.brand); continue; }
  const res = parse(s.results);
  const st = (status[b.id] ||= { matched: 0 });
  if (s.by === 'page') { st.pageTotal = res.estimated_total_count ?? null; st.pageFetched = res.ads.length; }
  for (const ad of res.ads) {
    if (seen.has(`${b.id}|${ad.id}`)) continue;
    const official = (b.metaPageIds || []).includes(String(ad.page_id));
    if (!official && !b.metaKeywords.some((k) => norm(ad.ad_creative_link_title).includes(norm(k)))) continue;
    seen.add(`${b.id}|${ad.id}`); st.matched++;
    const copy = cleanTitle(ad.ad_creative_link_title, ad.page_name);
    const key = `${b.id}|${official}|${norm(copy)}`;
    const g = groups.get(key) || { brand: b.id, copy, official, pages: new Set(), ids: [], starts: [] };
    g.pages.add(ad.page_name || String(ad.page_id));
    g.ids.push(String(ad.id));
    if (ad.ad_delivery_start_time) g.starts.push(kstDate(new Date(ad.ad_delivery_start_time * 1000)));
    groups.set(key, g);
  }
}
if (!Object.keys(status).length) { console.error('저장할 조회 결과가 없습니다. 파일을 만들지 않습니다.'); process.exit(1); }

const ads = [...groups.values()].map((g) => ({ brand: g.brand, copy: g.copy, official: g.official, pageName: [...g.pages].join(', '), count: g.ids.length, start: g.starts.sort()[0] || null, adId: g.ids.sort()[0] }));
const file = path.join(DATA, 'meta', `${DATE}.json`);
writeJson(file, { date: DATE, status, ads });
console.log(`meta-import ${DATE}: 업체 ${Object.keys(status).length}곳 조회 → 광고 ${seen.size}건 → 문구 ${ads.length}개`);
for (const [id, s] of Object.entries(status)) console.log(`  ${brands[id].name}: ${s.matched}건${s.pageTotal != null ? ` (공식 페이지 약 ${s.pageTotal}건 중 ${s.pageFetched}건 조회)` : ''}`);
const missing = cfg.brands.filter((b) => !status[b.id]).map((b) => b.name);
if (missing.length) console.log('  조회 안 됨:', missing.join(', '));
