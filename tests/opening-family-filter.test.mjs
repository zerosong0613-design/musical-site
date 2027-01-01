import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFamilyOpening, mergeOpenings } from '../src/announcement-links.js';

const row = (id, title, extra = {}) => ({id, title, at:'2026-12-14 10:00', vendor:'예매처', mt20id:null, ...extra});
const family = [
 row('nol-26017604', '뮤지컬 타키포오 - 수원'),
 row('yes24-18964', '뮤지컬 타키포오 - 수원'),
 row('new-provider-id', '뮤지컬 타키포오 ［몬스터 전쟁의 서막 ; 더 좀비］- 수원'),
 row('nol-26013994', '뮤지컬 〈숲속 100층짜리 집〉'),
 row('ticketlink-66691', '베베핀 뮤지컬 <두근두근 새친구>'),
 row('ticketlink-66671', '뮤지컬 헬로카봇 <카봇크루가 되어줘!>'),
 row('new-cats-family', '어린이 뮤지컬 〈캣츠〉'),
 row('ticketlink-66792', '<아기상어 쿵짝쿵짝 뮤지컬 in 영등포> 2차 티켓오픈 안내'),
 row('pororo-new', '뮤지컬 뽀로로와 친구들 - 대학로'),
 row('ticketlink-66879', '[서울] 뮤지컬 번개맨 시즌3 <엄마 아빠가 사라진 날> 티켓오픈 안내'),
 row('nol-26018006', '뮤지컬 번개맨 시즌3 〈엄마 아빠가 사라진 날〉 티켓오픈'),
 row('another-provider', '뮤지컬 번개맨 시즌 3 「엄마 아빠가 사라진 날」 티켓 오픈'),
 row('nol-26018095', '트니트니 뮤지컬 트니와 프렌즈 〈꿈나라 마법사〉 - 서울'),
 row('ticketlink-66907', '트니트니 뮤지컬 트니와 프렌즈 <꿈나라 마법사> - 서울'),
 row('ticketlink-66920', '뮤지컬 <소원을 담은 의류수거함> 티켓오픈 안내'),
 row('new-family', '뮤지컬 〈소원을 담은 의류수거함〉'),
];
const adult = [
 row('ticketlink-66726', '프리미어 뮤지컬 〈캣츠〉 내한공연', {minAge:8,mt20id:'PF308269'}),
 row('nol-26017078', '뮤지컬 〈모차르트!〉 1차 티켓오픈'),
 row('unmatched-adult', '뮤지컬 〈캣츠〉 내한공연 - 성남'),
];
test('rejects confirmed family notices across vendors without excluding adult or unmatched notices', () => {
 for (const item of family) assert.equal(isFamilyOpening(item), true, item.id);
 for (const item of adult) assert.equal(isFamilyOpening(item), false, item.id);
});
test('filters both retained and manual rows, including repeated merges', () => {
 const expected=adult.map(o=>o.id);
 const merged=mergeOpenings([...family,...adult], [family[2], family[6]]);
 assert.deepEqual(merged.map(o=>o.id), expected);
 assert.deepEqual(mergeOpenings(merged, family).map(o=>o.id), expected);
});

test('NOL 공식 아동·가족극으로 확인된 환장 RPG 용인 두 예매처만 제외', () => {
  assert.equal(isFamilyOpening(row('nol-26018259','판타지 어드벤처 뮤지컬 〈김동희 세계관 - 환장 RPG : 핵쟁이 마왕과의 대결〉 - 용인')),true);
  assert.equal(isFamilyOpening(row('ticketlink-66941','뮤지컬 환장 RPG - 용인')),true);
  assert.equal(isFamilyOpening(row('unmatched','판타지 어드벤처 뮤지컬 〈다른 작품〉')),false);
});
