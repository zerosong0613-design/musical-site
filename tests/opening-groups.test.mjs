import test from 'node:test';
import assert from 'node:assert/strict';
import { groupOpenings, castingLink } from '../src/announcement-links.js';

const o = (vendor, title, extra = {}) => ({ vendor, title, at: '2026-12-16 11:00', mt20id: null, url: `https://x/${vendor}`, ...extra });
test('같은 작품·같은 시각은 예매처가 달라도 한 줄', () => {
  const g = groupOpenings([
    o('예스24', '뮤지컬 [풍월주] 2차 티켓오픈 안내', { mt20id: 'PF305499', round: '2차' }),
    o('티켓링크', '뮤지컬 <풍월주> 2차 티켓오픈 안내', { mt20id: 'PF305499', round: '2차' }),
  ]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].vendors, ['예스24', '티켓링크']);
  assert.equal(g[0].round, '2차');
  assert.equal(g[0].items.length, 2);
});
test('작품 번호가 없으면 괄호 속 이름으로 묶는다', () => {
  const g = groupOpenings([o('NOL 티켓', '뮤지컬 〈오셀로와 이아고〉 티켓오픈'), o('티켓링크', '뮤지컬 <오셀로와 이아고> 1차 티켓오픈 안내', { round: '1차' })]);
  assert.equal(g.length, 1);
  assert.equal(g[0].round, '1차');
});
test('시각이 다르거나 작품이 다르면 따로, 단독 표시는 한 곳일 때만', () => {
  const g = groupOpenings([
    o('예스24', '뮤지컬 [아가사]', { mt20id: 'A', exclusive: true }),
    o('NOL 티켓', '뮤지컬 〈아가사〉', { mt20id: 'A', at: '2026-12-18 11:00' }),
    o('티켓링크', '뮤지컬 <B사감>'),
  ]);
  assert.equal(g.length, 3);
  assert.equal(g[0].exclusive, true);
});


test('4차 예매 공연기간이 기존 캐스팅 구간 밖이면 이전 표가 연결되지 않는다',()=>{
 const index=new Map([['PF302744',{from:'2026-12-15',to:'2027-01-24'}]]);
 const row={mt20id:'PF302744',performanceFrom:'2027-01-26',performanceTo:'2027-02-14'};
 assert.equal(castingLink(row,index),null);
});
