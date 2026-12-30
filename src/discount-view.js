import { activeDiscounts, formatRate } from './discounts.js?v=20261230-1';
import { sourceLinkLabel } from './source-content.js';
import { matchesTitleVenue } from './show-search.js';
import { sameActor, actorMatch } from './actor-search.js';
import { castingLink, mobileVendorUrl } from './announcement-links.js';
import { venueName } from './venue.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe = v => /^https?:\/\//i.test(v ?? '') ? v : '';
const normalize = v => String(v ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const iso = v => /^\d{4}-\d{2}-\d{2}/.test(v ?? '') ? String(v).slice(0,10) : '';
const day = v => iso(v).replaceAll('-','.');
const money = x => Number(x).toLocaleString('ko-KR')+'원';
const dateOffset = (d,n) => new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
export const blankDiscountFilters = () => ({query:'',actor:'',date:'',region:'',budget:'',type:'',vendor:'',chip:'all',sort:'deadline',advanced:false});

export function discountType(d) {
  if (d.discountType) return d.discountType;
  const name=String(d.discountName ?? '');
  if (/재관람|소지자|복지|장애|국가유공|학생|청소년|경로|군인|수험|증빙|동반|단체|후원|패키지|\d인/.test(name)) return '재관람·증빙';
  if (/회원|멤버십|선예매|토핑|쿠폰|카드|포인트|구매자|예매자/.test(name)) return '회원·선예매';
  if (/조기\s*예매|얼리버드/.test(name)) return '조기예매';
  if (/마티네|평일|주말/.test(name)) return '마티네';
  if (/특가|타임\s*세일|이벤트|기념|프리뷰|할인권/.test(name)) return '특가·타임세일';
  return '기타·확인필요';
}
export const restricted = d => ['재관람·증빙','회원·선예매'].includes(discountType(d));
// 가격은 원문에 적힌 금액만 추출. 할인율로 정가를 계산하지 않는다.
export function lowestPrice(d) {
  const prices = String(d.salePrice ?? '').match(/\d[\d,]*\s*원/g)?.map(s=>Number(s.replace(/[^\d]/g,''))).filter(n=>n>0) ?? [];
  return prices.length ? Math.min(...prices) : null;
}
function singleRate(d) {
  const r=String(formatRate(d.rate)).match(/^\s*(\d+(?:\.\d+)?)%\s*$/);
  return r ? Number(r[1]) : null; // 복수 비율은 조건별 값이므로 대표 할인율로 정렬하지 않음
}
export function salePhase(d,today,now=Date.now()) {
  const from=iso(d.saleFrom),to=iso(d.saleTo);
  const precise = v => typeof v==='string' && /T\d{2}:\d{2}/.test(v) && Number.isFinite(Date.parse(v));
  if (to && (to<today || precise(d.saleTo)&&Date.parse(d.saleTo)<now)) return 'expired';
  if (from && (from>today || precise(d.saleFrom)&&Date.parse(d.saleFrom)>now)) return 'upcoming';
  if (to && to<=dateOffset(today,3)) return 'ending';
  return from ? 'announced' : 'unknown';
}
function dateTime(v) {
  if (!iso(v)) return '';
  const match=String(v).match(/T(\d{2}:\d{2})/);
  if(match && /(?:Z|[+-]\d{2}:?\d{2})$/.test(v) && Number.isFinite(Date.parse(v))) {
    const kst=new Date(Date.parse(v)+9*3600e3).toISOString();
    return day(kst)+' '+kst.slice(11,16);
  }
  return day(v)+(match?' '+match[1]:'');
}
function period(from,to) {
  return from&&to ? dateTime(from)+' ~ '+dateTime(to) : from ? dateTime(from)+'부터' : to ? dateTime(to)+'까지' : '미확인';
}
function regionOf(s) { return String(s?.area??'').replace('특별시','').replace('광역시','').replace('도','') || '미확인'; }
export function discountRegions(shows) { return [...new Set(shows.map(regionOf).filter(v=>v!=='미확인'))].sort((a,b)=>a.localeCompare(b,'ko')); }
export function discountVendors(discounts) { return [...new Set(discounts.map(d=>d.vendor).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko')); }

function actorEvidence(show,casting,d,actor,date,today,now) {
  if (!actor) return '';
  const low=date || [today,iso(d.performanceFrom),show.from].filter(Boolean).sort().at(-1);
  const high=date || [iso(d.performanceTo),show.to].filter(Boolean).sort()[0];
  const rows=(casting?.shows??[]).filter(r=>r.date>=low&&(!high||r.date<=high)&&Date.parse(r.date+'T'+r.time+':00+09:00')>=now);
  if (rows.some(r=>r.cast.some(n=>sameActor(n,actor)))) return '해당 기간 출연 확인';
  if (date && rows.length) return null;
  const evidence=actorMatch(show,casting,actor,now);
  if (!evidence.matched) return null;
  return '출연작 · 할인 적용 회차 확인 필요';
}
function offerRank(d,today,now) {
  const phase=salePhase(d,today,now);
  return [phase==='upcoming'?1:0, restricted(d)?1:0, lowestPrice(d)===null?1:0, iso(d.saleTo)||'9999-99-99', -(singleRate(d)??0)];
}
function compareArr(a,b) { for(let i=0;i<a.length;i++) { if(a[i]===b[i])continue;return typeof a[i]==='string'?a[i].localeCompare(b[i]):a[i]-b[i]; }return 0; }
export function groupDiscounts(discounts,shows,filters={},context={}) {
  const f={...blankDiscountFilters(),...filters};
  const today=context.today??new Date(Date.now()+9*3600e3).toISOString().slice(0,10),now=context.now??Date.now();
  const byId=new Map(shows.map(s=>[s.id,s])),groups=new Map(),favorites=context.favorites??new Set();
  const q=normalize(f.query);
  for (const d of activeDiscounts(discounts,today,shows,now)) {
    const show=byId.get(d.mt20id), phase=salePhase(d,today,now);
    if (!show || show.to<today || iso(d.performanceTo)&&iso(d.performanceTo)<today || phase==='expired' || show.child==='Y'||show.excluded===true)continue;
    if (q && !matchesTitleVenue(show,f.query) && ![d.title,d.discountName,d.vendor,show.area].some(x=>normalize(x).includes(q)))continue;
    if (f.region&&regionOf(show)!==f.region)continue;
    if (f.vendor&&d.vendor!==f.vendor)continue;
    if (f.type&&discountType(d)!==f.type)continue;
    if (f.budget&&(lowestPrice(d)===null||lowestPrice(d)>Number(f.budget)))continue;
    if (f.date&&d.excludedDates?.includes(f.date))continue;
    if (f.date&&(!iso(d.performanceFrom)||!iso(d.performanceTo)||f.date<iso(d.performanceFrom)||f.date>iso(d.performanceTo)||f.date<show.from||f.date>show.to))continue;
    if (f.chip==='ending'&&phase!=='ending')continue;
    if (f.chip==='upcoming'&&phase!=='upcoming')continue;
    if (f.chip==='recent'&&(!iso(d.saleFrom)||iso(d.saleFrom)<dateOffset(today,-2)||iso(d.saleFrom)>today))continue;
    if (f.chip==='favorite'&&!favorites.has(show.id))continue;
    const actor=actorEvidence(show,context.castingFiles?.get?.(show.id),d,f.actor,f.date,today,now);
    if (actor===null)continue;
    if (!groups.has(show.id))groups.set(show.id,{show,offers:[],actorEvidence:actor});
    const g=groups.get(show.id);
    g.offers.push(d);
    if(actor==='해당 기간 출연 확인')g.actorEvidence=actor;
  }
  const sortOffers=(a,b)=>compareArr(offerRank(a,today,now),offerRank(b,today,now));
  const items=[...groups.values()].map(g=>{
    g.offers.sort(sortOffers);
    if(f.sort==='price')g.offers.sort((a,b)=>(lowestPrice(a)??Infinity)-(lowestPrice(b)??Infinity)||sortOffers(a,b));
    if(f.sort==='rate')g.offers.sort((a,b)=>(singleRate(b)??-1)-(singleRate(a)??-1)||sortOffers(a,b));
    return g;
  });
  return items.sort((a,b)=> {
    if(f.sort==='price')return (lowestPrice(a.offers[0])??Infinity)-(lowestPrice(b.offers[0])??Infinity)||a.show.title.localeCompare(b.show.title,'ko');
    if(f.sort==='rate')return (singleRate(b.offers[0])??-1)-(singleRate(a.offers[0])??-1)||a.show.title.localeCompare(b.show.title,'ko');
    if(f.sort==='name')return a.show.title.localeCompare(b.show.title,'ko');
    const end=g=>g.offers.filter(d=>salePhase(d,today,now)!=='upcoming').map(d=>iso(d.saleTo)).filter(Boolean).sort()[0]||'9999-99-99';
    return end(a).localeCompare(end(b))||sortOffers(a.offers[0],b.offers[0])||a.show.title.localeCompare(b.show.title,'ko');
  });
}

const phases={ending:'마감 임박',upcoming:'예매 예정',announced:'판매시작 공지',unknown:'판매기간 확인'};
const types=['특가·타임세일','조기예매','마티네','재관람·증빙','회원·선예매','일반','기타·확인필요'];
const chips=[['all','전체'],['ending','마감 임박'],['recent','최근 시작'],['upcoming','예매 예정'],['favorite','즐겨찾기']];
const select=(name,label,values,selected)=>`<label>${esc(label)}<select name="${name}">${values.map(v=>{const [value,text]=Array.isArray(v)?v:[v,v];return `<option value="${esc(value)}"${value===selected?' selected':''}>${esc(text)}</option>`}).join('')}</select></label>`;
export function discountControls(filters,shows,discounts,summary='') {
  const f={...blankDiscountFilters(),...filters};
  return `<div class="deal-heading"><h1>뮤지컬 할인 비교</h1><p>보고 싶은 공연의 할인과 관람 조건을 한곳에서 비교하세요.</p></div>
  <form class="deal-filters" aria-label="할인 검색 및 필터">
    <div class="deal-search"><input type="search" name="query" aria-label="작품명 또는 공연장 검색" placeholder="작품명·공연장 검색" value="${esc(f.query)}" maxlength="100"><button class="btn deal-primary" type="submit">검색</button></div>
    <div class="deal-tabs" aria-label="빠른 할인 필터">${chips.map(([v,n])=>`<button type="button" data-deal-chip="${v}" aria-pressed="${f.chip===v}">${n}</button>`).join('')}</div>
    <div class="deal-filter-grid">
      <label class="deal-date-label">관람일<span class="deal-date-box" data-empty="${!f.date}"><input type="date" name="date" aria-label="관람일" value="${esc(f.date)}"><span class="deal-date-hint" aria-hidden="true">날짜 선택</span></span></label>
      ${select('region','지역',[['','전체 지역'],...discountRegions(shows)],f.region)}
      ${select('budget','예산',[['','제한 없음'],['30000','3만원 이하'],['50000','5만원 이하'],['80000','8만원 이하'],['100000','10만원 이하']],f.budget)}
      ${select('type','할인 유형',[['','전체 유형'],...types],f.type)}
    </div>
    <details class="deal-advanced"${f.advanced||f.actor||f.vendor?' open':''}><summary>배우·예매처로 더 좁히기</summary>
      <div class="deal-more-grid"><label>배우<input type="search" name="actor" placeholder="배우 이름 검색" value="${esc(f.actor)}" maxlength="80"></label>${select('vendor','예매처',[['','전체 예매처'],...discountVendors(discounts)],f.vendor)}</div>
    </details>
    <div class="deal-options">${select('sort','정렬',[['deadline','마감 가까운 순'],['price','알려진 가격 낮은 순'],['rate','확인된 단일 할인율 높은 순'],['name','작품명 순']],f.sort)}<button type="button" class="btn deal-reset" data-deal-reset>초기화</button></div>
  </form>
  <div class="deal-result-bar" role="status" aria-live="polite" id="deal-summary">${summary}</div>
  <div id="deal-results"></div>
  <p class="note deal-footnote">공식 공지에서 확인한 조건이며 잔여석·실시간 가격은 예매처에서 다시 확인하세요. 판매일과 적용 공연일은 다릅니다.</p>`;
}
export function discountSummary(groups,filters={},loading=false) {
  const n=groups.reduce((c,g)=>c+g.offers.length,0),f=filters;
  return `<strong>${groups.length}편</strong> <span>할인 ${n}건</span>${loading?' <span>배우 일정 확인 중…</span>':''}${f.date?'<small>적용 공연일이 확인된 할인만 표시</small>':''}${f.budget?'<small>실제 할인가가 확인된 할인만 표시</small>':''}${f.actor?'<small>출연작 기준이며 좌석·확정 할인 회차는 원문에서 확인</small>':''}`;
}
function offerLinks(d,show,context) {
  const book=safe(d.bookingUrl||d.url),source=safe(d.sourceUrl||(/^https?:\/\//.test(d.source??'')?d.source:'')), cast=castingLink(d,context.casting??new Map());
  const ext=(u,label,cls='')=>`<a class="${cls||'deal-link'}" href="${esc(mobileVendorUrl(u,context.isPhone))}" target="_blank" rel="noopener">${label}</a>`;
  const extra=[...new Set((d.additionalSourceUrls??[]).map(safe).filter(u=>u&&u!==book&&u!==source))];
  return `<div class="deal-actions">${book?ext(book,'예매처 확인','btn deal-primary'):''}${source&&source!==book?ext(source,'공식 원문'):''}${extra.map(u=>ext(u,'추가 공식 원문')).join('')}${cast?`<a class="deal-link" href="${esc(cast)}">캐스팅 보기</a>`:''}</div>`;
}
// 작품 상세에서도 비교 화면과 같은 기간·조건·공식 링크를 표시한다.
export function discountDetailFields(d, isPhone = false) {
  const sale = d.saleFrom || d.saleTo ? period(d.saleFrom,d.saleTo) : '';
  const perf = d.performanceFrom || d.performanceTo ? period(d.performanceFrom,d.performanceTo) : '';
  const book = safe(d.bookingUrl);
  const source = safe(d.sourceUrl) || (safe(d.source) ? d.source : '');
  const legacy = safe(d.url);
  const extra = [...new Set((d.additionalSourceUrls ?? []).map(safe).filter(u=>u&&u!==book&&u!==source&&u!==legacy))];
  const link = (url,label) => `<a class="link" href="${esc(mobileVendorUrl(url,isPhone))}" target="_blank" rel="noopener">${label}</a>`;
  const links = [book && link(book,'예매처 확인'), source && source!==book && link(source,'공식 원문'), legacy && legacy!==source && legacy!==book && link(legacy,sourceLinkLabel(legacy)), ...extra.map(u=>link(u,'추가 공식 원문'))].filter(Boolean);
  return `${sale ? `<span class="excerpt">판매 ${esc(sale)}</span>` : ''}${perf ? `<span class="excerpt">적용 공연 ${esc(perf)}</span>` : ''}${[d.conditions,d.sessionLimit].filter(Boolean).map(v=>`<span class="excerpt">${esc(v)}</span>`).join('')}${links.join(' ')}`;
}
function offerBlock(d,show,context,featured=false) {
  const today=context.today, now=context.now, phase=salePhase(d,today,now), rate=formatRate(d.rate), price=lowestPrice(d);
  const conditions=[d.conditions,d.sessionLimit].filter(Boolean);
  return `<div class="deal-offer${featured?' deal-featured':''}">
    <div class="deal-offer-meta"><span class="deal-state deal-state-${phase}">${esc(phases[phase]??'원문 확인')}</span> <span class="deal-type${restricted(d)?' restricted':''}">${esc(discountType(d))}</span></div>
    <div class="deal-offer-name">${esc(d.discountName)}</div>
    <div class="deal-price">${rate?`<strong class="deal-rate">${esc(rate)}</strong>`:''}${price!==null?`<strong>${money(price)}<small>부터</small></strong>`:'<span class="muted">가격 원문 확인</span>'}</div>
    <div class="deal-vendor">${esc(d.vendor||'예매처 원문 확인')}${d.seats?' · '+esc(d.seats):''}</div>
    ${d.salePrice?`<div class="deal-seat-prices">${esc(d.salePrice)}</div>`:''}
    <dl class="deal-dates"><dt>예매 기간</dt><dd>${esc(period(d.saleFrom,d.saleTo))}</dd><dt>적용 공연</dt><dd>${esc(period(d.performanceFrom,d.performanceTo))}</dd></dl>
    ${conditions.length?`<p class="deal-conditions">${conditions.map(esc).join('<br>')}</p>`:`<p class="deal-conditions">${restricted(d)?'할인 자격·증빙은 원문에서 확인':'세부 적용 조건은 원문에서 확인'}</p>`}
    ${offerLinks(d,show,context)}
    ${d.checkedAt?`<small class="deal-checked">확인 ${day(d.checkedAt)}</small>`:''}
  </div>`;
}
export function discountCards(groups,context) {
  if (!groups.length) return '<p class="deal-empty">조건에 맞는 할인 정보를 찾지 못했어요. 날짜·예산·검색어를 바꿔 보세요.</p>';
  return `<div class="deal-grid">${groups.map(({show,offers,actorEvidence})=>`<article class="deal-card" data-deal-show="${esc(show.id)}">
    <a class="deal-show" href="/show/${esc(show.id)}">${safe(show.poster)?`<img src="${esc(show.poster)}" alt="" loading="lazy">`:`<span class="deal-poster-fallback">${esc(String(show.title??'').slice(0,1))}</span>`}
      <div><h2>${esc(show.title)}</h2><p>${esc(venueName(show.venue)||regionOf(show))}</p><span class="deal-count">할인 ${offers.length}건</span>${actorEvidence?`<div class="deal-actor">${esc(actorEvidence)}</div>`:''}</div></a>
    ${offerBlock(offers[0],show,context,true)}
    ${offers.length>1?`<details class="deal-compare"><summary>다른 할인 ${offers.length-1}건 비교</summary><div class="deal-other">${offers.slice(1).map(d=>offerBlock(d,show,context)).join('')}</div></details>`:''}
  </article>`).join('')}</div>`;
}
