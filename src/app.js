import { admissionAge } from './show-facts.js?v=20261230-1';
import {matchesTitleVenue} from './show-search.js?v=20261104-1';
import {validPeriod,overlapsPeriod,periodSessions,showFilterLink} from './date-filter.js?v=20261104-1';
import {cleanMarkupText,isProductPage,sourceLinkLabel} from './source-content.js?v=20261104-1';
import { actorMatch } from './actor-search.js?v=20261104-1';
import { isEligibleShow, readLargeOnly, saveLargeOnly } from './show-filter.js?v=20261104-1';
import { mountCasting } from './casting.js?v=20261230-2';
import { activeSessionEvents, renderSessionEvents, sessionEventMap, renderEventOnlySessions } from './session-events.js?v=20261230-2';
import { mergeOpenings, castingLink, mobileVendorUrl, groupOpenings } from './announcement-links.js?v=20261230-1';
import { mergeDiscounts, activeDiscounts, formatRate } from './discounts.js?v=20261230-1';
import {blankDiscountFilters,groupDiscounts,discountControls,discountCards,discountSummary,discountDetailFields} from './discount-view.js?v=20261230-1';
import { readFavorites, saveFavorites, syncFavorites, canonicalizeFavorites, favoritesFirst, favoritesLink, favoritesFromLink, MAX_FAVORITES } from './favorites.js?v=20261227-1';
import { resolveShows, canonicalId } from './manual-shows.js?v=20261104-2';
import { castingGap, castingGapHtml, naverCastingUrl, isResident } from './casting-gap.js?v=20261227-1';
import { venueName } from './venue.js?v=20261216-1';
import { officialCastingLinks } from './official-casting-sources.js?v=20261227-2';
import { noticeSource, noticeExcerpt, noticeFallbackTitle, groupNoticesByDay, splitRecentNoticeGroups, noticeDayLabel } from './notice-view.js?v=20261216-2';
let storage; try { storage = window.localStorage; } catch {}
const favorites = readFavorites(storage, document.cookie);
let favoritesSaved = true;
// 쿠키 사본은 차례대로 보내, 늦게 끝난 이전 요청이 새 목록을 덮어쓰지 않게 한다.
const BACKUP_KEY = 'musical-site:favorites-backup';
let backup = Promise.resolve();
function backupFavorites() {
  backup = backup.then(() => fetch('/api/favorites', { method: 'POST', body: JSON.stringify([...favorites]), keepalive: true }))
    .then(r => { if (r.ok) storage.setItem(BACKUP_KEY, String(Date.now())); }).catch(() => {});
}
function persistFavorites() { favoritesSaved = saveFavorites(storage, favorites); backupFavorites(); }
function toggleFavorite(id) {
  syncFavorites(storage, favorites); // 다른 탭에서 추가한 작품을 덮어쓰지 않게 먼저 다시 읽는다
  if (favorites.has(id)) favorites.delete(id);
  else if (favorites.size < MAX_FAVORITES) favorites.add(id);
  persistFavorites();
}
function mergeFavorites(ids) {
  syncFavorites(storage, favorites);
  const before = favorites.size;
  ids.map(id => canonicalId(id, data.aliases)).forEach(id => { if (favorites.size < MAX_FAVORITES) favorites.add(id); });
  persistFavorites();
  return favorites.size - before;
}
// 별 아이콘 하나를 선(빈 별)과 채움(즐겨찾기 됨)으로 같이 쓴다. 색은 글자색을 따른다.
const STAR = '<svg class="star" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const favoriteLabel = on => `${STAR}<span>${on ? '즐겨찾기 됨' : '즐겨찾기'}</span>`;
const favoriteButton = s => `<button type="button" class="favorite-btn" data-favorite="${esc(s.id)}" aria-pressed="${favorites.has(s.id)}" aria-label="${esc(s.title)} 즐겨찾기 ${favorites.has(s.id) ? '해제' : '추가'}">${favoriteLabel(favorites.has(s.id))}</button>`;

const app = document.getElementById('app');
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^https?:\/\//.test(u ?? '') ? u : '');
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 시간
const dot = iso => iso.replaceAll('-', '.');

async function getJSON(path, fallback) {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw e;
  }
}

const data = { shows: [], casting: new Map(), castingFiles: new Map(), openings: [], discounts: [], sessionEvents: [], notices: [], aliases: new Map() };
const view = { tab: 'now', largeOnly: readLargeOnly(storage), query: '', actor: '', actorLoading: false, from: '', to: '', periodOpen: false, periodLoading: false, favoriteOpen: false, favoriteMessage: '', incoming: [] };
const actorFailures = new Set();
async function loadActorSchedules() {
  const ids = data.shows.filter(s => s.to >= today() && isEligibleShow(s) && data.casting.has(s.id) && !data.castingFiles.has(s.id)).map(s => s.id);
  for (let start = 0; start < ids.length; start += 4) {
    await Promise.all(ids.slice(start, start + 4).map(async id => {
      const casting = data.castingFiles.get(id) || await getJSON(`/data/casting/${data.casting.get(id)?.mt20id ?? id}.json`, null);
      data.castingFiles.set(id, casting);
      if (!casting) actorFailures.add(id);
    }));
  }
}

async function load() {
  const [file, castingIndex, auto, manual, discountAuto, discountNotion, discountManual, notices, events, manualShows, posters, knownAliases, siteNotices, sessionEvents] = await Promise.all([
    getJSON('/data/shows.json'),
    getJSON('/data/casting/index.json', []),
    getJSON('/data/openings.json', []),
    getJSON('/data/openings.manual.json', []),
    getJSON('/data/discounts.json', []),
    getJSON('/data/discounts.notion.json', []),
    getJSON('/data/discounts.manual.json', []),
    getJSON('/data/notices.json', []),
    getJSON('/data/casting/events.json', []),
    getJSON('/data/shows.manual.json', []),
    getJSON('/data/posters.json', {}),
    getJSON('/data/show-aliases.json', {}),
    getJSON('/data/site-notices.json', []),
    getJSON('/data/session-events.notion.json', []),
  ]);
  // KOPIS에 아직 없는 작품은 직접 넣은 목록(shows.manual.json)으로 보여 주고, KOPIS에 같은 제목이 올라오면 그쪽을 쓴다.
  // 규칙은 빌드·수집 스크립트와 같은 manual-shows.js를 쓴다.
  const { shows, aliases } = resolveShows(file.shows, manualShows, knownAliases);
  data.siteNotices = siteNotices;
  data.sessionEvents = sessionEvents; // exact KOPIS ID only; no title/alias inference
  data.aliases = new Map([...Object.entries(knownAliases), ...aliases].filter(([, to]) => shows.some(s => s.id === to)));
  const withId = x => ({ ...x, mt20id: canonicalId(x.mt20id, data.aliases) });
  if (canonicalizeFavorites(favorites, data.aliases)) persistFavorites();
  data.shows = shows.map(s => ({...s, poster: s.poster || safeUrl(posters[s.id]?.url)}));
  // 제작사 공지와, 수집한 캐스팅 표의 변화(새 구간 공개·배우 변경)를 한 목록으로 합친다.
  data.notices = [...notices.filter(n => n.kind !== 'opening').map(withId), ...events.map(withId).map(eventNotice)].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  // KOPIS 번호 파일을 먼저, 아직 옮겨지지 않은 임시 번호 파일은 KOPIS 번호로 찾게 한다.
  data.casting = new Map();
  for (const c of [...castingIndex].sort((a, b) => data.aliases.has(a.mt20id) - data.aliases.has(b.mt20id))) {
    const id = canonicalId(c.mt20id, data.aliases);
    if (!data.casting.has(id)) data.casting.set(id, c);
  }
  data.openings = mergeOpenings(auto.map(withId), manual.map(withId));
  data.discounts = mergeDiscounts(mergeDiscounts(discountAuto.map(withId), discountNotion.map(withId)), discountManual.map(withId));
  if (file.generatedAt) document.getElementById('updated').textContent = `작품 정보 갱신: ${new Date(file.generatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`;
}

// 첫 화면에 바로 보이는 포스터(목록 앞 몇 장, 상세 포스터)는 늦게 불러오지 않는다.
const poster = (s, showFavorite = false, eager = false) => `<div class="poster" data-initial="${esc(s.title.slice(0, 1))}">${
  safeUrl(s.poster) ? `<img src="${esc(s.poster)}" alt="" ${eager === 'high' ? 'fetchpriority="high"' : eager ? '' : 'loading="lazy"'} onerror="this.remove()">` : ''}${showFavorite && favorites.has(s.id) ? `<span class="favorite-mark" role="img" aria-label="즐겨찾기">${STAR}</span>` : ''}</div>`;

// 링크로 받은 즐겨찾기는 바로 넣지 않고 먼저 묻는다.
const incomingPanel = () => view.incoming.length ? `<div class="panel fav-incoming" role="region" aria-label="즐겨찾기 불러오기">
      <p><strong>즐겨찾기 ${view.incoming.length}개를 불러올까요?</strong></p>
      <p class="note">지금 즐겨찾기는 지워지지 않고 합쳐져요.</p>
      <div class="fav-actions"><button type="button" class="btn btn-fill" data-incoming-accept>불러오기</button><button type="button" class="btn" data-incoming-cancel>취소</button></div>
    </div>` : '';
const favoriteTools = () => `<details class="fav-tools" ${view.favoriteOpen ? 'open' : ''}>
      <summary>즐겨찾기 보관 <small>${favorites.size}개</small></summary>
      <div class="panel">
        ${favorites.size ? `<div><b>내보내기</b><p class="note">링크를 메모나 카카오톡 '나와의 채팅'에 남겨 두세요.</p>
        <button type="button" class="btn" data-favorite-export>즐겨찾기 내보내기</button></div>` : ''}
        <form data-favorite-import><b>불러오기</b><p class="note">보관한 링크를 붙여 넣으면 지금 목록에 합쳐져요.</p>
        <div class="fav-actions"><input type="text" name="link" aria-label="보관한 즐겨찾기 링크" placeholder="링크 붙여 넣기" autocomplete="off" required><button type="submit" class="btn">불러오기</button></div></form>
      </div>
    </details>
    <p class="note fav-message" role="status">${esc(view.favoriteMessage)}</p>`;

function bindFavoriteTools() {
  const say = message => { view.favoriteMessage = message; renderList(); };
  const merge = ids => {
    const added = mergeFavorites(ids);
    say(!favoritesSaved ? '이 브라우저에 저장하지 못했어요. 개인정보 보호 브라우징인지 확인해 주세요.' : added ? `즐겨찾기 ${added}개를 추가했어요.` : '이미 모두 즐겨찾기에 있어요.');
  };
  app.querySelector('.fav-tools').addEventListener('toggle', e => { view.favoriteOpen = e.currentTarget.open; });
  app.querySelector('[data-favorite-export]')?.addEventListener('click', async () => {
    syncFavorites(storage, favorites);
    const url = favoritesLink(location.origin, favorites);
    try {
      if (navigator.share) await navigator.share({ title: `뮤지컬 즐겨찾기 ${favorites.size}개`, url });
      else { await navigator.clipboard.writeText(url); say('링크를 복사했어요.'); }
    } catch (error) { if (error?.name !== 'AbortError') { app.querySelector('[data-favorite-import] input').value = url; app.querySelector('.fav-message').textContent = '자동으로 복사하지 못했어요. 입력 칸의 링크를 직접 복사해 주세요.'; } }
  });
  app.querySelector('[data-favorite-import]').addEventListener('submit', e => {
    e.preventDefault();
    const ids = favoritesFromLink(new FormData(e.currentTarget).get('link'));
    if (ids.length) merge(ids); else app.querySelector('.fav-message').textContent = '즐겨찾기 링크가 아니에요. 내보낸 링크 전체를 붙여 넣어 주세요.';
  });
  app.querySelector('[data-incoming-accept]')?.addEventListener('click', () => { const ids = view.incoming; view.incoming = []; merge(ids); });
  app.querySelector('[data-incoming-cancel]')?.addEventListener('click', () => { view.incoming = []; renderList(); });
}

// 운영 공지는 정한 날짜까지 첫 화면에 한 줄로만 알리고, 닫으면 다시 보이지 않는다.
const NOTICE_KEY = 'musical-site:notice-closed';
function noticeBanner() {
  const notice = data.siteNotices?.[0];
  let closed; try { closed = storage.getItem(NOTICE_KEY); } catch {}
  if (!notice || notice.bannerUntil < today() || closed === notice.id) return '';
  return `<p class="site-notice"><a href="/updates">${esc(notice.title)}</a><button type="button" data-notice-close aria-label="공지 닫기">×</button></p>`;
}

function renderList() {
  const t = today();
  const matches = new Map();
  const pool = data.shows.filter(s => {
    if (!matchesTitleVenue(s,view.query) || !overlapsPeriod(s,view.from,view.to) || s.to < t || !isEligibleShow(s, view.largeOnly ? 500 : 300)) return false;
    const match = actorMatch(s, data.castingFiles.get(s.id), view.actor);
    matches.set(s.id, match);
    return match.matched;
  });
  const now = favoritesFirst(pool.filter(s => s.from <= t), favorites, (a, b) => a.to.localeCompare(b.to));
  const soon = favoritesFirst(pool.filter(s => s.from > t), favorites, (a, b) => a.from.localeCompare(b.from));
  // 배우 검색은 탭에 갇히지 않고 공연 중·예정 작품을 함께 찾는다.
  const list = view.actor || view.from || view.query ? [...now, ...soon] : view.tab === 'now' ? now : soon;

  app.innerHTML = `
    ${view.incoming.length ? incomingPanel() : noticeBanner()}
    <h1 class="home-title">수도권 뮤지컬 캐스팅 스케줄·티켓 오픈 모아보기</h1>
    <form class="actor-search" aria-label="공연 극장 배우 검색">
      <input type="search" name="query" aria-label="공연명 또는 극장명" placeholder="공연명·극장명으로 검색" maxlength="100" value="${esc(view.query)}">
      <input type="search" name="actor" aria-label="배우 이름" placeholder="배우 이름으로 출연 작품 찾기" maxlength="80" value="${esc(view.actor)}">
      <button type="submit">검색</button>
      ${view.actor ? '<button type="button" data-actor-clear>해제</button>' : ''}
      ${view.query ? '<button type="button" data-query-clear>작품 검색 해제</button>' : ''}
    </form>
    ${view.actor ? `<p class="note actor-help">현재 수집한 수도권·300석 이상 작품의 출연진과 캐스팅표에서 검색합니다. 결과가 없어도 출연작이 없다는 뜻은 아닙니다.${actorFailures.size ? ' 일부 캐스팅표를 불러오지 못해 결과가 누락될 수 있습니다.' : ''}</p>` : ''}
    <div class="period-filter">
      <button type="button" class="period-toggle" data-period-toggle aria-expanded="${view.periodOpen}" aria-controls="period-form">기간 선택</button>
      ${view.from ? `<button type="button" class="period-chip" data-period-clear aria-label="선택 기간 해제">${dot(view.from)} ~ ${dot(view.to)} ×</button>` : ''}
      <form id="period-form" class="period-form" ${view.periodOpen ? '' : 'hidden'} aria-label="공연 기간 선택">
        <label>시작일 <input type="date" name="from" aria-label="시작일" min="${t}" value="${view.from || t}" required></label>
        <span aria-hidden="true">~</span>
        <label>종료일 <input type="date" name="to" aria-label="종료일" min="${t}" value="${view.to || view.from || t}" required></label>
        <button type="submit">적용</button>
      </form>
    </div>
    ${view.from ? `<p class="note period-help" role="status">선택 기간과 공연기간이 겹치는 작품 ${list.length}편 · 공연 중 ${now.length} · 예정 ${soon.length}${view.periodLoading ? ' · 회차 확인 중…' : ''}<br>공연기간 기준으로 조회합니다. 표시된 회차는 확보한 캐스팅표 기준이며 휴연일·미공개 회차는 예매처에서 확인해 주세요.${actorFailures.size ? ' 일부 표를 불러오지 못했습니다.' : ''}</p>` : ''}
    <div class="bar">
      ${view.actor ? `<p class="actor-summary" role="status">${esc(view.actor)} 출연 작품 <strong>${list.length}</strong>편 <small>공연 중 ${now.length} · 예정 ${soon.length}</small>${view.actorLoading ? ' · 확인 중…' : ''}</p>` : view.query ? `<p class="actor-summary" role="status">${esc(view.query)} 검색 결과 <strong>${list.length}</strong>편 <small>공연 중 ${now.length} · 예정 ${soon.length}</small></p>` : view.from ? '<span class="period-summary">기간 조회 결과</span>' : `<div class="tabs" role="tablist">
        <button role="tab" data-tab="now" aria-selected="${view.tab === 'now'}">공연 중 <small>${now.length}</small></button>
        <button role="tab" data-tab="soon" aria-selected="${view.tab === 'soon'}">예정 <small>${soon.length}</small></button>
      </div>`}
      <label class="check large-filter"><input type="checkbox" data-large-only ${view.largeOnly ? 'checked' : ''}>대극장만 보기 <small>500석 이상</small></label>
      <span class="note scope-note">서울·경기·인천 · ${view.largeOnly ? '500' : '300'}석 이상 · 어린이 공연 제외</span>
    </div>
    ${favoriteTools()}
    ${list.length ? `<ul class="cards">${list.map((s, i) => `
      <li><a class="card" href="${esc(showFilterLink(s.id,view.actor,view.from,view.to))}">
        ${poster(s, true, i === 0 ? 'high' : i < 4)}
        <div class="info">
          <h2>${esc(s.title)}</h2>
          <p>${dot(s.from)} ~ ${s.openrun ? '오픈런' : dot(s.to)}</p>
          <p class="muted">${esc(venueName(s.venue))}</p>
          ${view.from ? `<span class="badge">${view.periodLoading ? '회차 확인 중…' : periodSessions(data.castingFiles.get(s.id),view.from,view.to,view.actor)===null ? '공연기간 기준 · 회차 미확보' : '선택 기간 확보된 ' + (view.actor ? '출연 ' : '') + periodSessions(data.castingFiles.get(s.id),view.from,view.to,view.actor) + '회차'}</span>` : ''}
          ${!view.from && view.actor ? `<span class="badge">${matches.get(s.id).count ? '남은 출연 ' + matches.get(s.id).count + '회차' : matches.get(s.id).hasSchedule ? '확보한 표에 남은 출연 회차 없음' : data.castingFiles.get(s.id)?.shows?.length ? '공연 개요 출연진 · 확보한 표에 해당 배우 회차 없음' : '출연진 정보 · 회차 미확보'}</span>` : !view.from && data.casting.has(s.id) ? '<span class="badge">캐스팅표 있음</span>' : ''}
          ${isResident(s, data.casting.has(s.id)) ? '<span class="badge badge-resident">상설</span>' : ''}
        </div>
      </a></li>`).join('')}</ul>` : `<p class="empty">${view.actorLoading ? '캐스팅표를 확인하는 중입니다…' : view.actor ? '확보한 정보에서 일치하는 배우를 찾지 못했습니다. 배우 이름 전체를 입력해 주세요.' : '해당하는 작품이 없습니다.'}</p>`}`;

  bindFavoriteTools();
  app.querySelector('[data-notice-close]')?.addEventListener('click', e => { try { storage.setItem(NOTICE_KEY, data.siteNotices[0].id); } catch {} e.currentTarget.parentElement.remove(); });
  app.querySelector('[data-period-toggle]').addEventListener('click',()=>{view.periodOpen=!view.periodOpen;renderList();});
  app.querySelector('[data-period-clear]')?.addEventListener('click',()=>{view.from='';view.to='';view.periodLoading=false;view.periodOpen=false;renderList();});
  app.querySelector('#period-form').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,values=new FormData(form);
    const from=values.get('from'),to=values.get('to');
    form.elements.to.setCustomValidity(validPeriod(from,to)?'':'종료일은 시작일 이후로 선택해 주세요.');
    if(!form.reportValidity())return;
    view.from=from;view.to=to;view.periodOpen=false;view.periodLoading=true;renderList();
    await loadActorSchedules();
    if(view.from!==from||view.to!==to)return;
    view.periodLoading=false;if(location.pathname==='/')renderList();
  });
  app.querySelector('#period-form').addEventListener('input',e=>e.currentTarget.elements.to.setCustomValidity(''));
  app.querySelector('.actor-search').addEventListener('submit', async e => {
    e.preventDefault();
    const actor = new FormData(e.currentTarget).get('actor').trim();
    view.query = new FormData(e.currentTarget).get('query').trim();
    view.actor = actor; view.actorLoading = !!actor;
    renderList();
    if (!actor) return;
    await loadActorSchedules();
    if (view.actor !== actor) return;
    view.actorLoading = false;
    if (location.pathname === '/') renderList();
  });
  app.querySelector('[data-actor-clear]')?.addEventListener('click', () => { view.actor = ''; view.actorLoading = false; renderList(); });
  app.querySelector('[data-query-clear]')?.addEventListener('click',()=>{view.query='';renderList();});
  app.querySelector('[data-large-only]').addEventListener('change', e => {
    view.largeOnly = e.currentTarget.checked;
    saveLargeOnly(storage, view.largeOnly);
    renderList();
  });
  app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { view.tab = b.dataset.tab; renderList(); }));
}

// 예스24 PC 공지 주소는 휴대폰에서 "모바일웹으로 이동" 안내 뒤 첫 화면으로 보내 버린다. 휴대폰에서는 모바일 공지 주소로 바꾼다.
const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
const vendorUrl = url => mobileVendorUrl(url, isPhone);

function openingItems(list, {timeline=false} = {}) {
  const now = Date.now();
  const t = today();
  const rows = groupOpenings(list).map(o => {
    const at = new Date(`${o.at.replace(' ', 'T')}:00+09:00`);
    const k = new Date(at.getTime() + 9 * 3600e3);
    const show = data.shows.find(s => s.id === o.mt20id);
    const isToday = o.at.slice(0, 10) === t && at >= now;
    const schedule = o.items.map(i => castingLink({ ...i, mt20id: o.mt20id }, data.casting)).find(Boolean);
    // 한 줄에 예매처가 여럿이면 링크마다 예매처 이름을 붙인다.
    const sources = o.items.map(i => ({ vendor: i.vendor, url: vendorUrl(safeUrl(i.url)) })).filter(i => i.url);
    return {day:o.at.slice(0,10),html:`<li class="opening-card ${at < now ? 'past' : isToday ? 'today' : ''}">
      <div class="when"><b>${k.getUTCMonth() + 1}/${k.getUTCDate()}</b> <span class="day d${k.getUTCDay()}">${DAYS[k.getUTCDay()]}</span> <span class="time">${esc(o.at.slice(11))}</span>${isToday ? ' <span class="today-mark">오늘</span>' : ''}</div>
      <div class="what">
        <strong>${show ? `<a href="/show/${esc(show.id)}">${esc(o.title)}</a>` : esc(o.title)}</strong>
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

// 캐스팅 표 비교 기록(events.json)을 공지 한 줄로 바꾼다.
function eventNotice(e) {
  const md = iso => { const [, m, d] = iso.split('-').map(Number); return `${m}/${d}`; };
  const day = iso => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  if (e.kind === 'changed') {
    return { ...e, kind: 'change', lines: e.changes.map(c => `${md(c.date)}(${day(c.date)}) ${c.time} ${c.role} ${c.from} → ${c.to}`) };
  }
  const range = e.from === e.to ? md(e.from) : `${md(e.from)} ~ ${md(e.to)}`;
  return { ...e, kind: 'schedule', lines: [`${e.kind === 'new' ? '캐스팅 스케줄 공개' : '캐스팅 스케줄 추가 공개'} · ${range} (${e.count}회차)`] };
}

function noticeItems(list, { level = 2, split = false } = {}) {
  list = list.filter(n => !n.announcementId || !isProductPage(n.url) || !/상품상세|가격 할인정보|취소 및 환불규정/.test(n.excerpt ?? ''));
  const item = n => {
    const show = data.shows.find(s => s.id === n.mt20id);
    const name = show ? '' : data.casting.get(n.mt20id)?.title || noticeFallbackTitle(n.title);
    const url = vendorUrl(safeUrl(n.url));
    const excerpt = n.lines ? '' : noticeExcerpt(cleanMarkupText(n.excerpt));
    return `<li class="notice-card notice-kind-${n.kind==='change'?'change':n.kind==='roster'?'roster':'schedule'}">
      <div class="what">
        <div class="notice-title"><em class="tag">${n.kind === 'change' ? '변경' : n.kind === 'roster' ? '출연진' : '스케줄'}</em>
        ${show ? `<strong><a href="/show/${esc(show.id)}">${esc(show.title)}</a></strong>` : name ? `<strong>${esc(name)}</strong>` : ''}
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
  const { recent, older } = splitRecentNoticeGroups(groups, today());
  const olderCount = older.reduce((a, g) => a + g.items.length, 0);
  return `<div class="notice-days">${recent.map(block).join('')}${older.length ? `<details class="more-notices"><summary>이전 공지 더 보기 <span class="muted">${olderCount}건</span></summary>${older.map(block).join('')}</details>` : ''}</div>`;
}

function renderNotices() {
  app.innerHTML = `<div class="deal-heading"><h1>캐스팅 공지</h1><p>새로 공개된 스케줄과 출연진 변경을 확인하세요.</p></div>
    <p class="note">예매처 캐스팅 표를 매일 비교해 새로 공개된 구간과 바뀐 배우를 올립니다. 예매처·제작사 공지를 함께 확인하며, 기사·커뮤니티에서 발견한 정보는 원출처 확인 후 반영합니다.</p>
    ${data.notices.length ? noticeItems(data.notices, { split: true }) : '<p class="empty">아직 수집된 공지가 없습니다.</p>'}`;
}

async function renderShow(id, range = {}) {
  const currentPage = location.pathname + location.search;
  const s = data.shows.find(x => x.id === id);
  if (!s) { app.innerHTML = '<p class="empty">작품을 찾을 수 없습니다. <a href="/">목록으로</a></p>'; return; }
  // 빌드 페이지와 같은 제목: 캐스팅표가 있을 때만 캐스팅을 앞세운다.
  document.title = `${s.title} ${data.casting.get(id)?.to >= today() ? '캐스팅 스케줄·티켓 오픈' : '공연 일정·티켓 오픈·출연진'} | 뮤지컬 모아보기`;
  const rows = [
    ['기간', `${dot(s.from)} ~ ${s.openrun ? '오픈런' : dot(s.to)}`],
    ['공연장', venueName(s.venue) + (s.seats ? ` · ${s.seats.toLocaleString()}석` : '')],
    [s.id === 'PF301001' ? '출연진 (KOPIS 개요·회차별 표와 별도)' : '출연진', s.cast], ['공연 시간', s.times], ['가격', s.prices], ['러닝타임', s.runtime], ['관람 연령', admissionAge(s)], ['제작', s.producer],
  ].filter(r => r[1]);
  const naver = naverCastingUrl(s);
  const openings = data.openings.filter(o => o.mt20id === s.id);
  const discounts = activeDiscounts(data.discounts.filter(d => d.mt20id === s.id), today(), data.shows, Date.now());
  const notices = data.notices.filter(n => n.mt20id === s.id);
  const showEvents = activeSessionEvents(data.sessionEvents, s.id, today());

  app.innerHTML = `
    <a class="back" href="/">← 작품 목록</a>
    <section class="detail">
      ${poster(s, false, 'high')}
      <div>
        <h1>${esc(s.title)}</h1>
        ${favoriteButton(s)}
        <p class="note fav-message" role="status"></p>
        <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        <div class="links">
          ${s.links.filter(l => safeUrl(l.url)).map(l => `<a class="btn" href="${esc(vendorUrl(l.url))}" target="_blank" rel="noopener">${esc(l.name)} 예매</a>`).join('')}
        </div>
        ${isResident(s, data.casting.has(s.id)) ? '' : `<a class="link naver-link" href="${naver}" target="_blank" rel="noopener">네이버에서 캐스팅 일정 보기 ↗</a>`}
      ${officialCastingLinks(s.id,esc)}
      </div>
    </section>
    <section><div class="casting-heading"><h2>캐스팅 검색</h2>${showEvents.length ? `<a class="link" href="#session-events">이벤트 ${showEvents.length}건 보기 ↓</a>` : ''}</div><div id="casting"></div><div id="event-only"></div></section>
    ${renderSessionEvents(showEvents)}
    ${openings.length ? `<section><h2>티켓 오픈</h2>${openingItems(openings)}</section>` : ''}
    ${discounts.length ? `<section><h2>할인</h2>${discountItems(discounts)}</section>` : ''}
    ${notices.length ? `<section><h2>캐스팅 공지</h2>${noticeItems(notices, { level: 3 })}</section>` : ''}`;

  app.querySelector('[data-favorite]').addEventListener('click', () => {
    toggleFavorite(id); refreshFavoriteButton();
    app.querySelector('.fav-message').textContent = favoritesSaved ? '' : '이 브라우저에 저장하지 못했어요.';
  });
  const box = app.querySelector('#casting');
  const eventOnly = app.querySelector('#event-only');
  const renderAdditionalSessions = (rows=[]) => { eventOnly.innerHTML=renderEventOnlySessions(sessionEventMap(showEvents, rows, today()), rows, today()); };
  renderAdditionalSessions();
  // 표가 없거나 일부 구간만 있으면 네이버 캐스팅 일정으로 안내한다(긁어 오지 않고 링크만).
  if (!data.casting.has(id)) { box.innerHTML = castingGapHtml(s, castingGap(s, null, today()), esc) || '<p class="empty">아직 등록된 캐스팅 표가 없습니다.</p>'; return; }
  box.innerHTML = '<p class="empty">불러오는 중…</p>';
  const casting = await getJSON(`/data/casting/${data.casting.get(id)?.mt20id ?? id}.json`, null);
  if (!casting) { box.innerHTML = '<p class="empty">캐스팅 표를 불러오지 못했습니다.</p>'; return; }
  if (location.pathname + location.search === currentPage) {
    box.innerHTML = '';
    box.parentElement.querySelector(':scope > .casting-gap')?.remove();
    box.insertAdjacentHTML('beforebegin', castingGapHtml(s, castingGap(s, casting, today()), esc));
    mountCasting(box, casting, s, range, showEvents);
    renderAdditionalSessions(casting.shows);
  }
}

function renderOpenings() {
  const t = today();
  const list = data.openings.filter(o => o.at.slice(0, 10) >= t);
  app.innerHTML = `<div class="deal-heading"><h1>티켓 오픈 일정</h1><p>예매 시작 시각과 적용 공연기간을 확인하세요.</p></div>${list.length ? openingItems(list,{timeline:true}) : '<p class="empty">등록된 오픈 일정이 없습니다.</p>'}`;
}

function discountItems(list) {
  return `<ol class="discounts">${list.map(d => {
    const show = data.shows.find(s => s.id === d.mt20id);
    const rate = formatRate(d.rate);
    return `<li>
      <div class="rate">${rate ? esc(rate) : d.salePrice ? esc(d.salePrice) : ''}</div>
      <div class="what">
        <strong>${show ? `<a href="/show/${esc(show.id)}">${esc(show.title)}</a>` : esc(d.title)}</strong>
        <span>${esc(d.discountName)}</span>
        <span class="muted">${[d.vendor, d.seats, d.salePrice && rate ? d.salePrice : ''].filter(Boolean).map(esc).join(' · ')}</span>
        ${d.status === 'review_needed' ? '<em class="tag">확인 필요</em>' : ''}
        ${discountDetailFields(d, isPhone)}
      </div>
    </li>`;
  }).join('')}</ol>`;
}

const dealView = blankDiscountFilters();
let dealGeneration = 0;
function renderDiscounts() {
  app.innerHTML = discountControls(dealView,data.shows,data.discounts);
  const form=app.querySelector('.deal-filters');
  const setFilters=()=> {
    const fd=new FormData(form);
    for(const k of ['query','actor','date','region','budget','type','vendor','sort']) dealView[k]=String(fd.get(k)??'').trim();
    dealView.advanced=!!form.querySelector('.deal-advanced')?.open;
    const dateBox=form.querySelector('.deal-date-box'); if(dateBox)dateBox.dataset.empty=String(!dealView.date);
  };
  function renderResults(loading=false) {
    const context={today:today(),now:Date.now(),favorites,casting:data.casting,castingFiles:data.castingFiles,isPhone};
    const groups=groupDiscounts(data.discounts,data.shows,dealView,context);
    app.querySelector('#deal-summary').innerHTML=discountSummary(groups,dealView,loading);
    app.querySelector('#deal-results').innerHTML=discountCards(groups,context);
    form.querySelectorAll('[data-deal-chip]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dealChip===dealView.chip)));
  }
  async function apply() {
    setFilters(); const generation=++dealGeneration;
    renderResults(!!dealView.actor);
    if(dealView.actor){
      await loadActorSchedules();
      if(generation===dealGeneration && location.pathname.replace(/\/+$/,'')==='/discounts' && app.contains(form))renderResults();
    }
  }
  form.addEventListener('submit',e=>{e.preventDefault();apply();});
  form.addEventListener('change',e=>{if(e.target.matches('select,input[type="date"]'))apply();});
  form.querySelectorAll('[data-deal-chip]').forEach(b=>b.addEventListener('click',()=>{dealView.chip=b.dataset.dealChip;apply();}));
  form.querySelector('[data-deal-reset]').addEventListener('click',()=>{Object.assign(dealView,blankDiscountFilters());renderDiscounts();});
  form.querySelector('.deal-advanced').addEventListener('toggle',e=>{dealView.advanced=e.currentTarget.open;});
  renderResults();
}

const STATIC_PAGES = new Set(['/about', '/updates']);
const TITLES = { shows: '뮤지컬 모아보기 · 수도권 뮤지컬 캐스팅 스케줄·티켓 오픈', notices: '뮤지컬 캐스팅 공지 | 뮤지컬 모아보기', openings: '뮤지컬 티켓 오픈 일정 | 뮤지컬 모아보기', discounts: '뮤지컬 할인 | 뮤지컬 모아보기' };

const documentPath = location.pathname.replace(/\/+$/, '') || '/';
const documentWasEnded = Boolean(app.querySelector('[data-ended-show]'));

function route() {
  const basis = document.querySelector('#today-basis');
  const date = today();
  basis.dateTime = date;
  basis.textContent = `오늘 기준 ${dot(date)}`;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  // 소개 같은 글 페이지는 빌드 때 만든 HTML을 그대로 둔다. 뒤로가기로 돌아왔으면 다시 불러온다.
  if (STATIC_PAGES.has(path)) { if (!app.querySelector('[data-static-page]')) location.reload(); return; }
  const show = path.match(/^\/show\/(\w+)$/);
  if (show && app.querySelector(`[data-ended-show="${show[1]}"]`)) return;
  if (show && !data.aliases.has(show[1]) && !data.shows.some(s => s.id === show[1])) {
    // SPA 이동은 서버 HTML을 요청한다. 실제 404의 직접 방문은 다시 로드하지 않는다.
    if (path !== documentPath || documentWasEnded) location.reload();
    else if (!app.querySelector('[data-show-not-found]')) renderShow(show[1]);
    return;
  }
  const nav = { '/openings': 'openings', '/notices': 'notices', '/discounts': 'discounts' }[path] ?? 'shows';
  document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === nav));
  document.title = TITLES[nav];
  window.scrollTo(0, 0);
  if (show && data.aliases.has(show[1])) { history.replaceState(null, '', `/show/${data.aliases.get(show[1])}${location.search}`); return route(); }
  if (show) { const params = new URLSearchParams(location.search); renderShow(show[1], {from: params.get('from'), to: params.get('to'), actor: params.get('actor')}); }
  else if (path === '/openings') renderOpenings();
  else if (path === '/notices') renderNotices();
  else if (path === '/discounts') renderDiscounts();
  else renderList();
}

function refreshFavoriteButton() {
  const button = app.querySelector('[data-favorite]');
  const s = button && data.shows.find(x => x.id === button.dataset.favorite);
  if (!s) return;
  const on = favorites.has(s.id);
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', `${s.title} 즐겨찾기 ${on ? '해제' : '추가'}`);
  button.innerHTML = favoriteLabel(on);
}
// 다른 탭에서 바꾸거나, 열어 둔 탭으로 돌아왔을 때 목록을 맞춘다.
function refreshFavorites() {
  if (!syncFavorites(storage, favorites)) return;
  if (app.querySelector('.fav-tools')) renderList(); else if(app.querySelector('.deal-filters'))renderDiscounts(); else refreshFavoriteButton();
}
// 내보낸 링크(#fav=…)로 들어오면 주소에서 지우고 불러올지 묻는다.
function takeIncoming() {
  const ids = favoritesFromLink(location.hash);
  if (!location.hash.startsWith('#fav=')) return false;
  history.replaceState(null, '', '/');
  view.incoming = ids;
  view.favoriteMessage = ids.length ? '' : '즐겨찾기 링크를 읽지 못했어요.';
  return true;
}

// 예전 주소(#/show/PF…)로 들어와도 같은 화면을 실제 경로로 보여 준다.
if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));

// 사이트 안 링크는 새로고침 없이 화면만 바꾼다. 새 탭·외부 링크·파일은 브라우저에 맡긴다.
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download') || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search && url.hash === '#session-events') return;
  if (url.origin !== location.origin || /\.\w+$/.test(url.pathname) || STATIC_PAGES.has(url.pathname.replace(/\/+$/, ''))) return;
  e.preventDefault();
  if (url.pathname + url.search !== location.pathname + location.search) history.pushState(null, '', url.pathname + url.search);
  route();
});

try {
  await load();
  takeIncoming();
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', () => { if (takeIncoming()) route(); });
  window.addEventListener('storage', refreshFavorites);
  window.addEventListener('pageshow', refreshFavorites);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshFavorites(); });
  route();
  // 쿠키 사본이 없거나 30일이 지났으면 다시 발급받아 유효 기간을 늘린다.
  let last = 0; try { last = Number(storage.getItem(BACKUP_KEY)); } catch {}
  if (favorites.size && Date.now() - last > 30 * 864e5) backupFavorites();
} catch {
  if (!app.querySelector('[data-ended-show], [data-show-not-found]')) app.innerHTML = '<p class="empty">데이터를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>';
}


