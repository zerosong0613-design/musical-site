import test from 'node:test';
import assert from 'node:assert/strict';
import { venueName } from '../src/venue.js';

test('관 이름이 시설 이름과 같으면 괄호를 뺀다', () => {
  assert.equal(venueName('NH아트홀 (NH아트홀)'), 'NH아트홀');
  assert.equal(venueName('홍대난타극장(구. 뮤직쇼웨딩 전용관) (홍대난타극장(구. 뮤직쇼웨딩 전용관))'), '홍대난타극장(구. 뮤직쇼웨딩 전용관)');
  assert.equal(venueName('씨어터조이 (구. 마당세실극장) (씨어터조이 (구. 마당세실극장) )'), '씨어터조이 (구. 마당세실극장)');
  assert.equal(venueName('롯데시네마 에비뉴엘 [서울 중구] (롯데시네마 에비뉴엘)'), '롯데시네마 에비뉴엘 [서울 중구]');
});
test('관 이름이 다르면 그대로 둔다', () => {
  assert.equal(venueName('충무아트센터 (대극장)'), '충무아트센터 (대극장)');
  assert.equal(venueName('명보아트홀 (가온홀 (B3F) )'), '명보아트홀 (가온홀 (B3F) )');
  assert.equal(venueName('더 서울라이티움 (갤러리아포레) (G층 전용관)'), '더 서울라이티움 (갤러리아포레) (G층 전용관)');
  assert.equal(venueName('블루스퀘어'), '블루스퀘어');
  assert.equal(venueName(''), '');
});
