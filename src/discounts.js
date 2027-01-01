import { unlinkRegionalOpening } from './announcement-links.js';
// 할인 자동 수집분과 수동 확인분을 합치고, 판매·적용 공연이 끝난 항목은 화면에서 숨긴다.
const NOTICE_VENDORS = new Set(['예스24', '티켓링크', 'NOL 티켓', '멜론티켓']);

export function isXDiscount(entry) {
  const source = String(entry?.source ?? '');
  const id = String(entry?.id ?? '');
  return /^x(?::|$)/i.test(source) || /(?:^|\/\/|\.)x\.com\//i.test(source) || /^x-/.test(id);
}

export function isNoticeDiscount(entry) {
  if (isXDiscount(entry)) return false;
  return NOTICE_VENDORS.has(entry?.vendor) || NOTICE_VENDORS.has(entry?.source);
}

export function formatRate(rate) {
  if (rate == null || rate === '') return '';
  const text = String(rate);
  return /%/.test(text) ? text : `${text}%`;
}

export function mergeDiscounts(auto, manual) {
  const key = d => d.id || `${d.mt20id ?? ''}|${d.discountName ?? ''}|${d.vendor ?? ''}|${d.saleFrom ?? ''}|${d.url ?? ''}|${d.performanceFrom ?? ''}|${d.performanceTo ?? ''}`;
  const manualIds = new Set((manual ?? []).map(d => d.id).filter(Boolean));
  const result = new Map((auto ?? []).filter(d => !manualIds.has(d.id)).map(d => [key(d), d]));
  for (const d of manual ?? []) result.set(key(d), d);
  return [...result.values()].sort((a, b) =>
    String(a.saleTo ?? '9999-99-99').localeCompare(String(b.saleTo ?? '9999-99-99'))
    || String(a.saleFrom ?? '').localeCompare(String(b.saleFrom ?? ''))
    || String(a.title ?? '').localeCompare(String(b.title ?? ''), 'ko')
    || String(a.discountName ?? '').localeCompare(String(b.discountName ?? ''), 'ko'));
}

const isoDay = value => {
  if (value == null || value === '') return null;
  const day = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
};

function findShow(shows, mt20id) {
  if (!shows || !mt20id) return null;
  if (Array.isArray(shows)) return shows.find(s => s.id === mt20id) ?? null;
  if (typeof shows.get === 'function') return shows.get(mt20id) ?? null;
  return shows[mt20id] ?? null;
}

// 판매 종료일(saleTo)이 있으면 그날을 쓰고, 없으면 적용 공연 종료일(performanceTo),
// 그것도 없으면 연결된 작품의 종료일(shows.json의 to)로 판단한다. 모르는 값은 지어내지 않는다.
export function discountVisibleUntil(entry, show) {
  return isoDay(entry?.saleTo) || isoDay(entry?.performanceTo) || isoDay(show?.to) || null;
}

export function isActiveDiscount(entry, today, show, now) {
  const end = entry?.saleTo;
  if (Number.isFinite(now) && /T\d{2}:\d{2}/.test(end ?? '') && Number.isFinite(Date.parse(end)) && Date.parse(end) < now) return false;
  const until = discountVisibleUntil(entry, show);
  if (!until) return true;
  return until >= today;
}

export function normalizeDiscountRegion(entry) {
  const corrected = unlinkRegionalOpening(entry);
  return corrected === entry ? entry : { ...corrected, status: 'review_needed', ...(entry.mt20id === 'PF302677' ? { title: '미세스 다웃파이어 [평택]' } : {}) };
}

export function activeDiscounts(list, today, shows, now) {
  list = (list ?? []).map(normalizeDiscountRegion);
  const seen = new Set();
  const out = [];
  // 명시적으로 검증된 동일 혜택의 원본 ID만 공개 화면에서 합친다.
  const aliases = new Set((list ?? []).filter(d => d.status === 'verified' && d.mt20id && Array.isArray(d.supersedes)).flatMap(d => d.supersedes.filter(id => id !== d.id).map(id => d.mt20id + '|' + id)));
  for (const d of list ?? []) {
    if (aliases.has(d.mt20id + '|' + d.id)) continue;
    if (!isActiveDiscount(d, today, findShow(shows, d.mt20id), now)) continue;
    if (d.status === 'review_needed' || !d.mt20id) continue;
    const key = `${d.mt20id}|${d.discountName ?? ''}|${d.vendor ?? ''}|${d.rate ?? ''}|${d.saleFrom ?? ''}|${d.saleTo ?? ''}|${d.salePrice ?? ''}|${d.performanceFrom ?? ''}|${d.performanceTo ?? ''}|${d.seats ?? ''}|${d.conditions ?? ''}|${d.sessionLimit ?? ''}|${d.discountType ?? ''}|${(d.excludedDates ?? []).join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
