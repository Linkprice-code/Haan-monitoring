// site + data → _site 폴더(GitHub Pages 배포용)
import fs from 'node:fs';
import path from 'node:path';
import { DATA, ROOT, readJson, writeJson, norm, kstIso } from './lib.mjs';

const OUT = process.env.OUT_DIR || path.join(ROOT, '_site');
const cfg = readJson(path.join(ROOT, 'config/brands.json'));
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'site'), OUT, { recursive: true });

// 날짜별 메타 조회 파일을 문구 단위로 합침(처음 확인일·최근 확인일)
const dir = path.join(DATA, 'meta');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
const ads = new Map(), firstDate = {}, status = {}; // status: 업체별 가장 최근 조회
for (const f of files) {
  const d = readJson(path.join(dir, f));
  for (const [b, s] of Object.entries(d.status)) { firstDate[b] ||= d.date; status[b] = { ...s, date: d.date }; }
  for (const a of d.ads) {
    const k = `${a.brand}|${a.official}|${norm(a.copy)}`;
    ads.set(k, { ...a, firstSeen: ads.get(k)?.firstSeen || d.date, lastSeen: d.date });
  }
}
const tagGroups = (copy) => cfg.groups.filter((g) => { const t = norm(copy); return g.adWords.some((w) => t.includes(norm(w))) && !g.adExclude.some((w) => t.includes(norm(w))); }).map((g) => g.id);
const list = [...ads.values()].map((a) => ({ ...a, groups: tagGroups(a.copy), active: a.lastSeen === status[a.brand]?.date, isNew: a.firstSeen === a.lastSeen && a.firstSeen > firstDate[a.brand] }));

const out = (n, o) => writeJson(path.join(OUT, 'data', n), o);
const blog = readJson(path.join(DATA, 'blog.json'), null);
out('config.json', cfg);
out('meta.json', { status, ads: list });
out('shopping.json', readJson(path.join(DATA, 'shopping.json'), null));
out('blog.json', blog);
out('site.json', { builtAt: kstIso(), run: readJson(path.join(DATA, 'logs/runs.json'), [])[0] || null });
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`build: 메타 문구 ${list.length}개 · 쇼핑 ${fs.existsSync(path.join(DATA, 'shopping.json')) ? '있음' : '수집 전'} · 블로그 ${blog ? '있음' : '수집 전'}`);
