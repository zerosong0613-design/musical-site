// 즐겨찾기 사본을 쿠키로 돌려준다. 서버에는 아무것도 저장하지 않는다.
// 화면 스크립트가 만든 쿠키는 사파리가 7일 뒤 지우므로 서버 응답으로 발급한다.
import { cleanIds } from '../src/favorites.js';

const YEAR = 60 * 60 * 24 * 365;
const reply = (status, headers = {}) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export async function POST(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return reply(403);
  let ids;
  try {
    const text = await request.text();
    if (text.length > 10000) return reply(413);
    ids = JSON.parse(text);
  } catch { return reply(400); }
  if (!Array.isArray(ids)) return reply(400);
  const value = cleanIds(ids).join('.');
  // 화면에서 읽어 바로 복원하므로 HttpOnly는 쓰지 않는다. 작품 번호 외의 정보는 없다.
  return reply(204, { 'Set-Cookie': `favorites=${value}; Path=/; Max-Age=${value ? YEAR : 0}; Secure; SameSite=Lax` });
}
