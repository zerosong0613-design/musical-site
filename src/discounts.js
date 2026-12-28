// 할인 자동 수집분과 수동 확인분을 합치고, 판매가 끝난 항목은 화면에서 숨긴다.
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
  const key = d => d.id || `${d.mt20id ?? ''}|${d.discountName ?? ''}|${d.vendor ?? ''}|${d.saleFrom ?? ''}|${d.url ?? ''}`;
  const manualIds = new Set((manual ?? []).map(d => d.id).filter(Boolean));
  const result = new Map((auto ?? []).filter(d => !manualIds.has(d.id)).map(d => [key(d), d]));
  for (const d of manual ?? []) result.set(key(d), d);
  return [...result.values()].sort((a, b) =>
    String(a.saleTo ?? '9999-99-99').localeCompare(String(b.saleTo ?? '9999-99-99'))
    || String(a.saleFrom ?? '').localeCompare(String(b.saleFrom ?? ''))
    || String(a.title ?? '').localeCompare(String(b.title ?? ''), 'ko')
    || String(a.discountName ?? '').localeCompare(String(b.discountName ?? ''), 'ko'));
}

// saleTo가 오늘(한국 시간)보다 이전이면 숨긴다. 종료일을 모르면 남겨 둔다.
export function isActiveDiscount(entry, today) {
  if (!entry?.saleTo) return true;
  return String(entry.saleTo).slice(0, 10) >= today;
}

export function activeDiscounts(list, today) {
  const seen = new Set();
  const out = [];
  for (const d of list ?? []) {
    if (!isActiveDiscount(d, today)) continue;
    if (d.status === 'review_needed' || !d.mt20id) continue;
    const key = `${d.mt20id}|${d.discountName ?? ''}|${d.vendor ?? ''}|${d.rate ?? ''}|${d.saleFrom ?? ''}|${d.saleTo ?? ''}|${d.salePrice ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
