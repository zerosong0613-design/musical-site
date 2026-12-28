import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeDiscounts, activeDiscounts, isActiveDiscount, isXDiscount, formatRate } from '../src/discounts.js';
import { extractDiscounts, matchDiscountShow, plausibleDiscount } from '../scripts/lib/discounts.mjs';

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
