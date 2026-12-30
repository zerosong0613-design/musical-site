// Read-only Notion query result -> public allowlisted snapshot.
// Require a complete, nonempty result and independent COUNT before replacing the file.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const text = v => typeof v === 'string' ? v.trim() : '';
const types = new Set(['커튼콜 촬영','스페셜 커튼콜','증정','사인회','무대인사','관객과의 대화','더블적립','럭키드로우','기타']);
function day(v) {
  const s = text(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const t = Date.parse(s);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === s ? s : '';
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(Date.parse(s))) {
    return new Date(Date.parse(s)+9*3600e3).toISOString().slice(0,10);
  }
  return '';
}
function publicUrl(v) {
  try {
    const u = new URL(text(v));
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || /(^|\.)(notion\.so|notion\.site|notion\.com|localhost)$/.test(u.hostname) || !u.hostname.includes('.')) return '';
    return u.href;
  } catch { return ''; }
}
export function normalizeEventSnapshot(result) {
  const {total,has_more,rows} = result ?? {};
  if (!Array.isArray(rows) || !Number.isInteger(total) || total<1 || rows.length!==total || has_more!==false) throw new Error('Notion 전체 조회 불완전: 기존 이벤트 보존');
  const seen=new Set(), events=[];
  let held=0,unlinked=0;
  for (const row of rows) {
    if (!row || typeof row!=='object') throw new Error('잘못된 이벤트 행');
    const id=text(row['이벤트ID']);
    if (!/^[\p{L}\p{N}_:.\-]{1,180}$/u.test(id) || seen.has(id)) throw new Error('이벤트ID 누락/중복: '+id);
    seen.add(id);
    const status=row['검수상태'];
    if (status!=='verified') { held++; continue; }
    const mt20id=text(row['KOPIS ID']);
    if (!/^PF\d+$/.test(mt20id)) { unlinked++; continue; }
    const name=text(row['이벤트명']), start=day(row['date:이벤트 기간:start']), end=day(row['date:이벤트 기간:end']), sourceUrl=publicUrl(row['공식 원문 URL']);
    let kind;
    try {kind=Array.isArray(row['유형']) ? row['유형'] : JSON.parse(row['유형']);} catch { throw new Error(id+': 유형 형식 오류'); }
    if (!Array.isArray(kind) || !kind.length || kind.some(k=>!types.has(k)) || !name || !start || (text(row['date:이벤트 기간:end']) && !end) || (end && end<start) || !sourceUrl) throw new Error(id+': 검수 이벤트 필수 값 오류');
    events.push({id,mt20id,status:'verified',types:[...new Set(kind)],name,start,end:end||start,target:text(row['대상 회차']),content:text(row['증정품·내용']),conditions:text(row['참여 조건·유의사항']),sourceUrl});
  }
  events.sort((a,b)=>a.id.localeCompare(b.id));
  return {events,held,unlinked};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Notion 전체 조회 JSON 경로 필요');
  const {events,held,unlinked}=normalizeEventSnapshot(JSON.parse(await readFile(process.argv[2],'utf8')));
  const target=new URL('../data/session-events.notion.json',import.meta.url), tmp=new URL('../data/session-events.notion.json.tmp',import.meta.url);
  await writeFile(tmp,JSON.stringify(events,null,2)+'\n');
  await rename(tmp,target);
  console.log('Notion 공개 이벤트 '+events.length+'건, 미검수 '+held+'건, 미연결 '+unlinked+'건');
}
