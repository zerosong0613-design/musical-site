import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerTiming } from '../src/event-offer.js';

const now = new Date('2026-12-16T18:00:00+09:00');

test('티켓 오픈일을 모르면 InStock 이고 validFrom 은 뺀다', () => {
  assert.deepEqual(offerTiming([], now), { availability: 'https://schema.org/InStock' });
});

test('가장 이른 오픈 일시를 한국 시간으로 validFrom 에 쓴다', () => {
  const r = offerTiming([{ at: '2026-12-10 11:00', round: '1차' }, { at: '2026-11-20 14:00', round: '1차' }], now);
  assert.equal(r.validFrom, '2026-11-20T14:00:00+09:00');
  assert.equal(r.availability, 'https://schema.org/InStock');
});

test('아직 오픈 전이면 PreOrder', () => {
  const r = offerTiming([{ at: '2026-12-20 14:00', round: '1차' }], now);
  assert.equal(r.availability, 'https://schema.org/PreOrder');
  assert.equal(r.validFrom, '2026-12-20T14:00:00+09:00');
});

test('형식이 이상한 날짜는 무시한다', () => {
  assert.deepEqual(offerTiming([{ at: '미정' }, {}], now), { availability: 'https://schema.org/InStock' });
});

test('2차·3차처럼 나중 회차만 알면 처음 판매일을 모르는 것이라 validFrom 을 뺀다', () => {
  assert.deepEqual(offerTiming([{ at: '2026-12-20 14:00', round: '3차' }, { at: '2026-12-21 14:00', round: '' }], now),
    { availability: 'https://schema.org/InStock' });
});
