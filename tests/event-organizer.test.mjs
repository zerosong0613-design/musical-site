import test from 'node:test';
import assert from 'node:assert/strict';
import { eventOrganizer } from '../src/event-organizer.js';

test('주최가 있으면 주최를 organizer로 쓴다', () => {
  assert.deepEqual(eventOrganizer({ host: '(주)EMK뮤지컬컴퍼니', producer: '다른 제작사' }),
    { '@type': 'Organization', name: 'EMK뮤지컬컴퍼니' });
});

test('주최가 없으면 주관 → 제작사 → 기획제작사 → 기획사 순으로 찾는다', () => {
  assert.equal(eventOrganizer({ supervisor: '주관사', producer: '제작사' }).name, '주관사');
  assert.equal(eventOrganizer({ producer: '제작사', company: '기획제작사' }).name, '제작사');
  assert.equal(eventOrganizer({ company: '기획제작사', planner: '기획사' }).name, '기획제작사');
  assert.equal(eventOrganizer({ planner: '기획사' }).name, '기획사');
});

test('지금 데이터처럼 제작사만 있어도 예전과 같이 organizer가 들어간다', () => {
  assert.deepEqual(eventOrganizer({ producer: '오디컴퍼니' }), { '@type': 'Organization', name: '오디컴퍼니' });
});

test('직접 넣은 organizer가 KOPIS 값보다 먼저다', () => {
  assert.equal(eventOrganizer({ organizer: '세종문화회관', host: '다른 곳' }).name, '세종문화회관');
});

test('쉼표로 여러 회사가 있으면 각각 Organization으로 나누고 겹치면 하나만 남긴다', () => {
  assert.deepEqual(eventOrganizer({ host: '(주)쇼노트, 쇼노트, CJ ENM' }).map(o => o.name), ['쇼노트', 'CJ ENM']);
});

test('회사 정보가 하나도 없으면 null이라 organizer 항목을 넣지 않는다', () => {
  assert.equal(eventOrganizer({ producer: '', host: ' ', planner: '미정' }), null);
  assert.equal(eventOrganizer(), null);
});
