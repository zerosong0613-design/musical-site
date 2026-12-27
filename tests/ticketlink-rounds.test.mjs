import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledRounds } from '../scripts/lib/ticketlink.mjs';
import { takeoverCasting, mergeCasting } from '../scripts/lib/casting-file.mjs';
import { extractImages } from '../scripts/lib/source-images.mjs';
import { classifyCollection as classify } from '../scripts/lib/collection-status.mjs';

const actor = (id, role, name) => ({ productCastActorId: id, productCastRoleName: role, personName: name });
const actors = [actor(1, '다니엘', '황정민'), actor(2, '다니엘', '정성화'), actor(3, '미란다', '박혜나'), actor(4, '프랭크', '배우')];
const round = (iso, ...ids) => ({ schedule: { startDatetime: Date.parse(iso) }, scheduleActorList: ids.map(id => actors.find(a => a.productCastActorId === id)) });

test('일정을 공개하지 않은 배역이 있어도 공개한 배역으로 회차를 저장한다', () => {
  const r = scheduledRounds(actors, [round('2027-01-02T14:00+09:00', 1, 3), round('2027-01-03T14:00+09:00', 2, 3)]);
  assert.deepEqual(r.roles, ['다니엘', '미란다']);
  assert.deepEqual(r.missingRoles, ['프랭크']);
  assert.deepEqual(r.shows, [{ date: '2027-01-02', time: '14:00', cast: ['황정민', '박혜나'] }, { date: '2027-01-03', time: '14:00', cast: ['정성화', '박혜나'] }]);
});
test('일부 회차에서만 비어 있는 배역은 그 회차만 뺀다', () => {
  const r = scheduledRounds(actors, [round('2027-01-02T14:00+09:00', 1, 3), round('2027-01-03T14:00+09:00', 2)]);
  assert.equal(r.shows.length, 1); assert.equal(r.skipped, 1);
  assert.deepEqual(scheduledRounds(actors, []).shows, []);
});
test('구간이 지난 직접 입력 표를 배역 이름의 띄어쓰기와 관계없이 이어받는다', () => {
  const head = { mt20id: 'PF1', auto: 'ticketlink', roles: ['스위니토드', '러빗 부인'] };
  const manual = { roles: ['스위니토드', '러빗부인', '피렐리'], shows: [{ date: '2026-12-04', time: '19:30', cast: ['가', '나', '다'] }] };
  const fresh = { date: '2026-12-27', time: '13:00', cast: ['라', '마'] };
  assert.throws(() => mergeCasting(head, [fresh], manual));
  assert.deepEqual(mergeCasting(head, [fresh], takeoverCasting(head, manual)).map(s => s.cast), [['가', '나'], ['라', '마']]);
  assert.deepEqual(takeoverCasting({ ...head, roles: ['새 배역'] }, manual).shows, []);
});
test('배우 얼굴 사진과 대표 포스터는 이미지 한도를 차지하지 않는다', () => {
  const html = ['/PlayDictionary/a.gif', '/Play/image/large/26/1_p.gif', '/Play/image/etc/26/1-11.jpg'].map(p => `<img src="${p}">`).join('');
  assert.deepEqual(extractImages(html, 'https://ticketimage.interpark.com/'), ['https://ticketimage.interpark.com/Play/image/etc/26/1-11.jpg']);
});
test('한 예매처가 막혀도 다른 곳에서 이미지를 받았으면 접근 제한으로 적지 않는다', () => {
  const base = { show: { id: 'PF1', title: '작품' }, today: '2026-12-27' };
  const imageRecord = { images: [{ url: 'http://a.test/1.jpg' }], pages: [{ url: 'https://ticket.yes24.com/1', status: 'blocked' }] };
  const r = classify({ ...base, imageRecord });
  assert.equal(r.status, 'pending_extraction'); assert.equal(r.sourceIssues.length, 1);
  const audit = { result: 'no_schedule_in_images', checkedAt: '2026-12-27', reviewedImages: ['https://a.test/1.jpg'] };
  assert.equal(classify({ ...base, imageRecord, audit }).status, 'not_found_in_checked_page');
  assert.equal(classify({ ...base, imageRecord: { ...imageRecord, images: [...imageRecord.images, { url: 'https://a.test/2.jpg' }] }, audit }).status, 'pending_extraction');
});
