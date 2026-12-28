// 배포용 정적 사이트를 dist/에 만든다: node scripts/build-site.mjs
// 검색엔진·AI는 JS를 실행하지 않거나 늦게 실행한다. 그래서 작품마다 실제 HTML 페이지(/show/PF…)를 미리 찍어 두고,
// 화면 동작은 그 위에서 기존 src/app.js가 그대로 맡는다.
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isEligibleShow } from '../src/show-filter.js';
import { resolveShows, canonicalId, letters } from '../src/manual-shows.js';
import { castingGap, castingGapHtml, naverCastingUrl, isResident } from '../src/casting-gap.js';
import { mergeOpenings, castingLink, groupOpenings } from '../src/announcement-links.js';
import { mergeDiscounts, activeDiscounts, formatRate } from '../src/discounts.js';
import {blankDiscountFilters,groupDiscounts,discountControls,discountCards,discountSummary} from '../src/discount-view.js';
import { venueName } from '../src/venue.js';
import { cleanMarkupText, isProductPage, sourceLinkLabel } from '../src/source-content.js';
import { eventPerformers } from '../src/event-performers.js';
import { eventOrganizer } from '../src/event-organizer.js';
import { offerTiming } from '../src/event-offer.js';
import { officialCastingLinks } from '../src/official-casting-sources.js';
import { noticeSource, noticeExcerpt, noticeFallbackTitle, groupNoticesByDay, splitRecentNoticeGroups, noticeDayLabel } from '../src/notice-view.js';

const ROOT = new URL('../', import.meta.url);
const DIST = new URL('dist/', ROOT);
const SITE = (process.env.SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
  || 'https://musical-moa.vercel.app').replace(/\/+$/, '');
const SITE_NAME = '뮤지컬 모아보기';
const OG_IMAGE = '/og.png'; // 포스터가 없는 페이지(목록·공지·소개)의 공유 이미지
const OPERATOR = { name: 'AI하는 송송 변호사', email: 'aimejin@naver.com' };

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^https?:\/\//.test(u ?? '') ? u : '');
const dot = iso => String(iso ?? '').replaceAll('-', '.');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 시간
const md = iso => { const [, m, d] = iso.split('-').map(Number); return `${m}/${d}`; };
const dayOf = iso => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const period = s => `${dot(s.from)} ~ ${s.openrun ? '오픈런' : dot(s.to)}`;
const showPath = id => `/show/${id}`;

const read = async (path, fallback) => {
  try { return JSON.parse(await readFile(new URL(path, ROOT), 'utf8')); }
  catch (e) { if (fallback !== undefined) return fallback; throw e; }
};

// ── 데이터: src/app.js의 load()와 같은 규칙으로 합친다 ──
const config = await read('config.json', {});
const file = await read('data/shows.json');
const manualShows = await read('data/shows.manual.json', []);
const posters = await read('data/posters.json', {});
const castingIndex = await read('data/casting/index.json', []);
const knownAliases = await read('data/show-aliases.json', {});
const { shows: merged, aliases } = resolveShows(file.shows, manualShows, knownAliases);
// 임시 번호로 남은 기록이 있어도 KOPIS 작품에 붙도록 번호를 맞춘다(매일 수집이 옮기기 전이라도).
const withId = x => ({ ...x, mt20id: canonicalId(x.mt20id, aliases) });
const openingsAll = mergeOpenings((await read('data/openings.json', [])).map(withId), (await read('data/openings.manual.json', [])).map(withId));
const discountsAll = mergeDiscounts(mergeDiscounts((await read('data/discounts.json', [])).map(withId), (await read('data/discounts.notion.json', [])).map(withId)), (await read('data/discounts.manual.json', [])).map(withId));
const noticesRaw = (await read('data/notices.json', [])).map(withId);
const events = (await read('data/casting/events.json', [])).map(withId);

// 화면·설명·구조화 데이터 모두 겹친 괄호를 뺀 공연장 이름을 쓴다.
const shows = merged.map(s => ({ ...s, venue: venueName(s.venue), poster: safeUrl(s.poster) || safeUrl(posters[s.id]?.url) }));
const discountsActive = activeDiscounts(discountsAll, today, shows);
// 캐스팅은 작품 번호로 찾는다. KOPIS 번호 파일이 있으면 그쪽을, 없으면 임시 번호 파일을 쓴다.
const byKopisFirst = [...castingIndex].sort((a, b) => aliases.has(a.mt20id) - aliases.has(b.mt20id));
const castingMap = new Map();
const castingFiles = new Map();
for (const c of byKopisFirst) {
  const id = canonicalId(c.mt20id, aliases);
  if (castingMap.has(id)) continue;
  castingMap.set(id, c);
  castingFiles.set(id, await read(`data/casting/${c.mt20id}.json`, null));
}

function eventNotice(e) {
  if (e.kind === 'changed') return { ...e, kind: 'change', lines: e.changes.map(c => `${md(c.date)}(${dayOf(c.date)}) ${c.time} ${c.role} ${c.from} → ${c.to}`) };
  const range = e.from === e.to ? md(e.from) : `${md(e.from)} ~ ${md(e.to)}`;
  return { ...e, kind: 'schedule', lines: [`${e.kind === 'new' ? '캐스팅 스케줄 공개' : '캐스팅 스케줄 추가 공개'} · ${range} (${e.count}회차)`] };
}
const notices = [...noticesRaw.filter(n => n.kind !== 'opening'), ...events.map(eventNotice)]
  .filter(n => !n.announcementId || !isProductPage(n.url) || !/상품상세|가격 할인정보|취소 및 환불규정/.test(n.excerpt ?? ''))
  .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));

// 공개 회차 요약: 배역마다 배우와 남은 출연 회차 수
function castingSummary(casting) {
  if (!casting?.shows?.length) return null;
  const upcoming = casting.shows.filter(r => r.date >= today);
  const roles = casting.roles.map((role, i) => {
    const counts = new Map();
    for (const r of upcoming) if (r.cast[i]) counts.set(r.cast[i], (counts.get(r.cast[i]) ?? 0) + 1);
    return { role, actors: [...counts].sort((a, b) => b[1] - a[1]) };
  });
  return { upcoming, roles, actors: [...new Set(upcoming.flatMap(r => r.cast).filter(Boolean))] };
}

// ── 공통 조각 ──
// 첫 화면에 보이는 포스터는 늦게 불러오지 않는다: 'high'는 가장 먼저, true는 바로, false는 스크롤할 때.
const imgLoading = eager => (eager === 'high' ? ' fetchpriority="high"' : eager ? '' : ' loading="lazy"');
const posterBox = (s, eager = false) => `<div class="poster" data-initial="${esc(s.title.slice(0, 1))}">${s.poster ? `<img src="${esc(s.poster)}" alt="${esc(s.title)} 포스터"${imgLoading(eager)}>` : ''}</div>`;

function openingItems(list, {timeline=false} = {}) {
  const now = Date.now();
  const rows = groupOpenings(list).map(o => {
    const at = new Date(`${o.at.replace(' ', 'T')}:00+09:00`);
    const k = new Date(at.getTime() + 9 * 3600e3);
    const show = shows.find(s => s.id === o.mt20id);
    const isToday = o.at.slice(0, 10) === today && at >= now;
    const schedule = o.items.map(i => castingLink({ ...i, mt20id: o.mt20id }, castingMap)).find(Boolean);
    const sources = o.items.map(i => ({ vendor: i.vendor, url: safeUrl(i.url) })).filter(i => i.url);
    return {day:o.at.slice(0,10),html:`<li class="opening-card ${at < now ? 'past' : isToday ? 'today' : ''}">
      <div class="when"><b>${k.getUTCMonth() + 1}/${k.getUTCDate()}</b> <span class="day d${k.getUTCDay()}">${DAYS[k.getUTCDay()]}</span> <span class="time">${esc(o.at.slice(11))}</span>${isToday ? ' <span class="today-mark">오늘</span>' : ''}</div>
      <div class="what">
        <strong>${show ? `<a href="${showPath(show.id)}">${esc(o.title)}</a>` : esc(o.title)}</strong>
        <span class="muted">${[o.vendors.join(' · '), o.round].filter(Boolean).map(esc).join(' · ')}</span>
        ${o.performanceFrom && o.performanceTo ? `<span class="excerpt">판매 공연기간: ${esc(dot(o.performanceFrom))} ~ ${esc(dot(o.performanceTo))}</span>` : ''}
        ${o.exclusive ? '<em class="tag">단독</em>' : ''}${o.presale ? '<em class="tag opening-presale">선예매</em>' : '<em class="tag opening-general">티켓 오픈</em>'}
        <span class="links-row">${schedule ? `<a class="link" href="${esc(schedule)}">${o.performanceFrom ? '해당 기간 캐스팅 보기' : '캐스팅 보기'}</a>` : ''}${sources.map(i => `<a class="link" href="${esc(i.url)}" target="_blank" rel="noopener">${sources.length > 1 ? esc(i.vendor) + ' ' : ''}${sourceLinkLabel(i.url)}</a>`).join('')}</span>
      </div>
    </li>`};
  });
  if(!timeline)return `<ol class="openings">${rows.map(r=>r.html).join('')}</ol>`;
  const days=new Map();for(const row of rows){if(!days.has(row.day))days.set(row.day,[]);days.get(row.day).push(row.html);}
  return `<div class="opening-timeline">${[...days].map(([date,items])=>`<div class="opening-day"><h2 class="day-head">${noticeDayLabel(date)} <small>${items.length}건</small></h2><ol class="openings opening-feed">${items.join('')}</ol></div>`).join('')}</div>`;
}

const discountPeriod = (from, to) => from && to ? `${dot(from)} ~ ${dot(to)}` : from ? `${dot(from)} ~` : to ? `~ ${dot(to)}` : '';
function discountItems(list) {
  return `<ol class="discounts">${list.map(d => {
    const show = shows.find(s => s.id === d.mt20id);
    const url = safeUrl(d.url);
    const sale = discountPeriod(d.saleFrom, d.saleTo);
    const perf = discountPeriod(d.performanceFrom, d.performanceTo);
    const rate = formatRate(d.rate);
    return `<li>
      <div class="rate">${rate ? esc(rate) : d.salePrice ? esc(d.salePrice) : ''}</div>
      <div class="what">
        <strong>${show ? `<a href="${showPath(show.id)}">${esc(show.title)}</a>` : esc(d.title)}</strong>
        <span>${esc(d.discountName)}</span>
        <span class="muted">${[d.vendor, d.seats, d.salePrice && rate ? d.salePrice : ''].filter(Boolean).map(esc).join(' · ')}</span>
        ${sale ? `<span class="excerpt">판매 ${esc(sale)}</span>` : ''}
        ${perf ? `<span class="excerpt">적용 공연 ${esc(perf)}</span>` : ''}
        ${d.status === 'review_needed' ? '<em class="tag">확인 필요</em>' : ''}
        ${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener">${sourceLinkLabel(url)}</a>` : ''}
      </div>
    </li>`;
  }).join('')}</ol>`;
}

function noticeItems(list, { level = 2, split = false } = {}) {
  const item = n => {
    const show = shows.find(s => s.id === n.mt20id);
    const name = show ? '' : castingMap.get(n.mt20id)?.title || noticeFallbackTitle(n.title);
    const url = safeUrl(n.url);
    const excerpt = n.lines ? '' : noticeExcerpt(cleanMarkupText(n.excerpt));
    return `<li class="notice-card notice-kind-${n.kind==='change'?'change':n.kind==='roster'?'roster':'schedule'}">
      <div class="what">
        <div class="notice-title"><em class="tag">${n.kind === 'change' ? '변경' : n.kind === 'roster' ? '출연진' : '스케줄'}</em>
        ${show ? `<strong><a href="${showPath(show.id)}">${esc(show.title)}</a></strong>` : name ? `<strong>${esc(name)}</strong>` : ''}
        </div><span class="muted notice-source">${esc(noticeSource(n.source))}</span>
        ${n.lines
          ? `<span class="excerpt notice-body">${n.lines.slice(0, 6).map(esc).join('<br>')}${n.lines.length > 6 ? `<br>외 ${n.lines.length - 6}건` : ''}</span>`
          : excerpt ? `<span class="excerpt notice-body">${esc(excerpt)}…</span>` : ''}
        ${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener">${sourceLinkLabel(url)}</a>` : ''}
      </div>
    </li>`;
  };
  const block = g => `<div class="notice-day"><h${level} class="day-head">${noticeDayLabel(g.day)} <small>${g.items.length}건</small></h${level}><ol class="openings notices">${g.items.map(item).join('')}</ol></div>`;
  const groups = groupNoticesByDay(list);
  if (!split) return `<div class="notice-days">${groups.map(block).join('')}</div>`;
  const { recent, older } = splitRecentNoticeGroups(groups, today);
  const olderCount = older.reduce((a, g) => a + g.items.length, 0);
  return `<div class="notice-days">${recent.map(block).join('')}${older.length ? `<details class="more-notices"><summary>이전 공지 더 보기 <span class="muted">${olderCount}건</span></summary>${older.map(block).join('')}</details>` : ''}</div>`;
}

// ── 페이지 껍데기: index.html에 페이지별 제목·설명·구조화 데이터·본문을 끼운다 ──
const template = await readFile(new URL('index.html', ROOT), 'utf8');
const verification = Object.entries({ 'google-site-verification': config.siteVerification?.google, 'naver-site-verification': config.siteVerification?.naver })
  .filter(([, v]) => v).map(([k, v]) => `<meta name="${k}" content="${esc(v)}">`).join('\n');
const ldScript = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

function page({ path, title, description, body, ld = [], image = SITE + OG_IMAGE, noindex = false }) {
  const url = SITE + path;
  const head = [
    noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:locale" content="ko_KR">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    verification,
    ...ld.map(ldScript),
  ].filter(Boolean).join('\n');
  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`)
    .replace('<!--seo-->', head)
    .replace(/<main id="app">[\s\S]*?<\/main>/, `<main id="app">${body}</main>`);
}

async function emit(relPath, html) {
  const target = new URL(relPath, DIST);
  await mkdir(new URL('./', target), { recursive: true });
  await writeFile(target, html);
}

// ── 빌드 ──
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(new URL('src/', ROOT), new URL('src/', DIST), { recursive: true });
await cp(new URL('og.png', ROOT), new URL('og.png', DIST));
for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest']) {
  await cp(new URL(f, ROOT), new URL(f, DIST));
}
await cp(new URL('data/', ROOT), new URL('data/', DIST), { recursive: true, filter: src => !/[\\/]data[\\/]casting[\\/]src([\\/]|$)/.test(src) });

const listed = shows.filter(s => s.to >= today && isEligibleShow(s));
const now = listed.filter(s => s.from <= today).sort((a, b) => a.to.localeCompare(b.to));
const soon = listed.filter(s => s.from > today).sort((a, b) => a.from.localeCompare(b.from));
const card = (s, i) => `<li><a class="card" href="${showPath(s.id)}">${posterBox(s, i === 0 ? 'high' : i < 4)}<div class="info">
  <h3>${esc(s.title)}</h3><p>${period(s)}</p><p class="muted">${esc(s.venue)}</p>
  ${castingMap.has(s.id) ? '<span class="badge">캐스팅표 있음</span>' : isResident(s, false) ? '<span class="badge badge-resident">상설</span>' : ''}</div></a></li>`;

// 1) 첫 화면
await emit('index.html', page({
  path: '/',
  title: '뮤지컬 모아보기 · 수도권 뮤지컬 캐스팅 스케줄·티켓 오픈',
  description: `서울·경기·인천 300석 이상 뮤지컬 ${listed.length}편의 공연 일정, 배역별 캐스팅 조합 검색, 배우 출연 회차, 티켓 오픈 일정을 매일 모아 보여 줍니다.`,
  body: `<h1>수도권 뮤지컬 캐스팅 스케줄·티켓 오픈 모아보기</h1>
    <p class="note">서울·경기·인천 300석 이상 뮤지컬을 공연예술통합전산망(KOPIS)과 예매처 캐스팅표에서 매일 모읍니다. ${dot(today)} 기준 공연 중 ${now.length}편 · 예정 ${soon.length}편.</p>
    <h2>공연 중</h2><ul class="cards">${now.map(card).join('')}</ul>
    <h2>공연 예정</h2><ul class="cards">${soon.map(s => card(s, 99)).join('')}</ul>`,
  ld: [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: SITE + '/', inLanguage: 'ko',
      description: '수도권 300석 이상 뮤지컬의 캐스팅 스케줄, 배우 출연 회차, 티켓 오픈 일정 모음',
      publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE + '/', logo: SITE + '/icon-512.png' } },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: '공연 중·예정 뮤지컬',
      itemListElement: [...now, ...soon].map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + showPath(s.id), name: s.title })) },
  ],
}));

// 2) 작품마다 한 페이지
const priceNumbers = s => (String(s.prices ?? '').match(/\d{1,3}(?:,\d{3})+|\d{4,}/g) ?? []).map(n => Number(n.replaceAll(',', ''))).filter(n => n >= 1000);
for (const s of shows) {
  const casting = castingFiles.get(s.id);
  const sum = castingSummary(casting);
  const openings = openingsAll.filter(o => o.mt20id === s.id);
  const showDiscounts = discountsActive.filter(d => d.mt20id === s.id);
  const showNotices = notices.filter(n => n.mt20id === s.id);
  const links = (s.links ?? []).filter(l => safeUrl(l.url));
  const rows = [
    ['기간', period(s)],
    ['공연장', s.venue + (s.seats ? ` · ${Number(s.seats).toLocaleString()}석` : '')],
    ['출연진', s.cast], ['공연 시간', s.times], ['가격', s.prices], ['러닝타임', s.runtime], ['관람 연령', s.age], ['제작', s.producer],
  ].filter(r => r[1]);
  const naver = naverCastingUrl(s);
  // 표가 없거나 일부 구간만 있으면 네이버 캐스팅 일정으로 안내한다(긁어 오지 않고 링크만).
  const gapHtml = castingGapHtml(s, castingGap(s, casting, today), esc);

  let castingHtml = gapHtml || '<p class="empty">아직 등록된 캐스팅 표가 없습니다.</p>';
  if (sum) {
    const { upcoming, roles } = sum;
    castingHtml = `
      <p>${upcoming.length
        ? `${esc(s.title)} 캐스팅표는 ${esc(dot(upcoming[0].date))}부터 ${esc(dot(upcoming.at(-1).date))}까지 남은 ${upcoming.length}회차가 공개되어 있습니다.`
        : `${esc(s.title)}의 공개된 캐스팅 회차는 모두 지났습니다.`} (${esc(casting.source)} · ${esc(casting.checkedAt)} 확인)</p>
      ${gapHtml}
      ${upcoming.length ? `<h3>배역별 출연 배우</h3>
      <dl class="role-summary">${roles.map(r => `<dt>${esc(r.role)}</dt><dd>${r.actors.map(([n, c]) => `${esc(n)} ${c}회`).join(', ')}</dd>`).join('')}</dl>
      <h3>회차별 캐스팅</h3>
      <div class="tablewrap"><table class="casttable">
        <thead><tr><th>일시</th>${casting.roles.map(r => `<th>${esc(r)}</th>`).join('')}</tr></thead>
        <tbody>${upcoming.map(r => `<tr><td class="when"><b>${md(r.date)}</b> <span class="day d${new Date(`${r.date}T00:00:00Z`).getUTCDay()}">${dayOf(r.date)}</span><span class="time">${esc(r.time)}</span></td>${r.cast.map((n, i) => `<td data-label="${esc(casting.roles[i])}">${esc(n)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>` : ''}`;
  }

  const roleNames = sum?.roles.map(r => r.role).slice(0, 6).join('·');
  // 표가 있을 때만 캐스팅을 앞세운다. 없는데 약속하면 검색으로 들어온 사람이 바로 나간다.
  const hasCasting = Boolean(sum?.upcoming.length);
  const castNames = String(s.cast ?? '').split(',').map(n => n.trim()).filter(n => n && n !== '등').slice(0, 4).join('·');
  const description = clip((hasCasting ? [
    `${s.title} 캐스팅 스케줄(남은 ${sum.upcoming.length}회차)과 배우별 출연 회차.`,
    `${period(s)}, ${s.venue}.`,
    roleNames ? `배역 ${roleNames}.` : '',
    '티켓 오픈 일정과 예매처 링크까지 한 번에.',
  ] : [
    `${s.title} 공연 일정과 티켓 오픈, 예매처를 한 번에.`,
    `${period(s)}, ${s.venue}.`,
    castNames ? `출연 ${castNames}.` : '',
    isResident(s, false) ? '상설 공연이라 회차별 스케줄표가 없습니다.' : '회차별 캐스팅표는 공개되는 대로 모아 둡니다.',
  ]).filter(Boolean).join(' '), 155);
  const pageTitle = hasCasting ? `${s.title} 캐스팅 스케줄·티켓 오픈` : `${s.title} 공연 일정·티켓 오픈·출연진`;

  const performers = eventPerformers({ actors: sum?.actors ?? [], cast: s.cast, producer: s.producer || s.company });
  const organizer = eventOrganizer(s);
  const prices = priceNumbers(s);
  const event = {
    '@context': 'https://schema.org', '@type': 'TheaterEvent',
    name: s.title, url: SITE + showPath(s.id), inLanguage: 'ko',
    description: `${s.title} 뮤지컬 공연. ${period(s)}, ${s.venue}.`,
    startDate: s.from, ...(s.openrun ? {} : { endDate: s.to }),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'PerformingArtsTheater', name: s.venue,
      address: { '@type': 'PostalAddress', ...(s.area ? { addressRegion: s.area } : {}), addressCountry: 'KR' } },
    ...(s.poster ? { image: [s.poster] } : {}),
    ...(performers.length ? { performer: performers } : {}),
    ...(organizer ? { organizer } : {}),
    ...(links.length ? { offers: {
      '@type': 'AggregateOffer', url: links[0].url, priceCurrency: 'KRW', offerCount: links.length,
      ...offerTiming(openings),
      ...(prices.length ? { lowPrice: Math.min(...prices), highPrice: Math.max(...prices) } : {}),
    } } : {}),
  };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: s.title, item: SITE + showPath(s.id) },
  ] };

  await emit(`show/${s.id}.html`, page({
    path: showPath(s.id),
    title: `${pageTitle} | ${SITE_NAME}`,
    description, image: s.poster || undefined, ld: [event, crumbs],
    body: `<a class="back" href="/">← 작품 목록</a>
    <section class="detail">${posterBox(s, 'high')}<div>
      <h1>${esc(s.title)}</h1>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="links">${links.map(l => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} 예매</a>`).join('')}</div>
      ${isResident(s, castingMap.has(s.id)) ? '' : `<a class="link naver-link" href="${naver}" target="_blank" rel="noopener">네이버에서 캐스팅 일정 보기 ↗</a>`}
      ${officialCastingLinks(s.id,esc)}
    </div></section>
    <section><h2>캐스팅 스케줄</h2>${castingHtml}</section>
    ${openings.length ? `<section><h2>티켓 오픈</h2>${openingItems(openings)}</section>` : ''}
    ${showDiscounts.length ? `<section><h2>할인</h2>${discountItems(showDiscounts)}</section>` : ''}
    ${showNotices.length ? `<section><h2>캐스팅 공지</h2>${noticeItems(showNotices, { level: 3 })}</section>` : ''}`,
  }));
}

// 3) 캐스팅 공지 · 티켓 오픈
await emit('notices.html', page({
  path: '/notices',
  title: `뮤지컬 캐스팅 공지 | ${SITE_NAME}`,
  description: '예매처 캐스팅표를 매일 비교해 새로 공개된 스케줄과 바뀐 배우, 제작사 캐스팅 공지를 모아 보여 줍니다.',
  body: `<div class="deal-heading"><h1>캐스팅 공지</h1><p>새로 공개된 스케줄과 출연진 변경을 확인하세요.</p></div>
    <p class="note">예매처 캐스팅 표를 매일 비교해 새로 공개된 구간과 바뀐 배우를 올립니다. 예매처·제작사 공지를 함께 확인하며, 기사·커뮤니티에서 발견한 정보는 원출처 확인 후 반영합니다.</p>
    ${notices.length ? noticeItems(notices.slice(0, 80), { split: true }) : '<p class="empty">아직 수집된 공지가 없습니다.</p>'}`,
}));
const upcomingOpenings = openingsAll.filter(o => o.at.slice(0, 10) >= today);
await emit('openings.html', page({
  path: '/openings',
  title: `뮤지컬 티켓 오픈 일정 | ${SITE_NAME}`,
  description: `인터파크(NOL)·예스24·티켓링크·멜론티켓 등 예매처의 뮤지컬 티켓 오픈 일정 ${groupOpenings(upcomingOpenings).length}건을 날짜순으로 모아 보여 줍니다.`,
  body: `<div class="deal-heading"><h1>티켓 오픈 일정</h1><p>예매 시작 시각과 적용 공연기간을 확인하세요.</p></div>${upcomingOpenings.length ? openingItems(upcomingOpenings,{timeline:true}) : '<p class="empty">등록된 오픈 일정이 없습니다.</p>'}`,
}));
const dealFilters=blankDiscountFilters();
const dealContext={today,now:Date.now(),casting:castingMap,castingFiles};
const dealGroups=groupDiscounts(discountsAll,shows,dealFilters,dealContext);
await emit('discounts.html', page({
  path: '/discounts',
  title: `뮤지컬 할인 비교 | ${SITE_NAME}`,
  description: `공식 공지 할인 ${dealGroups.reduce((n,g)=>n+g.offers.length,0)}건을 작품 ${dealGroups.length}편으로 묶어 할인율, 가격, 관람일, 적용 조건을 비교합니다.`,
  body: discountControls(dealFilters,shows,discountsAll,discountSummary(dealGroups,dealFilters)).replace('<div id="deal-results"></div>',`<div id="deal-results">${discountCards(dealGroups,dealContext)}</div>`),
}));

// 소개: 누가, 어떤 자료로, 얼마나 자주 모으는지. 검색엔진과 방문자가 이 사이트를 믿을 근거를 한곳에 둔다.
const castingCount = listed.filter(s => castingMap.has(s.id)).length;
await emit('about.html', page({
  path: '/about',
  title: `뮤지컬 모아보기 소개 — 캐스팅 스케줄을 모으는 방법 | ${SITE_NAME}`,
  description: '뮤지컬 모아보기가 수도권 뮤지컬의 공연 일정, 회차별 캐스팅, 티켓 오픈 일정을 어디서 어떻게 모으는지, 얼마나 자주 갱신하는지 설명합니다.',
  ld: [
    { '@context': 'https://schema.org', '@type': 'AboutPage', name: `${SITE_NAME} 소개`, url: SITE + '/about', inLanguage: 'ko',
      isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE + '/' },
      author: { '@type': 'Person', name: OPERATOR.name, email: `mailto:${OPERATOR.email}` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: '소개', item: SITE + '/about' },
    ] },
  ],
  body: `<article class="about" data-static-page>
    <h1>뮤지컬 모아보기 소개</h1>
    <p class="note">뮤지컬 모아보기는 서울·경기·인천에서 공연 중이거나 공연 예정인 300석 이상 뮤지컬의 일정, 회차별 캐스팅, 티켓 오픈 일정을 한곳에 모아 보여 주는 사이트예요. ${dot(today)} 기준 ${listed.length}편을 싣고 있고, 그중 ${castingCount}편은 회차별 캐스팅표가 있어요.</p>

    <h2>어떤 자료를 쓰나요</h2>
    <p>공연 기간, 공연장, 좌석 수, 출연진, 가격, 예매처 링크는 (재)예술경영지원센터 공연예술통합전산망(KOPIS)에서 가져와요. 회차별 캐스팅은 예매처의 캐스팅표와 제작사 공지를 기준으로 하고, 작품마다 어디서 언제 확인했는지 캐스팅표 위에 적어 두어요.</p>

    <h2>얼마나 자주 바뀌나요</h2>
    <p>공연 정보와 캐스팅표, 티켓 오픈 일정은 매일 자동으로 다시 모아요. 예매처 캐스팅표가 전날과 달라지면 <a href="/notices">캐스팅 공지</a>에 새로 공개된 구간이나 바뀐 배우를 올려요.</p>

    <h2>어떤 공연을 싣나요</h2>
    <ul>
      <li>서울·경기·인천 공연장에서 하는 뮤지컬 중 객석이 300석 이상인 공연만 목록에 올려요.</li>
      <li>어린이 공연은 빼요.</li>
      <li>KOPIS에 등록되지 않은 공연은 빠져 있을 수 있어요.</li>
    </ul>

    <h2>주의할 점</h2>
    <p>캐스팅은 제작사 사정으로 바뀔 수 있어요. 예매하기 전에 예매처 안내를 다시 확인해 주세요. </p>

    <h2>즐겨찾기는 어디에 저장되나요</h2>
    <p>로그인 없이 지금 쓰는 브라우저에만 저장하고, 서버에는 보관하지 않아요. 다른 기기로 옮기려면 작품 목록의 '즐겨찾기 보관'에서 링크로 내보내 주세요.</p>

    <h2>누가 만드나요</h2>
    <p>${esc(OPERATOR.name)}가 만들고 운영해요. 잘못된 캐스팅이나 빠진 공연을 알려 주시거나 문의할 일이 있으면 메일 주세요. <a href="mailto:${esc(OPERATOR.email)}">${esc(OPERATOR.email)}</a></p>
  </article>`,
}));

// 운영 공지: 사이트 기능이 바뀐 내용을 모은다. 내용은 data/site-notices.json 맨 앞에 추가한다.
const siteNotices = await read('data/site-notices.json', []);
const updateSection = n => `<section id="${esc(n.id)}">
      <h2>${esc(n.title)}</h2>
      <p class="note"><time datetime="${esc(n.date)}">${dot(n.date)}</time></p>
      ${n.groups.map(g => `<h3>${esc(g.title)}</h3><dl>${g.items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`).join('')}
    </section>`;
const pastUpdates = siteNotices.slice(1);
await emit('updates.html', page({
  path: '/updates',
  title: `운영 공지 | ${SITE_NAME}`,
  description: '뮤지컬 모아보기의 새 기능과 고친 문제를 알려 드립니다.',
  body: `<article class="about updates" data-static-page>
    <h1>운영 공지</h1>
    ${siteNotices[0] ? updateSection(siteNotices[0]) : '<p class="empty">운영 공지가 없습니다.</p>'}
    ${pastUpdates.length ? `<nav class="updates-archive" aria-label="지난 수정 공지">
      <h2>지난 수정 기록</h2><ul>${pastUpdates.map(n => `<li><time datetime="${esc(n.date)}">${dot(n.date)}</time><a href="#${esc(n.id)}">${esc(n.title)}</a></li>`).join('')}</ul></nav>
      <div class="updates-history">${pastUpdates.map(updateSection).join('')}</div>` : ''}
  </article>`,
}));

// 끝난 공연은 기존 주소로만 접근할 수 있는 기록으로 둔다.
const archived = new Map((await read('data/ended-shows.json', { shows: [] })).shows.map(s => [s.id, s]));
const redirectSources = new Map([...Object.entries(knownAliases), ...aliases]);
const activeIds = new Set(shows.map(s => s.id));
const showNameKey = title => letters(String(title ?? '').normalize('NFKC').replace(/\[[^\]]*\]/g, ''));
for (const [id, record] of archived) {
  if (!/^PF\d+$/.test(id) || activeIds.has(id)
      || (redirectSources.has(id) && (activeIds.has(redirectSources.get(id)) || archived.has(redirectSources.get(id))))) continue;
  const s = { ...record, venue: venueName(record.venue), poster: safeUrl(record.poster) || safeUrl(posters[id]?.url) };
  const key = showNameKey(s.title);
  const replacement = key && [...now, ...soon].find(candidate => showNameKey(candidate.title) === key);
  const ended = `이 공연은 ${dot(s.to)}에 끝났어요.`;
  const rows = [
    ['기간', `${dot(s.from)} ~ ${dot(s.to)}`],
    ['공연장', s.venue + (s.seats ? ` · ${Number(s.seats).toLocaleString()}석` : '')],
    ['출연진', s.cast], ['공연 시간', s.times], ['가격', s.prices],
    ['러닝타임', s.runtime], ['관람 연령', s.age], ['제작', s.producer || s.company],
  ].filter(([, value]) => value);
  await emit(`show/${id}.html`, page({
    path: showPath(id), title: `${s.title} 공연 정보 | ${SITE_NAME}`,
    description: `${s.title}. ${ended} ${s.venue} 공연 기록.`, image: s.poster || undefined,
    ld: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: s.title, item: SITE + showPath(id) },
    ] }],
    body: `<article data-ended-show="${id}">
    <div class="note"><strong>${esc(ended)}</strong>
      ${replacement ? `<p><a href="${showPath(replacement.id)}">지금 공연 중인 ${esc(replacement.title)} 보기 →</a></p>` : ''}
    </div>
    <section class="detail">${posterBox(s, 'high')}<div><h1>${esc(s.title)}</h1>
      <dl>${rows.map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
    </div></section>
    <p><a class="back" href="/">← 지금 공연 중인 작품 보기</a></p></article>`,
  }));
}

// 4) 없는 주소: 앱이 "작품을 찾을 수 없습니다"를 보여 주되 검색엔진에는 올리지 않는다
await emit('404.html', page({ path: '/404', title: `페이지를 찾을 수 없습니다 | ${SITE_NAME}`, description: '요청한 페이지가 없습니다.', noindex: true,
  body: '<p class="empty" data-show-not-found>페이지를 찾을 수 없습니다. 공연이 끝나 목록에서 빠졌을 수 있습니다. <a href="/">작품 목록으로</a></p>' }));

// 4-1) 예전 임시 번호 주소(/show/PFX…)는 KOPIS 작품 페이지로 보낸다. 공유된 링크가 끊기지 않게 한다.
for (const [from, to] of redirectSources) {
  const target = shows.find(s => s.id === to) ?? archived.get(to);
  if (!target || shows.some(s => s.id === from)) continue;
  const url = SITE + showPath(to);
  await emit(`show/${from}.html`, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(target.title)} | ${SITE_NAME}</title>
<link rel="canonical" href="${esc(url)}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${esc(showPath(to))}">
<script>location.replace(${JSON.stringify(showPath(to))} + location.search)</script></head>
<body><a href="${esc(showPath(to))}">${esc(target.title)} 페이지로 이동</a></body></html>
`);
}

// 5) 사이트맵 · robots · llms.txt
const lastmod = s => [castingFiles.get(s.id)?.checkedAt, s.updatedAt?.slice(0, 10), s.registeredAt?.slice(0, 10)].filter(Boolean).sort().at(-1) ?? today;
// 목록에 올리는 작품만 싣는다. 기준(300석 이상 등)에서 빠진 작품 페이지는 공지·티켓 오픈 링크로만 닿게 둔다.
const urls = [
  { loc: '/', lastmod: today, priority: '1.0' },
  { loc: '/openings', lastmod: today, priority: '0.8' },
  { loc: '/discounts', lastmod: today, priority: '0.8' },
  { loc: '/notices', lastmod: today, priority: '0.8' },
  { loc: '/about', lastmod: today, priority: '0.3' },
  { loc: '/updates', lastmod: siteNotices[0]?.date ?? today, priority: '0.2' },
  ...listed.map(s => ({ loc: showPath(s.id), lastmod: lastmod(s), priority: '0.9' })),
];
await writeFile(new URL('sitemap.xml', DIST), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(SITE + u.loc)}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`);
await writeFile(new URL('robots.txt', DIST), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(new URL('llms.txt', DIST), `# ${SITE_NAME}

> 서울·경기·인천 300석 이상 뮤지컬의 공연 일정, 회차별 캐스팅 스케줄, 배우 출연 회차, 티켓 오픈 일정을 매일 모아 보여 주는 사이트입니다. 공연 정보는 공연예술통합전산망(KOPIS), 캐스팅은 예매처·제작사 공지 기준입니다. ${dot(today)} 갱신.

## 페이지
- [작품 목록](${SITE}/): 공연 중·예정 뮤지컬
- [티켓 오픈 일정](${SITE}/openings): 예매처별 오픈 일시
- [할인](${SITE}/discounts): 예매처 공지와 공식 계정에서 확인한 할인
- [캐스팅 공지](${SITE}/notices): 새로 공개된 스케줄과 배우 변경
- [소개](${SITE}/about): 자료 출처, 갱신 방식, 싣는 공연 기준, 운영자
- 운영: ${OPERATOR.name} (${OPERATOR.email})

## 작품별 캐스팅 스케줄
${listed.map(s => `- [${s.title}](${SITE}${showPath(s.id)}): ${period(s)}, ${s.venue}${castingMap.has(s.id) ? ', 회차별 캐스팅표 있음' : ''}`).join('\n')}
`);

console.log(`dist/ 생성: 작품 페이지 ${shows.length}개, 사이트맵 ${urls.length}개 주소 (${SITE})`);
