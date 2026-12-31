// 예매처 공지 본문에서 할인 항목만 읽는다. 본문에 없는 값은 비워 둔다.
import { cleanMarkupText } from '../../src/source-content.js';
import { matchShow, validDate } from './announcements.mjs';
import { isFamilyOpening } from '../../src/announcement-links.js';
import { isEligibleShow } from '../../src/show-filter.js';

export const DISCOUNT_KEYWORDS = /할인|타임세일|특가|조기\s*예매|얼리버드|프리뷰|굿바이|카드\s*할인|비지정석/;
const STOP_SECTION = /공연\s*(?:내용|소개)|시놉시스|SYNOPSIS|\[?\s*CAST\s*\]?|캐스팅|기획사\s*정보|\[티켓\s*예매/;
const OTHER_REGIONS = /(부산|대구|대전|울산|세종|광주|청주|충주|전주|군산|익산|포항|경주|구미|안동|창원|김해|진주|거제|통영|천안|아산|당진|춘천|원주|강릉|속초|여수|순천|목포|광양|제주|서귀포|전남|전북|경남|경북|충남|충북|강원)/;
const letters = s => String(s ?? '').replace(/[^\p{L}\p{N}]/gu, '');

export function isDiscountNotice(title, body = '') {
  return DISCOUNT_KEYWORDS.test(`${title ?? ''} ${body ?? ''}`);
}

export function noticePlain(html) {
  return cleanMarkupText(String(html ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
}

function pad(n) { return String(n).padStart(2, '0'); }
function iso(year, month, day) {
  const y = Number(year) < 100 ? 2000 + Number(year) : Number(year);
  const value = `${y}-${pad(month)}-${pad(day)}`;
  return validDate(value) ? value : null;
}

const dateToken = () => /(?:(20\d{2}|\d{2})\s*[.\-\/년]\s*)?(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?/g;

export function explicitDates(text) {
  const found = [];
  for (const m of String(text ?? '').matchAll(/(20\d{2})\s*(?:년|[.\-\/])\s*(\d{1,2})\s*(?:월|[.\-\/])\s*(\d{1,2})/g)) {
    const value = iso(m[1], m[2], m[3]);
    if (value) found.push(value);
  }
  return found;
}

function yearHint(text) {
  const open = String(text ?? '').match(/(?:티켓\s*오픈일|오픈일|오픈\s*일시)\s*[:：]?\s*(20\d{2})\s*(?:년|[.\-\/])\s*(\d{1,2})\s*(?:월|[.\-\/])\s*(\d{1,2})/);
  if (open) {
    const value = iso(open[1], open[2], open[3]);
    if (value) return { year: value.slice(0, 4), month: value.slice(5, 7), dates: [value] };
  }
  const dates = explicitDates(text);
  if (!dates.length) return null;
  return { year: dates[0].slice(0, 4), month: dates[0].slice(5, 7), dates };
}

function resolveDate(year, month, day, hint, prev) {
  if (year) return iso(year, month, day);
  if (!hint?.year) return null;
  if (prev) {
    let y = Number(prev.slice(0, 4));
    if (Number(month) < Number(prev.slice(5, 7))) y += 1;
    return iso(y, month, day);
  }
  let y = Number(hint.year);
  const hintMonth = Number(hint.month);
  const m = Number(month);
  if (hintMonth >= 11 && m <= 3) y += 1;
  else if (hintMonth <= 2 && m >= 11) y -= 1;
  return iso(y, month, day);
}

function nearby(text, index, size = 18) {
  return text.slice(Math.max(0, index - size), Math.min(text.length, index + size));
}

function classifyRange(text, start, end) {
  const after = text.slice(end, end + 24);
  const before = text.slice(Math.max(0, start - 18), start);
  // 바로 앞의 명시 라벨은 뒤쪽 다른 날짜의 라벨보다 우선한다.
  if (/(?:할인|예매|판매)\s*기간\s*[:：(]?\s*$/.test(before)) return 'sale';
  if (/(?:회차|공연\s*기간)\s*[:：(]?\s*$/.test(before) || /^\s*(?:\([^)]*\))?\s*(?:회차|공연)/.test(after) || /공연\s*한정/.test(after)) return 'performance';
  if (/예매\s*(?:기간|가능)|판매\s*기간/.test(before) || /예매|판매|기간\s*내/.test(after)) return 'sale';
  if (/회차|공연/.test(after) || /회차|공연/.test(before)) return 'performance';
  if (/예매|판매/.test(before)) return 'sale';
  return null;
}

function extractRanges(text, hint) {
  const tokens = [];
  for (const m of text.matchAll(dateToken())) {
    if (m[0].includes('%')) continue;
    const before = text.slice(Math.max(0, m.index - 2), m.index);
    if (/[석매명인원]/.test(before) && !m[1]) continue;
    tokens.push({ raw: m[0], year: m[1], month: m[2], day: m[3], index: m.index, end: m.index + m[0].length });
  }
  const ranges = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    const between = b ? text.slice(a.end, b.index) : '';
    const paired = b && /^\s*(?:\([^)]*\))?\s*[~\-–～]\s*(?:\([^)]*\))?\s*$/.test(between);
    const from = resolveDate(a.year, a.month, a.day, hint, null);
    if (paired) {
      const to = resolveDate(b.year, b.month, b.day, hint, from);
      if (from && to && from <= to) ranges.push({ from, to, kind: classifyRange(text, a.index, b.end), index: a.index });
      i++;
      continue;
    }
    const after = text.slice(a.end, a.end + 12);
    if (from && /까지/.test(after)) {
      const kind = /예매|판매/.test(after) ? 'sale' : /공연|회차/.test(after) ? 'performance' : classifyRange(text, a.index, a.end);
      ranges.push({ from: null, to: from, kind, index: a.index, until: true });
    }
  }
  return ranges;
}

function discountSection(text) {
  const start = text.search(/할인\s*정보|할인\s*안내|<할인/);
  const from = start >= 0 ? start : (DISCOUNT_KEYWORDS.test(text) ? 0 : -1);
  if (from < 0) return '';
  const rest = text.slice(from);
  const stop = rest.slice(4).search(STOP_SECTION);
  return (stop >= 0 ? rest.slice(0, stop + 4) : rest).trim();
}

function splitItems(section) {
  const cleaned = section.replace(/할인\s*정보|할인\s*안내/g, ' ').trim();
  const parts = cleaned.split(/(?:^|\s)(?:[-–•](?!\s*\d)|\d+[.)](?!\s*\d)|[①-⑳])\s*/).map(s => s.trim()).filter(Boolean);
  const items = [];
  for (const part of parts) {
    const continuation = items.length && !/\d{1,2}\s*%/.test(part) && !/할인|특가|타임세일|얼리버드/.test(part);
    if (continuation) items[items.length - 1] += ` ${part}`;
    else items.push(part);
  }
  return items.length ? items : (cleaned ? [cleaned] : []);
}

function discountName(line) {
  let name = line.replace(/\([^)]*%[^)]*\)/g, ' ')
    .replace(/\d{1,2}\s*%/g, ' ')
    .replace(/[:：].*$/, '')
    .replace(/\/.*$/, '')
    .replace(/\(.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  name = name.replace(/^[-–•*]+\s*/, '').replace(/^\d+[.)]\s*/, '').replace(/[\/|)]+$/, '').replace(/\s*전\s*등급|\s*전석/g, '').trim();
  if (name.length > 40) name = name.slice(0, 40).trim();
  return name;
}

function extractRate(line) {
  const rates = [...line.matchAll(/(\d{1,2})\s*%/g)].map(m => `${m[1]}%`);
  const unique = [...new Set(rates)];
  return unique.length ? unique.join('·') : null;
}

function extractSalePrice(line) {
  const m = line.match(/(?:할인가|판매가|특가|회원\s*할인)\s*[:：]?\s*([\d,]+)\s*원/)
    || line.match(/할인\s*[:：]\s*([\d,]+)\s*원/);
  return m ? `${m[1].replace(/[^\d]/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원` : null;
}

function extractSeats(line) {
  // S/A석, R,S석처럼 마지막 등급에만 석을 붙인 공식 표기도 보존한다.
  const expanded = line.replace(/\b((?:VIP|OP|R|S|A)(?:\s*[/,·]\s*(?:VIP|OP|R|S|A))+)(?=석)/g, m => m.split(/\s*[/,·]\s*/).map(x => x+'석').join('·').slice(0,-1));
  const found = [...expanded.matchAll(/전\s*등급|전석|비지정석|VIP석?|OP석|R석|S석|A석/g)].map(m => m[0].replace(/\s+/g, ''));
  return found.length ? [...new Set(found)].join('·') : null;
}

export function extractDiscounts(raw, contextText = '') {
  const text = noticePlain(raw);
  const section = discountSection(text);
  if (!section) return [];
  const hint = yearHint(`${contextText} ${text}`);
  const out = [];
  for (const line of splitItems(section)) {
    if (!DISCOUNT_KEYWORDS.test(line) && !/\d{1,2}\s*%/.test(line) && !/원/.test(line)) continue;
    if (/자세한\s*할인|상세\s*페이지|중복\s*적용|차액\s*지불|증빙/.test(line) && !/\d{1,2}\s*%/.test(line)) continue;
    const name = discountName(line);
    if (!name || name.length < 2) continue;
    const ranges = extractRanges(line, hint);
    const sale = ranges.find(r => r.kind === 'sale');
    const performance = ranges.find(r => r.kind === 'performance');
    const item = { discountName: name };
    const rate = extractRate(line);
    const salePrice = extractSalePrice(line);
    const seats = extractSeats(line);
    if (rate) item.rate = rate;
    if (salePrice) item.salePrice = salePrice;
    if (seats) item.seats = seats;
    if (sale?.from) item.saleFrom = sale.from;
    if (sale?.to) item.saleTo = sale.to;
    if (performance?.from) item.performanceFrom = performance.from;
    if (performance?.to) item.performanceTo = performance.to;
    out.push(item);
  }
  return out;
}

function regionTokens(show) {
  const tag = /\[([^\]]+)\]/.exec(show.title ?? '')?.[1] ?? '';
  return [tag, show.area, show.venue].map(letters).filter(s => s.length >= 2);
}

export function matchDiscountShow(text, shows, preferredId) {
  const hay = letters(text);
  if (preferredId) {
    const preferred = shows.find(s => s.id === preferredId);
    if (preferred && hay.includes(letters((preferred.matchTitle ?? preferred.title).replace(/\s*[\[(].*$/, '')))) return { show: preferred, status: 'verified' };
  }
  const matched = matchShow(text, shows, preferredId);
  if (matched) {
    const others = shows.filter(s => s.id !== matched.id && hay.includes(letters((s.matchTitle ?? s.title).replace(/\s*[\[(].*$/, ''))));
    if (others.length && !regionTokens(matched).some(token => hay.includes(token))) return { show: null, status: 'review_needed' };
    return { show: matched, status: 'verified' };
  }
  const name = letters(text);
  const candidates = shows.filter(s => {
    const bare = letters((s.matchTitle ?? s.title).replace(/\s*[\[(].*$/, ''));
    return bare.length >= 2 && name.includes(bare);
  });
  if (!candidates.length) return { show: null, status: 'review_needed' };
  if (candidates.length === 1) {
    const only = candidates[0];
    const regionOk = !OTHER_REGIONS.test(text) || regionTokens(only).some(token => hay.includes(token) || letters(text).includes(token));
    return { show: regionOk ? only : null, status: regionOk ? 'verified' : 'review_needed' };
  }
  const regional = candidates.filter(s => regionTokens(s).some(token => hay.includes(token)));
  if (regional.length === 1) return { show: regional[0], status: 'verified' };
  return { show: null, status: 'review_needed' };
}

export function skipNotice({ title, body, show, config = {} }) {
  const t = `${title ?? ''} ${body ?? ''}`;
  if (isFamilyOpening({ title })) return true;
  if ((config.excludeKeywords ?? []).some(k => title?.includes(k))) return true;
  if (/가족|성탄|산타|인형극|어린이/.test(title ?? '')) return true;
  if (OTHER_REGIONS.test(title ?? '')) return true;
  if (show && !isEligibleShow(show)) return true;
  if (!/뮤지컬/.test(t) && !show) return true;
  return false;
}

export function slugName(name) {
  return letters(name).slice(0, 24) || 'discount';
}

export function plausibleDiscount(item) {
  const name = String(item?.discountName ?? '');
  if (name.length < 2 || name.length > 40) return false;
  if (/[<>]|<!--|href=|class=|취소|환불|적립|이용안내|책임은/.test(name)) return false;
  return /할인|특가|세일|얼리버드|프리뷰|굿바이|비지정|패키지|엔젤|조기\s*예매/.test(name);
}

export function discountsForNotice(list, notice) {
  const noticeId = String(notice?.noticeId ?? '');
  const url = notice?.url;
  return (list ?? []).filter(d => {
    const id = String(d?.id ?? '');
    if (noticeId && (id === noticeId || id.startsWith(`${noticeId}-`))) return true;
    return Boolean(url && d?.url === url);
  });
}

// 개별 공지 조회가 실패한 경우, 그 공지에서 예전에 저장한 할인만 되돌린다.
export function preserveFailedNoticeDiscounts(previous, collected, failedNotices) {
  const have = new Set((collected ?? []).map(d => d?.id).filter(Boolean));
  const extra = [];
  for (const notice of failedNotices ?? []) {
    for (const item of discountsForNotice(previous, notice)) {
      if (!item?.id || have.has(item.id)) continue;
      extra.push(item);
      have.add(item.id);
    }
  }
  return extra;
}

export function vendorCollectionStatus({ vendorFailed = false, noticeFailures = 0, blockedNotices = 0 } = {}) {
  if (vendorFailed) return 'failed';
  if (noticeFailures > 0 || blockedNotices > 0) return 'partial';
  return 'success';
}
