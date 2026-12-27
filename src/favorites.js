// 즐겨찾기: 브라우저(localStorage)에 저장하고, 서버가 발급한 쿠키에 사본을 둔다.
// 사파리는 7일 동안 이용하지 않은 사이트의 localStorage를 지우므로, 비어 있으면 쿠키에서 복원한다.
const KEY = 'musical-site:favorites';
const COOKIE = 'favorites';
export const MAX_FAVORITES = 300;

export const cleanIds = ids => [...new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && /^PF[A-Z0-9]{1,20}$/i.test(id)))].slice(0, MAX_FAVORITES);

// 저장한 적이 없거나 지워졌으면 null, 모두 해제한 상태면 빈 배열.
function storedIds(storage) {
  try { const raw = storage.getItem(KEY); return raw === null ? null : cleanIds(JSON.parse(raw)); } catch { return null; }
}
export function cookieIds(cookie = '') {
  const value = cookie.split('; ').find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return value ? cleanIds(value.split('.')) : [];
}
export function readFavorites(storage, cookie = '') {
  const stored = storedIds(storage);
  if (stored) return new Set(stored);
  const backup = new Set(cookieIds(cookie));
  if (backup.size) saveFavorites(storage, backup);
  return backup;
}
export function saveFavorites(storage, favorites) {
  try { storage.setItem(KEY, JSON.stringify([...favorites])); return true; } catch { return false; }
}
// 다른 탭에서 바꾼 내용을 지금 탭의 목록에 반영한다. 바뀐 것이 있으면 true.
export function syncFavorites(storage, favorites) {
  const stored = storedIds(storage);
  if (!stored || (stored.length === favorites.size && stored.every(id => favorites.has(id)))) return false;
  favorites.clear();
  stored.forEach(id => favorites.add(id));
  return true;
}
// 임시 번호로 저장한 작품은 KOPIS 번호로 바꾼다. 바뀐 것이 있으면 true.
export function canonicalizeFavorites(favorites, aliases) {
  let changed = false;
  for (const id of [...favorites]) {
    if (!aliases.has(id)) continue;
    favorites.delete(id); favorites.add(aliases.get(id)); changed = true;
  }
  return changed;
}
export function favoritesFirst(shows, favorites, compare) {
  return [...shows].sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)) || compare(a, b));
}

// 내보내기 링크: 목록을 # 뒤에 담아 서버로 전송되지 않게 한다.
export const favoritesLink = (origin, favorites) => `${origin}/#fav=${[...favorites].join('.')}`;
// 링크만 붙여 넣어도, 링크가 섞인 글을 붙여 넣어도 읽는다.
export const favoritesFromLink = text => cleanIds((String(text ?? '').match(/#fav=([\w.]+)/)?.[1] ?? '').split('.'));
