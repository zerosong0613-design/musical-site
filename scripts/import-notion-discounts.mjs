// Notion 연결로 조회한 할인 DB의 허용된 열만 사이트 공개 스냅샷으로 변환한다.
// 실행: node scripts/import-notion-discounts.mjs /tmp/discount-rows.json
// 조회 실패, 빈 결과, 잘못된 형식, 중복 ID는 기존 파일을 건드리지 않는다.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const text = v => typeof v === 'string' ? v.trim() : '';
const url = v => {
  try { const u = new URL(text(v)); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; }
  catch { return ''; }
};
const date = v => {
  const s = text(v).replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T'); const valid = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(s) && Number.isFinite(Date.parse(s));
  if (!valid) return '';
  return s.length === 10 ? s : new Date(Date.parse(s)+9*3600e3).toISOString().replace('Z','+09:00');
};
export function normalizeNotionDiscount(r) {
  const id = text(r['할인ID']);
  if (!/^[\p{L}\p{N}_:.\-]+$/u.test(id) || id.length > 180) throw new Error('할인ID 누락/형식 오류');
  if (r['검수상태'] !== 'verified') {
    if (r['검수상태'] !== 'review_needed') throw new Error(id + ': 검수상태 미설정');
    return { id, status: 'review_needed' }; // 원문이 검수대기로 변경되면 기존 공개 항목도 숨김
  }
  const mt20id = text(r['KOPIS ID']), title = text(r['작품명']), discountName = text(r['할인명']),
    vendor = text(r['예매처']), original = url(r['공식 원문 링크']) || url(r['공식 원문 URL']) || url(r['출처']),
    booking = url(r['예매 링크']) || url(r['실제 예매 URL']) || url(r['원문/예매링크']), checkedAt = date(r['date:확인일:start']);
  if (!mt20id || !title || !discountName || !(original || booking) || !checkedAt) throw new Error(id + ': 필수 검증 값 누락');
  const mixed = text(r['할인율/특가']);
  // 예전 합쳐진 필드는 정확히 표시된 퍼센트·원화만 분리한다.
  const rates = (mixed.match(/\d+(?:\.\d+)?\s*%/g)?.length ? mixed : text(r['할인율'])).match(/\d+(?:\.\d+)?\s*%/g) ?? [];
  const salePrice = text(r['좌석별 가격']) || text(r['좌석별 할인가격']) || (/원/.test(mixed) ? mixed.replace(/^\s*(?:\d+(?:\.\d+)?\s*%\s*[·ㆍ,/]?\s*)+/,'').trim() : '');
  const perf = text(r['공연기간']).match(/^\s*(\d{4}-\d{2}-\d{2})\s*(?:~|–|—)\s*(\d{4}-\d{2}-\d{2})\s*$/);
  const start = date(r['date:적용 공연일:start']) || date(perf?.[1]);
  const end = date(r['date:적용 공연일:end']) || (date(r['date:적용 공연일:start']) ? start : date(perf?.[2]));
  if (start && end && start > end) throw new Error(id + ': 적용 공연 기간 역전');
  const saleFrom = date(r['date:판매시작:start']), saleTo = date(r['date:판매종료:start']);
  if (saleFrom && saleTo && saleFrom.slice(0,10) > saleTo.slice(0,10)) throw new Error(id + ': 판매 기간 역전');
  const optional = { rate:rates.join('·'), salePrice, seats:text(r['좌석']), saleFrom, saleTo, performanceFrom:start.slice(0,10), performanceTo:end.slice(0,10),
    discountType:text(r['할인 유형']), conditions:text(r['적용 조건']) || text(r['이용 조건·증빙']), sessionLimit:text(r['회차 제한']) || text(r['제외 회차']), sourceUrl:original, bookingUrl:booking };
  const host = booking ? new URL(booking).hostname : '';
  const bookingVendor = /(^|\.)ticketlink\.co\.kr$/.test(host) ? '티켓링크' : /(^|\.)(interpark\.com|yanolja\.com)$/.test(host) ? 'NOL 티켓' : /(^|\.)yes24\.com$/.test(host) ? '예스24' : /(^|\.)timeticket\.co\.kr$/.test(host) ? '타임티켓' : '';
  return { id, mt20id, title, discountName, vendor:vendor || bookingVendor, ...Object.fromEntries(Object.entries(optional).filter(([,v])=>v)),
    url:booking || original, source:original || text(r['출처']) || vendor, status:'verified', checkedAt };
}
export function mergeNotionSnapshot(rows, previous = []) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(previous)) throw new Error('전체 Notion 조회 결과가 없거나 잘못됨');
  const out = new Map(previous.map(d => [d.id,d])), ids = new Set();
  for (const row of rows) {
    const item = normalizeNotionDiscount(row);
    if (ids.has(item.id)) throw new Error('Notion 할인ID 중복: '+item.id);
    ids.add(item.id);
    // 조회 누락/페이지 이동은 삭제로 보지 않는다. 검수대기 전환만 명시적으로 숨김.
    out.set(item.id,item);
  }
  return [...out.values()].sort((a,b)=>a.id.localeCompare(b.id));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Notion 전체 조회 JSON 경로 필요');
  const target = new URL('../data/discounts.notion.json',import.meta.url);
  const previous = await readFile(target,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const rows = JSON.parse(await readFile(process.argv[2],'utf8'));
  const next = mergeNotionSnapshot(rows,previous);
  const tmp = new URL('../data/discounts.notion.json.tmp',import.meta.url);
  await writeFile(tmp,JSON.stringify(next,null,2)+'\n'); await rename(tmp,target);
  console.log('Notion 할인 '+rows.length+'건 확인, 보존 포함 '+next.length+'건');
}
