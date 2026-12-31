import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeDiscounts, activeDiscounts, isActiveDiscount, isXDiscount, formatRate } from '../src/discounts.js';
import {
  extractDiscounts, matchDiscountShow, plausibleDiscount, preserveFailedNoticeDiscounts, vendorCollectionStatus,
} from '../scripts/lib/discounts.mjs';

test('수동 할인 항목이 같은 id의 자동 항목을 덮어쓴다', () => {
  const auto = [{ id: 'ticketlink-1-조기예매', discountName: '자동', saleTo: '2027-01-04', title: '가' }];
  const manual = [{ id: 'ticketlink-1-조기예매', discountName: '수동 확인', saleTo: '2027-01-04', title: '가' }];
  assert.equal(mergeDiscounts(auto, manual)[0].discountName, '수동 확인');
});

test('saleTo가 지난 할인은 한국 날짜 기준으로 숨긴다', () => {
  const list = [
    { id: 'a', mt20id: 'PF1', status: 'verified', saleTo: '2026-12-27' },
    { id: 'b', mt20id: 'PF1', status: 'verified', saleTo: '2026-12-28' },
    { id: 'c', mt20id: 'PF1', status: 'verified' },
  ];
  assert.equal(isActiveDiscount(list[0], '2026-12-28'), false);
  assert.deepEqual(activeDiscounts(list, '2026-12-28').map(d => d.id), ['b', 'c']);
});

test('X 출처 항목은 공지 수집 대상으로 보지 않는다', () => {
  assert.equal(isXDiscount({ id: 'x-1', source: 'https://x.com/HJCULTURE/status/1' }), true);
  assert.equal(isXDiscount({ id: 'ticketlink-1', source: '티켓링크', vendor: '티켓링크' }), false);
});

test('공지 본문에서 할인명·할인율·판매기간만 읽고 없는 값은 비운다', () => {
  const items = extractDiscounts(`티켓 오픈일 : 2026년 12월 29일 할인정보 - 3차 조기예매 할인(20%) : 1/26(화) -2/14(일) 회차를 12/29(화) - 1/4(월) 기간 내 예매 시 적용(1인 4매) - 재관람 할인(30%) : 실물 유료 티켓 소지자 공연내용`);
  assert.equal(items[0].discountName, '3차 조기예매 할인');
  assert.equal(items[0].rate, '20%');
  assert.equal(items[0].saleFrom, '2026-12-29');
  assert.equal(items[0].saleTo, '2027-01-04');
  assert.equal(items[0].performanceFrom, '2027-01-26');
  assert.equal(items[0].performanceTo, '2027-02-14');
  assert.equal(items[1].discountName, '재관람 할인');
  assert.equal(items[1].saleTo, undefined);
});

test('같은 제목의 서울·인천 공연은 지역이 없으면 잇지 않는다', () => {
  const shows = [
    { id: 'PF300974', title: '두 도시 이야기 [서울]', venue: '광림아트센터 (BBCH홀)', area: '서울특별시' },
    { id: 'PF309359', title: '두 도시 이야기 [인천]', venue: '인천문화예술회관 (대공연장)', area: '인천광역시' },
  ];
  assert.equal(matchDiscountShow('뮤지컬 두 도시 이야기 티켓오픈', shows).show, null);
  assert.equal(matchDiscountShow('뮤지컬 두 도시 이야기 티켓오픈', shows).status, 'review_needed');
  assert.equal(matchDiscountShow('뮤지컬 <두 도시 이야기> 5차 티켓오픈 공연장소 광림아트센터 BBCH홀', shows).show.id, 'PF300974');
  assert.equal(matchDiscountShow('뮤지컬 두 도시 이야기 인천 티켓오픈 인천문화예술회관', shows).show.id, 'PF309359');
});

test('상품 상세 가격 할인정보 문구는 할인 목록 필터에 쓰지 않는다', () => {
  const excerpt = '상품상세 가격 할인정보 취소 및 환불규정';
  assert.equal(/상품상세|가격 할인정보|취소 및 환불규정/.test(excerpt), true);
  const discounts = [{ id: 'x-1', discountName: '타임세일', excerpt }];
  assert.equal(activeDiscounts([{ ...discounts[0], status: 'verified', mt20id: 'PF1' }], '2026-12-28').length, 1);
});

test('확인이 필요한 할인과 같은 작품의 반복 항목은 목록에서 숨긴다', () => {
  const list = [
    { id: 'a', mt20id: 'PF1', discountName: '재관람 할인', vendor: '예스24', rate: '20%', status: 'verified' },
    { id: 'b', mt20id: 'PF1', discountName: '재관람 할인', vendor: '예스24', rate: '20%', status: 'verified' },
    { id: 'c', mt20id: null, discountName: '조기예매 할인', vendor: '티켓링크', status: 'review_needed' },
  ];
  assert.deepEqual(activeDiscounts(list, '2026-12-28').map(d => d.id), ['a']);
});

test('상품 상세에서 읽힌 취소·적립 문구는 할인으로 저장하지 않는다', () => {
  assert.equal(plausibleDiscount({ discountName: '3차 조기예매 할인', rate: '20%' }), true);
  assert.equal(plausibleDiscount({ discountName: '>1. <!-- -> 적립 <hr class="mb-20 mt-24 h-' }), false);
  assert.equal(plausibleDiscount({ discountName: '이용안내 취소 및 환불규정 장소 리뷰' }), false);
});

test('12월 오픈 공지의 10월 판매일은 다음 해로 넘기지 않는다', () => {
  const items = extractDiscounts('티켓 오픈일 : 2026년 12월 1일 할인정보 - 프리뷰 할인 40% : 10/6(화) ~ 10/13(화) 예매 시 적용 공연내용');
  assert.equal(items[0].saleFrom, '2026-10-06');
  assert.equal(items[0].saleTo, '2026-10-13');
});

test('숫자 할인율은 퍼센트 기호를 붙여 보여 준다', () => {
  assert.equal(formatRate(25), '25%');
  assert.equal(formatRate('20%'), '20%');
  assert.equal(formatRate(null), '');
});

// 자동 수집이 갱신하는 data/discounts.json의 건수를 고정하면 새 회차 공지가
// 정상 추가될 때도 전체 갱신이 막힌다. 고정 예제로 기간별 보존 동작을 검증한다.
test('앨런 튜링 25% 조기예매는 새 공연 구간이 추가되어도 모두 남긴다', () => {
  const base = { mt20id: 'PF304068', discountName: '조기예매 할인',
    vendor: '예스24', rate: '25%', status: 'verified' };
  const initial = [
    { ...base, id: 'yes24-18838-조기예매할인', performanceFrom: '2026-12-22', performanceTo: '2027-01-03' },
    { ...base, id: 'yes24-18935-조기예매할인', performanceFrom: '2027-01-05', performanceTo: '2027-01-24' },
  ];
  const added = { ...base, id: 'fixture-third-round', performanceFrom: '2027-01-26', performanceTo: '2027-02-09' };
  assert.deepEqual(activeDiscounts(mergeDiscounts(initial, []), '2026-12-28').map(d => d.id).sort(),
    initial.map(d => d.id).sort());
  const merged = mergeDiscounts([...initial, added], []);
  assert.deepEqual(activeDiscounts(merged, '2026-12-28').map(d => d.id).sort(),
    [...initial, added].map(d => d.id).sort());
  assert.deepEqual(activeDiscounts(merged, '2027-01-25').map(d => d.id), [added.id]);
});

test('적용 공연 기간이 다른 같은 할인명·할인율은 목록에서 합치지 않는다', () => {
  const list = [
    { id: 'yes24-18838-조기예매할인', mt20id: 'PF304068', discountName: '조기예매 할인', vendor: '예스24', rate: '25%', status: 'verified', performanceFrom: '2026-12-22', performanceTo: '2027-01-03' },
    { id: 'yes24-18935-조기예매할인', mt20id: 'PF304068', discountName: '조기예매 할인', vendor: '예스24', rate: '25%', status: 'verified', performanceFrom: '2027-01-05', performanceTo: '2027-01-24' },
  ];
  assert.deepEqual(activeDiscounts(list, '2026-12-28').map(d => d.id), ['yes24-18838-조기예매할인', 'yes24-18935-조기예매할인']);
});

test('saleTo가 없는 식스 할인은 적용 공연이 끝난 다음 날 숨긴다', () => {
  const six = {
    id: 'x-2137375484988231694', mt20id: 'PF302744', discountName: '타임티켓 비지정석 특가',
    vendor: '타임티켓', rate: 40, status: 'verified', saleTo: null,
    performanceFrom: '2027-01-12', performanceTo: '2027-01-24',
  };
  assert.equal(isActiveDiscount(six, '2027-01-24'), true);
  assert.equal(isActiveDiscount(six, '2027-01-25'), false);
  assert.deepEqual(activeDiscounts([six], '2027-01-24').map(d => d.id), ['x-2137375484988231694']);
  assert.deepEqual(activeDiscounts([six], '2027-01-25').map(d => d.id), []);
});

test('saleTo와 performanceTo가 없으면 작품 종료일로 숨기고 saleTo는 지어내지 않는다', () => {
  const item = { id: 'yes24-19042-재관람할인', mt20id: 'PF302744', discountName: '재관람 할인', vendor: '예스24', rate: '20%', status: 'verified' };
  const shows = [{ id: 'PF302744', to: '2027-03-01' }];
  assert.equal(item.saleTo, undefined);
  assert.equal(isActiveDiscount(item, '2027-03-01', shows[0]), true);
  assert.equal(isActiveDiscount(item, '2027-03-02', shows[0]), false);
  assert.deepEqual(activeDiscounts([item], '2027-03-02', shows).map(d => d.id), []);
  assert.equal(item.saleTo, undefined);
});

test('saleTo가 있으면 적용 공연 종료일보다 saleTo를 우선한다', () => {
  const item = { id: 'a', mt20id: 'PF1', status: 'verified', saleTo: '2027-01-31', performanceTo: '2027-01-24' };
  assert.equal(isActiveDiscount(item, '2027-01-25'), true);
  assert.equal(isActiveDiscount(item, '2027-02-01'), false);
});

test('개별 공지 조회가 실패하면 이전 할인을 남기고 부분 실패로 기록한다', () => {
  const previous = [
    { id: 'yes24-18935-조기예매할인', vendor: '예스24', source: '예스24', discountName: '조기예매 할인', url: 'https://ticket.yes24.com/New/Notice/NoticeMain.aspx#id=18935' },
    { id: 'yes24-18838-조기예매할인', vendor: '예스24', source: '예스24', discountName: '조기예매 할인', url: 'https://ticket.yes24.com/New/Notice/NoticeMain.aspx#id=18838' },
    { id: 'x-2137352844298928339', vendor: '예스24, 놀티켓, 네이버', source: 'https://x.com/HJCULTURE/status/2137352844298928339', discountName: '신년이 오면 모든 게 제로' },
  ];
  const collected = [previous[1]];
  const failedNotices = [{ noticeId: 'yes24-18935', url: 'https://ticket.yes24.com/New/Notice/NoticeMain.aspx#id=18935' }];
  const restored = preserveFailedNoticeDiscounts(previous.filter(d => !isXDiscount(d)), collected, failedNotices);
  assert.deepEqual(restored.map(d => d.id), ['yes24-18935-조기예매할인']);
  assert.equal(vendorCollectionStatus({ noticeFailures: 1 }), 'partial');
  assert.equal(vendorCollectionStatus({ blockedNotices: 1 }), 'partial');
  assert.equal(vendorCollectionStatus({}), 'success');
  assert.equal(vendorCollectionStatus({ vendorFailed: true }), 'failed');
});

test('할인기간 라벨과 점으로 표시된 날짜는 다음 공연기간에 유실되지 않는다', () => {
 for (const [body, saleFrom,saleTo,performanceFrom,performanceTo] of [
  ['티켓 오픈일 : 2026년 11월 19일 할인정보 - 조기예매 할인 25% (할인기간 : 11.19(목) ~ 11.29(일), 공연기간 2026.12.22(화) ~ 2027.01.03 (일), 1인 4매)','2026-11-19','2026-11-29','2026-12-22','2027-01-03'],
  ['티켓 오픈일 : 2026년 12월 8일 할인정보 - 조기예매 할인 25% (할인기간 : 12.8(화) ~ 12.20(일), 공연기간 2027.1.5(화) ~ 2027.1.24 (일), 1인 4매)','2026-12-08','2026-12-20','2027-01-05','2027-01-24']
 ]) {
  const [item]=extractDiscounts(body);
  assert.deepEqual([item.saleFrom,item.saleTo,item.performanceFrom,item.performanceTo],[saleFrom,saleTo,performanceFrom,performanceTo]);
  assert.equal(isActiveDiscount(item,'2026-12-29'),false);
 }
});

test('검증된 원본 ID 별칭만 공개 중복 제거하고 다른 혜택은 남긴다',()=>{
 const base={mt20id:'PF1',rate:'40%',vendor:'티켓링크',status:'verified',discountName:'피처링 할인'};
 const raw=[{...base,id:'ticketlink-1'}, {...base,id:'other',performanceFrom:'2027-01-20',performanceTo:'2027-01-21'}, {...base,id:'ticketlink-1',mt20id:'PF2'}];
 // distinct work sharing ID is retained in active view (scope guard).
 const merged=[...raw,{...base,id:'verified-x',supersedes:['ticketlink-1'],performanceFrom:'2027-01-14',performanceTo:'2027-01-15'}];
 assert.deepEqual(activeDiscounts(merged,'2026-12-29').map(d=>d.mt20id+'|'+d.id),['PF1|other','PF2|ticketlink-1','PF1|verified-x']);
 assert.equal(raw.length,3);
});

test('공식 할인 좌석 약식 표기 S/A석 및 R,S석을 누락하지 않는다',()=>{
 for(const [input,expected] of [['S/A석','S석·A석'],['S석/A석','S석·A석'],['A석','A석'],['R,S석','R석·S석']]){
  const [row]=extractDiscounts(`할인정보 - 청소년 할인 : ${input} 30% (1인 1매) 공연내용`);
  assert.equal(row.seats,expected);
 }
});
