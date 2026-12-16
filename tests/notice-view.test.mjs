import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeSource, noticeExcerpt, noticeFallbackTitle, groupNoticesByDay, splitRecentNoticeGroups } from '../src/notice-view.js';

test('출처는 예매처 이름만 남긴다', () => {
  assert.equal(noticeSource('티켓링크 캐스팅 일정 (예매 가능한 남은 회차 기준)'), '티켓링크');
  assert.equal(noticeSource('멜론티켓 캐스팅 스케줄'), '멜론티켓');
  assert.equal(noticeSource('클립서비스 공식 캐스팅 스케줄 이미지(원본 대조 확인)'), '클립서비스');
  assert.equal(noticeSource('티켓링크'), '티켓링크');
  assert.equal(noticeSource('네이버 웹문서'), '네이버 웹문서');
});

test('발췌는 잘린 머리를 떼고 구분 기호를 맞춘다', () => {
  assert.equal(noticeExcerpt('캐스팅] 시드니 칼튼┃ 카이 고은성'), '시드니 칼튼 · 카이 고은성');
  assert.equal(noticeExcerpt('출연진 [캐스팅] 두리틀: 홍경민, 하도권'), '두리틀: 홍경민, 하도권');
  assert.equal(noticeExcerpt('캐스팅] * CAST 게스트 | 최재웅'), '게스트 · 최재웅');
  assert.equal(noticeExcerpt('캐스팅] 노턴 l 엄기준 박재윤'), '노턴 · 엄기준 박재윤');
});

test('홍보 문구와 관람 안내는 발췌로 보이지 않는다', () => {
  assert.equal(noticeExcerpt('캐스팅 그대로 컴백! 연말 가장 확실한 재미!'), '');
  assert.equal(noticeExcerpt('출연진들의 동선 등으로 인해 개인에 따라 일부 장면 관람에 불편함이 있을 수 있습니다.'), '');
});

test('작품을 못 찾은 공지 제목은 예매처 꼬리와 판매 꼬리표를 뗀다', () => {
  assert.equal(noticeFallbackTitle('[단독판매] [피처링 트랙_59] 뮤지컬 10주년 기념 공연 티켓오픈 안내 | 티켓링크'), '뮤지컬 10주년 기념 공연 티켓오픈 안내');
});

test('같은 한국 날짜 공지는 한 묶음, 14일보다 이전은 따로', () => {
  const list = [
    { at: '2026-12-16T03:00:00Z' }, { at: '2026-12-15T16:30:00Z' }, // 둘 다 한국 12/16
    { at: '2026-12-10T01:00:00Z' }, { at: '2026-11-20T01:00:00Z' },
  ];
  const groups = groupNoticesByDay(list);
  assert.deepEqual(groups.map(g => [g.day, g.items.length]), [['2026-12-16', 2], ['2026-12-10', 1], ['2026-11-20', 1]]);
  const { recent, older } = splitRecentNoticeGroups(groups, '2026-12-16');
  assert.deepEqual(recent.map(g => g.day), ['2026-12-16', '2026-12-10']);
  assert.deepEqual(older.map(g => g.day), ['2026-11-20']);
  assert.deepEqual(splitRecentNoticeGroups(groups.slice(2), '2026-12-16').older, []);
});
