import test from 'node:test';
import assert from 'node:assert/strict';
import { eventPerformers } from '../src/event-performers.js';

test('캐스팅표 배우가 있으면 그 배우들을 Person으로 넣는다', () => {
  assert.deepEqual(eventPerformers({ actors: ['홍광호', '조정은'], cast: '다른 배우', producer: '제작사' }),
    [{ '@type': 'Person', name: '홍광호' }, { '@type': 'Person', name: '조정은' }]);
});

test('앙상블처럼 한 칸에 묶인 이름은 한 사람씩 나누고 겹치면 하나만 남긴다', () => {
  assert.deepEqual(eventPerformers({ actors: ['김한결·마이삭', '마이삭·한비'] }).map(p => p.name), ['김한결', '마이삭', '한비']);
});

test('캐스팅표가 없으면 KOPIS 출연진을 쓰고 끝의 "등"은 뺀다', () => {
  assert.deepEqual(eventPerformers({ cast: '김준수, 정선아 등' }).map(p => p.name), ['김준수', '정선아']);
});

test('배우 이름이 없으면 제작사를 PerformingGroup으로 넣는다', () => {
  assert.deepEqual(eventPerformers({ cast: '', producer: '(주)피엠씨프러덕션(PMC Production)' }),
    [{ '@type': 'PerformingGroup', name: '피엠씨프러덕션(PMC Production)' }]);
});

test('아무 정보도 없으면 빈 배열이라 performer 항목을 넣지 않는다', () => {
  assert.deepEqual(eventPerformers({ cast: '', producer: '' }), []);
  assert.deepEqual(eventPerformers(), []);
});

test('배우는 40명까지만 넣는다', () => {
  assert.equal(eventPerformers({ actors: Array.from({ length: 50 }, (_, i) => `배우${i}`) }).length, 40);
});
