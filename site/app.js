/* 한경희생활과학 경쟁사 모니터 — data 폴더의 JSON만 읽습니다. */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#2463eb', '#e8710a', '#12805c', '#c4302b', '#7c3aed', '#0891b2', '#a16207', '#db2777', '#4d7c0f', '#64748b', '#be123c', '#0d9488', '#9333ea', '#b45309'];
const D = {};
const S = { view: 'all', n: 8, off: new Set(), blogMode: 'index', onlyGroup: false, past: false };

/* ---------- 날짜: 주는 월~일 ---------- */
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monday = (s) => addDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const md = (s) => `${+s.slice(5, 7)}/${+s.slice(8)}`;
const when = (s) => String(s || '').slice(0, 16).replace('T', ' ');
// 마지막 수집일이 속한 주까지 n주
const weeksTo = (last) => Array.from({ length: S.n }, (_, i) => addDays(monday(last), -7 * (S.n - 1 - i)));

const group = () => D.cfg.groups.find((g) => g.id === S.view);
const allBrands = () => (group() ? group().brands.map((id) => D.b[id]) : D.cfg.brands.filter((b) => b.main));
const brands = () => allBrands().filter((b) => !S.off.has(b.id));
const label = (b) => `<span class="dot" style="--bc:${b.color}"></span>${esc(b.name)}${b.own ? ' <span class="tag own">자사</span>' : ''}`;
const fmt = (x) => (x > 0 && x < 1 ? x.toFixed(2) : x.toFixed(1));
const NONE = '<span class="no">–</span>';

/* ---------- 공통 주별 표 ----------
   rows: [{ b, sub, v: [숫자|null] }]. null = 미확인.
   index=true 이면 표에 보이는 칸 중 최댓값을 100으로 바꿔 보여 준다. */
function weekly({ rows, weeks, last, index, cls, foot = '' }) {
  const max = Math.max(0, ...rows.flatMap((r) => r.v.map((x) => x || 0)));
  const k = index && max ? 100 / max : 1;
  const show = (x) => (index ? fmt(x * k) : x.toLocaleString('ko-KR'));
  // 증감은 끝난 주끼리만 비교: 마지막 주의 일요일까지 수집됐으면 그 주, 아니면 그 전 주
  const li = weeks.length - 1 - (last >= addDays(weeks.at(-1), 6) ? 0 : 1);
  // 순위는 확인된 주의 평균으로 매김(일부 주가 미확인인 업체가 합계 때문에 밀리지 않게)
  const avg = (r) => (r.t == null ? -1 : r.t / r.v.filter((x) => x != null).length);
  const total = (r) => (r.v.some((x) => x != null) ? r.v.reduce((a, x) => a + (x || 0), 0) : null);
  const sorted = rows.map((r) => ({ ...r, t: total(r), partial: r.v.some((x) => x == null) })).sort((a, b) => avg(b) - avg(a));
  let rank = 0;
  const body = sorted.map((r) => {
    const cells = r.v.map((x) => (x == null ? `<td class="num">${NONE}</td>` : `<td class="num heat ${cls}" style="--a:${(x ? 0.08 + 0.42 * (x / max) : 0).toFixed(2)}">${x ? show(x) : '<span class="no">0</span>'}</td>`)).join('');
    const a = r.v[li], p = r.v[li - 1];
    let chg = NONE;
    if (a != null && p != null) { const d = +(((a - p) * k).toFixed(index ? 1 : 0)); chg = !d ? '<span class="note">변화 없음</span>' : `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d).toFixed(index ? 1 : 0)}</span>`; }
    return `<tr class="${r.b.own ? 'ownrow' : ''}"><td>${label(r.b)}${r.sub ? `<div class="note">${esc(r.sub)}</div>` : ''}</td><td class="num">${r.t ? `<b>${++rank}위</b>` : NONE}</td>${cells}<td class="num">${chg}</td><td class="num"><b>${r.t == null ? '–' : show(r.t)}</b>${r.t != null && r.partial ? '<div class="note">일부 주 제외 · 순위는 주 평균</div>' : ''}</td></tr>`;
  }).join('');
  const head = weeks.map((w, i) => `<th class="num">${md(w)}~${md(addDays(w, 6))}${i > li ? '<div class="note">진행 중</div>' : ''}</th>`).join('');
  return `<div class="scroll card"><table class="weekly" style="min-width:${340 + weeks.length * 82}px"><thead><tr><th>업체</th><th class="num">순위</th>${head}<th class="num">지난주 증감</th><th class="num">${S.n}주 합계</th></tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

/* ---------- 쇼핑 클릭지수 ---------- */
function shopping() {
  const g = group(), t = D.shop?.tables?.[S.view];
  const h = `<h2>네이버쇼핑 클릭지수 <small>쇼핑인사이트 · ${g ? `‘업체명+${esc(g.word)}’ 검색어` : '업체명 검색어'}</small></h2>`;
  if (!t) return `${h}<div class="empty">아직 수집 전입니다. 네이버 API 키를 등록하고 자동 수집을 한 번 실행하면 표시됩니다.</div>`;
  const weeks = weeksTo(t.endDate);
  const rows = brands().map((b) => {
    const o = t.series[b.id];
    const any = o && Object.values(o).some((x) => x > 0);
    // 조회 기간 내내 값이 없는 업체는 0이 아니라 미확인(검색량이 적으면 네이버가 값을 주지 않음)
    return { b, sub: `‘${(t.words[b.id] || []).join('’ + ‘')}’${any ? '' : ' · 클릭 데이터 없음'}`, v: weeks.map((w) => (any && w >= t.startDate ? o[w] || 0 : null)) };
  });
  let foot = '';
  if (g && t.generic) {
    const v = weeks.map((w) => (w >= t.startDate ? t.generic[w] || 0 : null)), m = Math.max(0, ...v.map((x) => x || 0));
    foot = `<tfoot><tr><td>참고: ‘${esc(g.word)}’ 전체<div class="note">자체 최고 주 = 100, 업체와 다른 척도</div></td><td class="num">${NONE}</td>${v.map((x) => `<td class="num">${x == null || !m ? NONE : fmt((x / m) * 100)}</td>`).join('')}<td class="num">${NONE}</td><td class="num">${NONE}</td></tr></tfoot>`;
  }
  return `${h}${weekly({ rows, weeks, last: t.endDate, index: true, cls: 'shop', foot })}
  <p class="note">표에서 가장 높은 칸을 100으로 둔 상대 지수입니다(${esc(D.shop.categoryName)} 분야). ${g ? `업체 이름과 제품명을 함께 검색한 클릭만 비교합니다. 네이버는 ‘${esc(g.word)}’만 검색한 뒤 어느 업체 상품을 눌렀는지는 제공하지 않습니다.` : '업체명 검색이라 청소기·다리미가 아닌 다른 제품 클릭도 포함됩니다. 제품별 비교는 위 탭에서 볼 수 있습니다.'} 갱신 ${when(t.updatedAt)}</p>`;
}

/* ---------- 블로그 언급 지수 ---------- */
function blog() {
  const g = group(), bl = D.blog, isIdx = S.blogMode === 'index';
  const seg = `<span class="seg"><button data-blog="index" class="${isIdx ? 'on' : ''}">지수</button><button data-blog="count" class="${isIdx ? '' : 'on'}">글 수</button></span>`;
  const h = `<h2 class="wkhead">블로그 언급 지수 <small>네이버 블로그 · 작성일 기준</small> ${seg}</h2>`;
  const qs = Object.values(bl?.queries || {}).filter((q) => q.scope === S.view);
  if (!qs.length) return `${h}<div class="empty">아직 수집 전입니다. 네이버 API 키를 등록하고 자동 수집을 한 번 실행하면 표시됩니다.</div>`;
  const last = qs.map((q) => q.last).sort().at(-1), weeks = weeksTo(last);
  const sums = {};
  for (const [d, o] of Object.entries(bl.days)) { const w = monday(d); for (const [b, c] of Object.entries(o)) if (c[S.view]) { const k = `${b}|${w}`; sums[k] = (sums[k] || 0) + c[S.view]; } }
  const need = g ? 1 : D.cfg.blog.baseWords.length;
  const rows = brands().map((b) => {
    const mine = qs.filter((q) => q.brand === b.id);
    const from = mine.length === need ? mine.map((q) => q.from).sort().at(-1) : null;
    return { b, sub: from ? '' : '수집 전', v: weeks.map((w) => (from && w >= from ? sums[`${b.id}|${w}`] || 0 : null)) };
  });
  const base = D.cfg.blog.baseWords.join('·');
  return `${h}${weekly({ rows, weeks, last, index: isIdx, cls: '' })}
  <p class="note">${isIdx ? '표에서 가장 글이 많은 칸을 100으로 둔 상대 지수입니다. ' : ''}제목이나 요약에 업체명과 ${g ? `‘${esc(g.word)}’가` : `‘${esc(base)}’ 중 하나가`} 함께 나온 글만 셉니다. 체험단·홍보 글도 포함됩니다. ‘–’는 검색 한도(검색어당 최신 1,000건) 밖이라 확인하지 못한 주입니다. 갱신 ${when(bl.updatedAt)}</p>`;
}

/* ---------- 메타 광고 ---------- */
function meta() {
  const g = group(), M = D.meta;
  const h = '<h2>메타 광고 <small>페이스북·인스타그램 광고 라이브러리</small></h2>';
  if (!Object.keys(M?.status || {}).length) return `${h}<div class="empty">아직 조회 전입니다.</div>`;
  const ids = new Set(brands().map((b) => b.id));
  const mine = M.ads.filter((a) => ids.has(a.brand));
  const rows = brands().map((b) => {
    const s = M.status[b.id], act = mine.filter((a) => a.brand === b.id && a.active);
    const n = (f) => act.filter(f).reduce((x, a) => x + a.count, 0);
    const off = !s ? NONE : s.pageTotal != null ? `약 ${s.pageTotal}건` : '<span class="no">페이지 미확인</span>';
    return `<tr class="${b.own ? 'ownrow' : ''}"><td>${label(b)}</td><td class="num">${off}</td><td class="num">${s ? n((a) => a.official) : '–'}</td><td class="num">${s ? n((a) => !a.official) : '–'}</td>${g ? `<td class="num">${s ? n((a) => a.groups.includes(g.id)) : '–'}</td>` : ''}<td class="num">${s ? act.filter((a) => a.isNew).length : '–'}</td><td class="num">${s ? s.date : '미조회'}</td></tr>`;
  }).join('');
  const table = `<div class="scroll card"><table class="weekly" style="min-width:760px"><thead><tr><th>업체</th><th class="num">공식 페이지 게재 중</th><th class="num">확인한 공식 광고</th><th class="num">확인한 판매처 광고</th>${g ? `<th class="num">${esc(g.name)} 문구</th>` : ''}<th class="num">새 문구</th><th class="num">조회일</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  let list = mine.filter((a) => S.past || a.active);
  if (g && S.onlyGroup) list = list.filter((a) => a.groups.includes(g.id));
  const hit = (a) => (g && a.groups.includes(g.id) ? 1 : 0);
  list.sort((a, b) => hit(b) - hit(a) || b.isNew - a.isNew || String(b.start).localeCompare(String(a.start)));
  const cards = list.map((a) => {
    const b = D.b[a.brand];
    const tags = a.groups.map((id) => D.cfg.groups.find((x) => x.id === id).name);
    return `<div class="card cr" style="border-top:4px solid ${b.color}">
      <div>${a.active ? (a.isNew ? '<span class="tag new">신규</span>' : '<span class="tag pos">게재 중</span>') : '<span class="tag">최근 조회에 없음</span>'}<span class="tag">${a.official ? '공식 페이지' : '판매처'}</span>${tags.map((t) => `<span class="tag warn">${esc(t)}</span>`).join('')}</div>
      <div class="note"><b>${esc(b.name)}</b> · ${esc(a.pageName)}</div>
      <div class="copy">${a.copy ? esc(a.copy) : '(링크 제목 없음)'}</div>
      <div class="meta">같은 문구 광고 ${a.count}건 · 게재 시작 ${a.start || '미확인'}<br>처음 확인 ${a.firstSeen} · 최근 확인 ${a.lastSeen}</div>
      <div><a href="https://www.facebook.com/ads/library/?id=${encodeURIComponent(a.adId)}" target="_blank" rel="noopener">광고 라이브러리에서 소재 보기</a></div></div>`;
  }).join('');
  return `${h}${table}
  <p class="note">업체마다 최근 광고 25건까지만 조회합니다. 메타는 문구 제목과 게재 시작일만 제공하므로 이미지·영상은 링크에서 확인하세요. 제품 표시는 광고 제목의 단어로 정하므로 제목에 제품명이 없으면 붙지 않습니다.</p>
  <div style="display:flex;flex-wrap:wrap;gap:8px 18px;margin:14px 0 10px">
    ${g ? `<label class="note crAll"><input type="checkbox" data-chk="onlyGroup" ${S.onlyGroup ? 'checked' : ''}> ${esc(g.name)} 문구가 있는 광고만</label>` : ''}
    <label class="note crAll"><input type="checkbox" data-chk="past" ${S.past ? 'checked' : ''}> 지난 광고도 보기</label></div>
  <div class="grid">${cards || '<div class="empty">조건에 맞는 광고가 없습니다.</div>'}</div>`;
}

/* ---------- 수집 상태 ---------- */
function status() {
  const r = D.site?.run;
  if (!r) return '';
  const bad = r.results.filter((x) => x.status !== 'ok');
  const cap = r.results.filter((x) => /한도/.test(x.message));
  const li = (a) => a.map((x) => `<tr><td>${x.collector === 'blog' ? '블로그' : '쇼핑'}</td><td>${esc(x.target)}</td><td class="note">${esc(x.message)}</td></tr>`).join('');
  return `<details class="fold" ${r.summary.error ? 'open' : ''}><summary>네이버 수집 상태 <small>${when(r.runAt)} · 정상 ${r.summary.ok} · 미설정 ${r.summary.skipped} · 오류 ${r.summary.error}</small></summary>
  ${bad.length || cap.length ? `<div class="scroll"><table><thead><tr><th>구분</th><th>대상</th><th>내용</th></tr></thead><tbody>${li([...bad, ...cap])}</tbody></table></div>` : '<p class="note">모두 정상입니다.</p>'}</details>`;
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.view));
  document.querySelectorAll('#weeks button').forEach((b) => b.classList.toggle('on', +b.dataset.n === S.n));
  $('#chips').innerHTML = allBrands().map((b) => `<button class="chip ${S.off.has(b.id) ? '' : 'on'}" data-b="${b.id}" aria-pressed="${!S.off.has(b.id)}">${esc(b.name)}</button>`).join('');
  $('#main').innerHTML = brands().length ? shopping() + blog() + meta() + status() : '<div class="empty" style="margin-top:20px">위에서 업체를 하나 이상 선택하세요.</div>';
  document.querySelectorAll('.weekly').forEach((t) => { t.parentElement.scrollLeft = t.parentElement.scrollWidth; }); // 좁은 화면에서는 최근 주부터
}

async function load() {
  const get = async (n) => { const r = await fetch(`data/${n}.json`, { cache: 'no-store' }); if (!r.ok) throw new Error(`${n}.json ${r.status}`); return r.json(); };
  [D.cfg, D.site, D.shop, D.blog, D.meta] = await Promise.all(['config', 'site', 'shopping', 'blog', 'meta'].map(get));
  let i = 0;
  D.cfg.brands.forEach((b) => { b.color = b.own ? '#0f172a' : COLORS[i++ % COLORS.length]; });
  D.b = Object.fromEntries(D.cfg.brands.map((b) => [b.id, b]));
  const m = Object.values(D.meta.status).map((s) => s.date).sort().at(-1);
  $('#updated').textContent = `네이버 ${D.site.run && D.site.run.summary.ok ? when(D.site.run.runAt) : '수집 전'} · 메타 ${m || '조회 전'}`;
  $('#tabs').innerHTML = [{ id: 'all', name: '전체 경쟁사' }, ...D.cfg.groups].map((g) => `<button data-v="${g.id}">${esc(g.name)}</button>`).join('');
  const fromHash = () => { const h = location.hash.slice(1); S.view = D.cfg.groups.some((g) => g.id === h) ? h : 'all'; S.off.clear(); };
  fromHash();
  window.onhashchange = () => { fromHash(); render(); };
  $('#tabs').onclick = (e) => { const v = e.target.dataset.v; if (v) { S.view = v; S.off.clear(); history.replaceState(null, '', `#${v}`); render(); } };
  $('#weeks').onclick = (e) => { if (e.target.dataset.n) { S.n = +e.target.dataset.n; render(); } };
  $('#chips').onclick = (e) => { const b = e.target.dataset.b; if (b) { S.off.has(b) ? S.off.delete(b) : S.off.add(b); render(); } };
  $('#main').onclick = (e) => { if (e.target.dataset.blog) { S.blogMode = e.target.dataset.blog; render(); } };
  $('#main').onchange = (e) => { const c = e.target.dataset.chk; if (c) { S[c] = e.target.checked; render(); } };
  render();
}
load().catch((e) => { $('#main').innerHTML = `<div class="empty" style="margin-top:20px">데이터를 불러오지 못했습니다: ${esc(e.message)}</div>`; });
