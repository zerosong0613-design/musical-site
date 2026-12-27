import test from 'node:test';
import assert from 'node:assert/strict';
import { readFavorites, saveFavorites, syncFavorites, canonicalizeFavorites, favoritesLink, favoritesFromLink, cookieIds } from '../src/favorites.js';
import { POST } from '../api/favorites.js';

const memory = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v), clear: () => m.clear() }; };
const post = (body, headers = {}) => POST(new Request('https://x.test/api/favorites', { method: 'POST', body, headers }));

test('두 탭에서 차례로 추가해도 서로 덮어쓰지 않는다', () => {
  const s = memory(), a = readFavorites(s), b = readFavorites(s);
  a.add('PF1'); saveFavorites(s, a);
  assert.equal(syncFavorites(s, b), true); b.add('PF2'); saveFavorites(s, b);
  assert.deepEqual([...readFavorites(s)], ['PF1', 'PF2']);
});
test('저장 내용이 지워지면 쿠키에서 복원하고, 모두 해제한 상태는 복원하지 않는다', () => {
  const s = memory();
  assert.deepEqual([...readFavorites(s, 'a=1; favorites=PF1.PF2')], ['PF1', 'PF2']);
  assert.deepEqual([...readFavorites(s)], ['PF1', 'PF2']);
  saveFavorites(s, new Set());
  assert.equal(readFavorites(s, 'favorites=PF1').size, 0);
});
test('저장소가 막혀 있어도 지금 목록은 유지한다', () => {
  const blocked = { getItem() { throw new Error(); }, setItem() { throw new Error(); } }, f = new Set(['PF1']);
  assert.equal(syncFavorites(blocked, f), false); assert.equal(f.size, 1); assert.equal(saveFavorites(blocked, f), false);
});
test('임시 번호를 KOPIS 번호로 바꾼다', () => {
  const f = new Set(['PFX2026SWEENEY', 'PF9']);
  assert.equal(canonicalizeFavorites(f, new Map([['PFX2026SWEENEY', 'PF303043']])), true);
  assert.deepEqual([...f].sort(), ['PF303043', 'PF9']);
});
test('내보낸 링크를 그대로 또는 글에 섞어 불러온다', () => {
  const link = favoritesLink('https://x.test', new Set(['PF1', 'PF2']));
  assert.deepEqual(favoritesFromLink(link), ['PF1', 'PF2']);
  assert.deepEqual(favoritesFromLink(`내 목록 ${link} 끝`), ['PF1', 'PF2']);
  assert.deepEqual(favoritesFromLink('https://x.test/#fav=<b>'), []);
});
test('쿠키 발급: 올바른 번호만 담고, 다른 사이트 요청은 거절한다', async () => {
  const r = await post(JSON.stringify(['PF1', 'x; Path=/', 'PF2']), { 'sec-fetch-site': 'same-origin' });
  assert.equal(r.status, 204);
  assert.match(r.headers.get('set-cookie'), /^favorites=PF1\.PF2; Path=\/; Max-Age=31536000; Secure; SameSite=Lax$/);
  assert.match((await post('[]')).headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await post('[]', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post('{')).status, 400);
  assert.deepEqual(cookieIds(''), []);
});
