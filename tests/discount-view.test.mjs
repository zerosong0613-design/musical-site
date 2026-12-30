import test from 'node:test';
import assert from 'node:assert/strict';
import {blankDiscountFilters,groupDiscounts,lowestPrice,discountType,salePhase,discountCards,discountControls,discountDetailFields} from '../src/discount-view.js';
import {mergeDiscounts,activeDiscounts} from '../src/discounts.js';
import {normalizeNotionDiscount,mergeNotionSnapshot} from '../scripts/import-notion-discounts.mjs';
const today='2026-12-28',now=Date.parse('2026-12-28T12:00:00+09:00');
const shows=[{id:'PF1',title:'테스트 뮤지컬 [서울]',venue:'대학로 극장',area:'서울특별시',from:'2026-12-01',to:'2027-02-01',cast:'김배우, 이배우'},{id:'PF2',title:'다른 작품',venue:'인천 극장',area:'인천광역시',from:'2026-12-01',to:'2027-02-01'}];
const base={id:'x-a',mt20id:'PF1',discountName:'타임세일',status:'verified',vendor:'타임티켓',rate:40,salePrice:'R석 54,000원 / S석 36,000원',saleFrom:'2026-12-28',saleTo:'2026-12-31',performanceFrom:'2027-01-12',performanceTo:'2027-01-24',seats:'R,S',url:'https://timeticket.co.kr/product/1'};
const d=[base,{...base,id:'x-b',discountName:'재관람 할인',salePrice:null,rate:50,performanceFrom:'2027-01-01',performanceTo:'2027-01-10'},{...base,id:'x-c',mt20id:'PF2',saleFrom:'2026-12-29'}];
const context={today,now,favorites:new Set(['PF1']),castingFiles:new Map([['PF1',{shows:[{date:'2027-01-14',time:'19:30',cast:['김배우']},{date:'2027-01-15',time:'19:30',cast:['이배우']}]}]])};
test('할인을 작품별로 묶고 조건부 대신 같은 할인에 연결된 확인 가격을 대표로 보인다',()=>{
 const groups=groupDiscounts(d,shows,{},context);assert.equal(groups.length,2);
 assert.equal(groups[0].show.id,'PF1');assert.equal(groups[0].offers.length,2);
 assert.equal(groups[0].offers[0].id,'x-a');assert.equal(lowestPrice(base),36000);
 assert.equal(lowestPrice(d[1]),null);assert.equal(discountType(d[1]),'재관람·증빙');
 const html=discountCards(groups,context);assert.match(html,/36,000원/);assert.match(html,/다른 할인 1건 비교/);assert.match(html,/적용 공연/);assert.doesNotMatch(html,/NaN/);
});
test('작품·극장 검색, 관람일, 예산 및 즐겨찾기 필터가 동시에 적용된다',()=>{
 const groups=groupDiscounts(d,shows,{query:'대학로',date:'2027-01-14',budget:'40000',chip:'favorite'},context);
 assert.equal(groups.length,1);assert.deepEqual(groups[0].offers.map(x=>x.id),['x-a']);
 assert.equal(groupDiscounts(d,shows,{budget:'30000'},context).length,0);
 assert.equal(groupDiscounts(d,shows,{type:'재관람·증빙'},context)[0].offers[0].id,'x-b');
 assert.equal(groupDiscounts(d,shows,{region:'인천'},context)[0].show.id,'PF2');
 assert.equal(groupDiscounts(d,shows,{chip:'upcoming'},context)[0].show.id,'PF2');
});
test('배우 회차가 확인되면 해당 관람일의 배우 조건을 정확히 적용한다',()=>{
 assert.equal(groupDiscounts(d,shows,{actor:'김배우',date:'2027-01-14'},context)[0].actorEvidence,'해당 기간 출연 확인');
 assert.equal(groupDiscounts(d,shows,{actor:'김배우',date:'2027-01-15'},context).length,0);
 assert.match(discountControls(blankDiscountFilters(),shows,d),/배우 이름 검색/);
});
test('판매 시간과 공연일은 구분한다. 실제 종료시각 및 지난 관람 구간을 숨김',()=>{
 assert.equal(salePhase({...base,saleFrom:'2026-12-28T15:00:00+09:00'},today,now),'upcoming');
 assert.equal(salePhase({...base,saleTo:'2026-12-28T10:00:00+09:00'},today,now),'expired');
 assert.equal(groupDiscounts([{...base,performanceTo:'2026-12-27'}],shows,{},context).length,0);
 assert.equal(groupDiscounts([{...base,performanceFrom:null}],shows,{date:'2027-01-14'},context).length,0);
});
test('할인율이 같아도 좌석과 조건이 다른 항목은 보존한다',()=>{
 const items=[base,{...base,id:'b',seats:'VIP',conditions:'증빙 필요'}];
 assert.equal(activeDiscounts(items,today,shows).length,2);
});
const row={'할인ID':'x-1','검수상태':'verified','KOPIS ID':'PF1','작품명':'작품','할인명':'특가','할인율/특가':'40% · R석 54,000원 / S석 36,000원','예매처':'타임티켓','공연기간':'2027-01-12 ~ 2027-01-24','원문/예매링크':'https://timeticket.co.kr/product/1','출처':'https://x.com/official/status/1','date:확인일:start':'2026-12-28 06:35:00Z'};
test('노션 필드의 KST 날짜와 좌석별 가격만 변환, 기존 자동수집행 중복 없음',()=>{
 const n=normalizeNotionDiscount(row);
 assert.equal(n.rate,'40%');assert.equal(n.salePrice,'R석 54,000원 / S석 36,000원');assert.equal(n.performanceTo,'2027-01-24');
 assert.equal(n.checkedAt,'2026-12-28T15:35:00.000+09:00');
 assert.equal(n.saleTo,undefined);
 assert.equal(mergeDiscounts([{...n,rate:30},{...base,id:'ticketlink-1'}],[n]).length,2);
 assert.equal(mergeDiscounts([{...n,rate:30}],[n])[0].rate,'40%');
});
test('누락·중복·빈 조회로 노션 스냅샷을 지우지 않고 검수대기는 숨긴다',()=>{
 const n=normalizeNotionDiscount(row);assert.throws(()=>mergeNotionSnapshot([], [n]));
 assert.throws(()=>mergeNotionSnapshot([row,row],[n]));
 const next=mergeNotionSnapshot([{...row,'할인ID':'x-2'}],[n]);assert.equal(next.length,2);
 const hold=mergeNotionSnapshot([{...row,'검수상태':'review_needed'}],[n]);
 assert.deepEqual(hold,[{id:'x-1',status:'review_needed'}]);
 assert.equal(activeDiscounts(mergeDiscounts([n],hold),today,shows).length,0);
});

test('모바일 날짜 선택은 그리드 안의 고정 래퍼와 빈 상태 안내를 사용한다',()=>{
 const empty=discountControls(blankDiscountFilters(),shows,d);
 assert.match(empty,/class="deal-date-box" data-empty="true"><input type="date" name="date"/);
 assert.match(empty,/class="deal-date-hint" aria-hidden="true">날짜 선택/);
 assert.match(discountControls({...blankDiscountFilters(),date:'2027-01-15'},shows,d),/class="deal-date-box" data-empty="false"><input type="date" name="date" aria-label="관람일" value="2027-01-15"/);
});

test('공식 휴연·제외일만 관람일 할인 검색에서 제외한다',()=>{
 const item={...base,excludedDates:['2027-01-18']};
 const get=date=>groupDiscounts([item],shows,{date,budget:'50000'},context);
 assert.equal(get('2027-01-15').length,1);
 assert.equal(get('2027-01-18').length,0);
 assert.equal(get('2027-01-25').length,0);
 assert.equal(get('2027-01-20').length,1); // 불완전한 캐스팅표를 휴연으로 추측하지 않음
});

test('노션 구형 필드는 새 필드가 비어 있을 때만 안전하게 보완한다',()=>{
 const legacy={...row,'할인율/특가':'','할인율':'45%','이용 조건·증빙':'1인 2매','좌석별 할인가격':'S석 36,000원','공식 원문 URL':'https://x.com/official/status/2','실제 예매 URL':'https://timeticket.co.kr/product/2','제외 회차':'특별 회차 제외'};
 const item=normalizeNotionDiscount(legacy);
 assert.deepEqual([item.rate,item.conditions,item.salePrice,item.sourceUrl,item.bookingUrl,item.sessionLimit],['45%','1인 2매','S석 36,000원','https://x.com/official/status/2','https://timeticket.co.kr/product/2','특별 회차 제외']);
 const newer=normalizeNotionDiscount({...legacy,'할인율/특가':'25%','적용 조건':'1인 4매','좌석별 가격':'R석 50,000원','공식 원문 링크':'https://x.com/official/status/3','예매 링크':'https://timeticket.co.kr/product/3','회차 제한':'평일만'});
 assert.deepEqual([newer.rate,newer.conditions,newer.salePrice,newer.sourceUrl,newer.bookingUrl,newer.sessionLimit],['25%','1인 4매','R석 50,000원','https://x.com/official/status/3','https://timeticket.co.kr/product/3','평일만']);
});


test('상세 할인은 원문 조건·회차·판매 시각과 안전한 분리 링크를 표시한다',()=>{
 const item={...base,saleTo:'2026-12-28T05:00:00Z',conditions:'<시야제한석 제외> & ID당 2매',sessionLimit:'1/14·15 각 20:00',bookingUrl:'https://www.ticketlink.co.kr/product/66746',sourceUrl:'https://facility.ticketlink.co.kr/help/notice/66860',url:'https://www.ticketlink.co.kr/product/66746',additionalSourceUrls:['https://x.com/official/status/1','javascript:alert(1)']};
 const html=discountDetailFields(item);
 assert.match(html,/2026\.12\.28 14:00/);
 assert.match(html,/&lt;시야제한석 제외&gt; &amp; ID당 2매/);
 assert.match(html,/1\/14·15 각 20:00/);
 assert.match(html,/예매처 확인/);assert.match(html,/공식 원문/);assert.match(html,/추가 공식 원문/);
 assert.equal((html.match(/product\/66746/g)||[]).length,1);
 assert.doesNotMatch(html,/javascript:|<시야제한석/);
});
test('정확한 마감시각 전후에 비교와 상세가 일치하고 날짜만 있는 할인은 유지한다',()=>{
 const entry={...base,saleTo:'2026-12-28T14:00:00+09:00'};
 const before=Date.parse('2026-12-28T13:59:00+09:00'),after=Date.parse('2026-12-28T14:01:00+09:00');
 assert.equal(activeDiscounts([entry],today,shows,before).length,1);
 assert.equal(activeDiscounts([entry],today,shows,after).length,0);
 assert.equal(groupDiscounts([entry],shows,{}, {...context,now:before}).length,1);
 assert.equal(groupDiscounts([entry],shows,{}, {...context,now:after}).length,0);
 assert.equal(activeDiscounts([{...entry,saleTo:today}],today,shows,after).length,1);
});
