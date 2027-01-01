// 예매처 공식 공지에서 할인 정보를 읽어 data/discounts.json에 저장한다.
// X 등 공지가 아닌 기존 항목은 지우지 않는다. data/discounts.manual.json은 읽지도 쓰지도 않는다.
import { readFile, writeFile } from 'node:fs/promises';
import { resolveShows } from '../src/manual-shows.js';
import { isXDiscount, isNoticeDiscount, normalizeDiscountRegion } from '../src/discounts.js';
import { isBlocked } from './lib/source-images.mjs';
import {
  extractDiscounts, isDiscountNotice, matchDiscountShow, noticePlain, plausibleDiscount, preserveFailedNoticeDiscounts,
  skipNotice, slugName, vendorCollectionStatus,
} from './lib/discounts.mjs';
import { isProductPage } from '../src/source-content.js';

const ROOT = new URL('../', import.meta.url);
const UA = 'Mozilla/5.0 (musical-site ticket-open check)';
const NOL_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36';
const NOTICE_VENDORS = ['예스24', '티켓링크', 'NOL 티켓', '멜론티켓'];

const readJSON = async (path, fallback) => {
  try { return JSON.parse(await readFile(new URL(path, ROOT), 'utf8')); } catch { return fallback; }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const text = s => String(s ?? '').replace(/<\/?(?:b|i|em|strong|span|font|u|br|p)\b[^>]*>/gi, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

async function get(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { 'user-agent': UA, ...init.headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

function blockedStatus(status) {
  return status === 403 || status === 423;
}

const SOURCES = {
  async 티켓링크() {
    const notices = [];
    for (const page of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const body = await (await get(`https://mapi.ticketlink.co.kr/mapi/notice/list?page=${page}&itemPerPage=20`, { headers: { referer: 'https://www.ticketlink.co.kr/' } })).json();
      for (const n of body.data?.notices ?? []) {
        const title = text(n.title);
        if (!/뮤지컬/.test(title)) continue;
        notices.push({
          noticeId: `ticketlink-${n.noticeId}`,
          title,
          url: `https://www.ticketlink.co.kr/help/notice/${n.noticeId}`,
          placeName: n.placeName ?? '',
          loadBody: async () => {
            const detail = await (await get(`https://mapi.ticketlink.co.kr/mapi/notice/${n.noticeId}`, { headers: { referer: 'https://www.ticketlink.co.kr/' } })).json();
            return noticePlain(detail.data?.notice?.content ?? n.content ?? '');
          },
        });
      }
      await sleep(400);
    }
    return notices;
  },
  async 예스24() {
    const notices = [];
    for (const page of [1, 2, 3]) {
      const html = await (await get('https://ticket.yes24.com/New/Notice/Ajax/axList.aspx', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', referer: 'https://ticket.yes24.com/New/Notice/NoticeMain.aspx' },
        body: new URLSearchParams({ page: String(page), size: '40', genre: '', province: '', order: '', searchType: 'All', searchText: '뮤지컬' }),
      })).text();
      if (isBlocked(html)) throw new Error('접근 제한');
      for (const tr of html.split(/<tr[\s>]/).slice(1)) {
        const id = tr.match(/#id=(\d+)/)?.[1];
        const title = text(tr.match(/<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '').replace(/^단독판매\s*/, '[단독판매] ');
        if (!id || !title || !/뮤지컬/.test(title)) continue;
        notices.push({
          noticeId: `yes24-${id}`,
          title,
          url: `https://ticket.yes24.com/New/Notice/NoticeMain.aspx#id=${id}`,
          loadBody: async () => {
            const detail = await (await get(`https://m.ticket.yes24.com/Notice/Detail.aspx?bid=${id}`)).text();
            if (isBlocked(detail)) throw new Error('접근 제한');
            const discount = detail.match(/<dl[^>]*id=["']dlDiscount["'][^>]*>[\s\S]*?<dd>([\s\S]*?)<\/dd>/i)?.[1] ?? '';
            const contents = detail.match(/<dl[^>]*id=["']dlContents["'][^>]*>[\s\S]*?<dd>([\s\S]*?)<\/dd>/i)?.[1] ?? '';
            const heading = text(detail.match(/class=["']brd_tit["'][^>]*>([\s\S]*?)<\//i)?.[1] ?? title);
            const place = noticePlain(detail).match(/공연\s*장소\s*[:：]\s*[^.]{2,40}/)?.[0] ?? '';
            return noticePlain(`${heading} ${place} 할인정보 ${discount} ${contents}`);
          },
        });
      }
      await sleep(400);
    }
    if (!notices.length) throw new Error('목록을 읽지 못했습니다(접근 제한 가능)');
    return notices;
  },
  async 멜론티켓() {
    const html = await (await get('https://ticket.melon.com/csoon/ajax/listTicketOpen.htm', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', referer: 'https://ticket.melon.com/csoon/index.htm' },
      body: new URLSearchParams({ orderType: '0', pageIndex: '1', schGcode: 'GENRE_ART_ALL', schText: '' }),
    })).text();
    const notices = [];
    for (const li of html.split(/<li[\s>]/).slice(1)) {
      const id = li.match(/csoonId=(\d+)/)?.[1];
      const title = text(li.match(/class="tit">([\s\S]*?)<\/a>/)?.[1] ?? '');
      if (!id || !title || !/뮤지컬/.test(title)) continue;
      notices.push({
        noticeId: `melon-${id}`,
        title,
        url: `https://ticket.melon.com/csoon/detail.htm?csoonId=${id}`,
        loadBody: async () => {
          const detail = await (await get(`https://ticket.melon.com/csoon/detail.htm?csoonId=${id}`)).text();
          if (isBlocked(detail)) throw new Error('접근 제한');
          return noticePlain(detail);
        },
      });
    }
    return notices;
  },
  async 'NOL 티켓'() {
    const html = await (await get('https://nol.yanolja.com/ticket/display/upcoming', { headers: { 'user-agent': NOL_UA } })).text();
    if (isBlocked(html) || html.trim().length < 20) throw new Error('접근 제한');
    const notices = [];
    for (const [, href, card] of html.matchAll(/<a href="(\/ticket\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const title = text(card.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '');
      const id = href.match(/(\d{6,})/)?.[1];
      if (!id || !title || !/뮤지컬/.test(title)) continue;
      const url = `https://nol.yanolja.com${href}`;
      if (isProductPage(url)) continue; // 상품 상세의 가격·취소 안내는 공지가 아니다
      notices.push({
        noticeId: `nol-${id}`,
        title,
        url,
        loadBody: async () => {
          const detail = await (await get(url, { headers: { 'user-agent': NOL_UA } })).text();
          if (isBlocked(detail)) throw new Error('접근 제한');
          return noticePlain(detail);
        },
      });
    }
    return notices;
  },
};

function recordId(noticeId, name, used) {
  let id = `${noticeId}-${slugName(name)}`;
  let n = 2;
  while (used.has(id)) id = `${noticeId}-${slugName(name)}-${n++}`;
  used.add(id);
  return id;
}

const config = await readJSON('config.json', {});
const shows = resolveShows((await readJSON('data/shows.json', {})).shows ?? [], await readJSON('data/shows.manual.json', []), await readJSON('data/show-aliases.json', {})).shows;
const previous = await readJSON('data/discounts.json', []);
if (!Array.isArray(previous)) throw new Error('할인 원본 형식 오류: 기존 파일 유지');

const preserved = previous.filter(d => isXDiscount(d) || !isNoticeDiscount(d));
const collected = [];
const failedVendors = new Set();
const blocked = [];
let failed = 0;
let partial = 0;

for (const [vendor, load] of Object.entries(SOURCES)) {
  try {
    const notices = await load();
    let kept = 0;
    const failedNotices = [];
    let noticeFailures = 0;
    let blockedNotices = 0;
    for (const notice of notices) {
      let body = '';
      try {
        body = await notice.loadBody();
        await sleep(350);
      } catch (e) {
        const status = Number(String(e.message).match(/HTTP (\d+)/)?.[1]);
        const blocked = blockedStatus(status) || /접근 제한/.test(e.message);
        if (blocked) blockedNotices++;
        else noticeFailures++;
        failedNotices.push(notice);
        console.error(`  skip ${notice.url}: ${e.message}`);
        continue;
      }
      if (!isDiscountNotice(notice.title, body)) continue;
      const extracted = extractDiscounts(body, `${notice.title} ${notice.placeName ?? ''}`).filter(plausibleDiscount);
      if (!extracted.length) continue;
      const titled = matchDiscountShow(`${notice.title} ${notice.placeName ?? ''}`, shows);
      const matched = titled.show ? titled : matchDiscountShow(`${notice.title} ${notice.placeName ?? ''} ${body}`, shows);
      const { show, status } = matched;
      if (skipNotice({ title: notice.title, body, show, config })) continue;
      if (show?.to && show.to < today()) continue;
      const used = new Set();
      for (const item of extracted) {
        if (!notice.url) continue;
        collected.push({
          id: recordId(notice.noticeId, item.discountName, used),
          mt20id: show?.id ?? null,
          title: show?.title ?? notice.title,
          discountName: item.discountName,
          ...(item.rate ? { rate: item.rate } : {}),
          ...(item.salePrice ? { salePrice: item.salePrice } : {}),
          ...(item.seats ? { seats: item.seats } : {}),
          vendor,
          ...(item.saleFrom ? { saleFrom: item.saleFrom } : {}),
          ...(item.saleTo ? { saleTo: item.saleTo } : {}),
          ...(item.performanceFrom ? { performanceFrom: item.performanceFrom } : {}),
          ...(item.performanceTo ? { performanceTo: item.performanceTo } : {}),
          url: notice.url,
          source: vendor,
          status: show && status === 'verified' ? 'verified' : 'review_needed',
          checkedAt: today(),
        });
        kept++;
      }
    }
    const restored = preserveFailedNoticeDiscounts(
      previous.filter(p => isNoticeDiscount(p)),
      collected,
      failedNotices,
    );
    collected.push(...restored);
    const status = vendorCollectionStatus({ noticeFailures, blockedNotices });
    if (status === 'partial') {
      partial++;
      console.error(`△ ${vendor}: 할인 ${kept}건, 공지 조회 실패 ${noticeFailures + blockedNotices}건 (기존 항목 ${restored.length}건 유지)`);
    } else {
      console.log(`✓ ${vendor}: 할인 ${kept}건`);
    }
  } catch (e) {
    failed++;
    failedVendors.add(vendor);
    const status = Number(String(e.message).match(/HTTP (\d+)/)?.[1]);
    if (blockedStatus(status) || /접근 제한/.test(e.message)) blocked.push(`${vendor} ${e.message}`);
    for (const p of previous.filter(p => p.vendor === vendor && isNoticeDiscount(p))) collected.push(p);
    console.error(`✗ ${vendor}: ${e.message} (기존 항목 유지)`);
  }
}

for (const vendor of NOTICE_VENDORS) {
  if (!failedVendors.has(vendor) && !Object.hasOwn(SOURCES, vendor)) {
    for (const p of previous.filter(p => p.vendor === vendor && isNoticeDiscount(p))) collected.push(p);
  }
}

const byId = new Map();
for (const item of [...preserved, ...collected]) {
  if (!item?.id || !item.url) continue;
  if (isNoticeDiscount(item) && !plausibleDiscount(item)) continue;
  byId.set(item.id, normalizeDiscountRegion(item));
}
const discounts = [...byId.values()].sort((a, b) =>
  String(a.saleTo ?? '9999-99-99').localeCompare(String(b.saleTo ?? '9999-99-99'))
  || String(a.title ?? '').localeCompare(String(b.title ?? ''), 'ko')
  || String(a.discountName ?? '').localeCompare(String(b.discountName ?? ''), 'ko'));

await writeFile(new URL('data/discounts.json', ROOT), JSON.stringify(discounts, null, 1) + '\n');
console.log(`할인 ${discounts.length}건 저장 (X·기타 ${preserved.length}건 유지)`);
if (blocked.length) console.log(`차단된 출처: ${blocked.join(', ')}`);
if (partial) console.error(`부분 실패: 공지 조회가 실패한 예매처 ${partial}곳 (이전 할인 유지)`);
if (failed === Object.keys(SOURCES).length) process.exit(1);
