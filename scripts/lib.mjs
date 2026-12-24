import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');

/** 한국 시간 기준 YYYY-MM-DD */
export const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
export const kstIso = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().replace('Z', '+09:00');
export function addDays(s, n) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** 그 날짜가 속한 주의 월요일 */
export const monday = (s) => addDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7));

/** 파일이 없으면 fallback. 있는데 깨져 있으면 오류(빈 값으로 덮어써 누적 데이터를 잃지 않게) */
export function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
export function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 1) + '\n');
}
export const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
export const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

export function stripTags(s = '') {
  return String(s).replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

/** 글에 업체명이 있는지. wordStart 업체는 앞에 다른 한글이 붙은 경우를 제외(정보만, 아기샤크 등) */
export function matchesBrand(brand, text) {
  if (brand.wordStart) {
    const t = String(text).toLowerCase();
    return brand.mustInclude.some((k) => new RegExp(`(?<![가-힣a-z])${k.toLowerCase()}`).test(t));
  }
  const t = norm(text);
  return brand.mustInclude.some((k) => t.includes(norm(k)));
}

export async function fetchJson(url, opts = {}, retries = 4) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
      const text = await r.text();
      if (!r.ok) { const e = new Error(`HTTP ${r.status}: ${text.slice(0, 300)}`); e.status = r.status; throw e; }
      return JSON.parse(text);
    } catch (e) {
      last = e;
      // 네이버 쇼핑인사이트는 일시적인 서버 오류를 HTTP 400 + errorCode 500 으로 돌려주므로 재시도 대상에 포함
      const transient = e.status === 429 || /"errorCode":\s*"?500/.test(e.message);
      if (e.status && e.status < 500 && !transient) break;
      if (i < retries) await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
    }
  }
  throw last;
}
