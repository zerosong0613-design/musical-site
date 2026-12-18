import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeOpenings, groupOpenings, castingLink } from '../src/announcement-links.js';
import { applyAnnouncements, normalizeAnnouncementShow } from '../scripts/lib/announcements.mjs';

const openingId = 'ticketlink-66813';
const announcementId = 'announcement-7baecfe5b7a1852c48c5';
const seoulId = 'PF300974';
// Historic test fixtures, deliberately independent of the rolling production feed.
const stale = {
  id: openingId, mt20id: seoulId, title: '뮤지컬 <두 도시 이야기> - 인천 티켓오픈 안내',
  at: '2026-12-18 14:00', vendor: '티켓링크', presale: false,
  url: 'https://www.ticketlink.co.kr/help/notice/66813',
};
const seoulFourthRound = {
  id: 'melon-13447', mt20id: seoulId, title: '뮤지컬 〈두 도시 이야기〉 4차 티켓 오픈 안내',
  at: '2026-12-11 14:00', vendor: '멜론티켓', presale: false, round: '4차',
  url: 'https://ticket.melon.com/csoon/detail.htm?csoonId=13447',
  performanceFrom: '2027-01-05', performanceTo: '2027-01-24',
};
const casting = new Map([[seoulId, { from: '2026-11-11', to: '2027-02-08' }]]);

test('인천 예매 시간과 공식 공지 링크를 보존하고 서울 상세·캐스팅을 분리한다', () => {
  const merged = mergeOpenings([stale, seoulFourthRound], []);
  const matches = groupOpenings(merged).filter(group => group.items.some(row => row.id === openingId));
  assert.equal(matches.length, 1);
  const [group] = matches;
  assert.equal(group.items.length, 1);
  assert.equal(group.at, '2026-12-18 14:00');
  assert.match(group.url, /ticketlink\.co\.kr\/help\/notice\/66813$/);
  assert.equal(group.mt20id, null);
  assert.equal(castingLink(group, casting), null);
  const seoul = merged.filter(row => row.mt20id === seoulId);
  assert.ok(!seoul.some(row => row.id === openingId));
  assert.ok(seoul.some(row => row.round === '4차' &&
    castingLink(row, casting) === '/show/PF300974?from=2027-01-05&to=2027-01-24'));
});

test('공지 수집이 예전 서울 번호를 다시 붙이거나 인천 항목을 늘리지 않는다', () => {
  const old = {
    id: announcementId, mt20id: seoulId, url: stale.url, title: stale.title,
    vendor: stale.vendor, openings: [{ at: stale.at, presale: false }],
    status: 'verified', hasCasting: true,
  };
  const refreshed = { ...old, id: 'rehash', url: 'https://facility.ticketlink.co.kr/help/notice/66813?x=1' };
  assert.equal(normalizeAnnouncementShow(refreshed).mt20id, null);
  assert.equal(normalizeAnnouncementShow(old).status, 'review_needed');
  const result = applyAnnouncements([old, refreshed], [stale], []);
  assert.deepEqual(result.openings, [{ ...stale, mt20id: null }]);
  assert.deepEqual(result.notices, []);
});
