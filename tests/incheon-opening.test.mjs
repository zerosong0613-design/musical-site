import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeOpenings, groupOpenings, castingLink } from '../src/announcement-links.js';
import { applyAnnouncements, normalizeAnnouncementShow } from '../scripts/lib/announcements.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));
const openingId = 'ticketlink-66813';
const announcementId = 'announcement-7baecfe5b7a1852c48c5';
const seoulId = 'PF300974';
const rows = read('openings.json');
const incheon = rows.find(x => x.id === openingId);
const stale = { ...incheon, mt20id: seoulId };
const casting = new Map([[seoulId, { from: '2026-11-11', to: '2027-02-08' }]]);

test('인천 예매 시간과 공식 공지 링크를 보존하고 서울 상세·캐스팅을 분리한다', () => {
  const oldRows = rows.map(row => row.id === openingId ? stale : row);
  const merged = mergeOpenings(oldRows, []);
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
  const a = read('announcements.json').find(row => row.id === announcementId);
  const old = { ...a, status: 'verified', mt20id: seoulId, hasCasting: true };
  const refreshed = { ...old, id: 'rehash', url: 'https://facility.ticketlink.co.kr/help/notice/66813?x=1' };
  assert.equal(normalizeAnnouncementShow(refreshed).mt20id, null);
  assert.equal(normalizeAnnouncementShow(old).status, 'review_needed');
  const result = applyAnnouncements([old, refreshed], [stale], []);
  assert.deepEqual(result.openings, [{ ...stale, mt20id: null }]);
  assert.deepEqual(result.notices, []);
});
