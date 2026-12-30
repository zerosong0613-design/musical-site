// 공연별 이벤트는 캐스팅 변경 공지·할인과 별개의 데이터다.
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const kstToday = (now=Date.now()) => new Date(now+9*3600e3).toISOString().slice(0,10);
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const weekdays = '일월화수목금토';
const key = row => row.date+' '+row.time;
const label = type => type==='커튼콜 촬영' ? '커튼콜' : type;
const allSessions = target => /^(?:기간\s*내\s*)?(?:전|모든)\s*회차$/.test(target?.trim()??'');
export function activeSessionEvents(events, id, today=kstToday()) {
  if (!Array.isArray(events) || !/^PF\d+$/.test(id)) return [];
  return events.filter(e=>e.status==='verified' && e.mt20id===id && dateRe.test(e.start) && dateRe.test(e.end||e.start) && (e.end||e.start)>=today)
    .sort((a,b)=>a.start.localeCompare(b.start)||(a.end||a.start).localeCompare(b.end||b.start)||a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id));
}
function inPeriod(event,date) {return date>=event.start && date<=(event.end||event.start);}
function targetDate(event, year, month, day, weekday) {
  const years = year ? [+year] : Array.from({length:Number((event.end||event.start).slice(0,4))-Number(event.start.slice(0,4))+1},(_,i)=>Number(event.start.slice(0,4))+i);
  const dates=years.map(y=>y+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0')).filter(d=>{
    const t=new Date(d+'T00:00:00Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===d&&inPeriod(event,d)&&(!weekday||weekdays[t.getUTCDay()]===weekday);
  });
  return dates.length===1?dates[0]:'';
}
// Match explicitly timed sessions; date-only, vague counts and unparseable clauses never imply all sessions.
// For a 12-hour time without 오전/오후, only a unique already-registered session can disambiguate it.
export function eventTargets(event, castingRows=[]) {
  const target=event.target?.trim()??'';
  if (!target) return [];
  if (allSessions(target)) return castingRows.filter(r=>inPeriod(event,r.date)).map(r=>({date:r.date,time:r.time}));
  const out=new Map();
  for (const part of target.split(/[,;\n]+/)) {
    const m=part.trim().match(/^(?:(\d{4})[-./년]\s*)?(\d{1,2})[-./월]\s*(\d{1,2})(?:일)?\s*(?:\(([일월화수목금토])(?:요일)?\))?\s*(?:(오전|오후)\s*)?(\d{1,2})(?::(\d{2})|\s*시(?:\s*(\d{1,2})\s*분)?)\s*(?:\(\d+회차\))?$/);
    if(!m)continue;
    const [,year,month,date,weekday,ampm,hour,colonMinute,wordMinute]=m;
    const d=targetDate(event,year,month,date,weekday), h=Number(hour), minute=Number(colonMinute??wordMinute??0);
    if(!d||h>23||minute>59||ampm&&(h<1||h>12))continue;
    let time;
    if(ampm) time=String(h%12+(ampm==='오후'?12:0)).padStart(2,'0')+':'+String(minute).padStart(2,'0');
    else if(colonMinute!==undefined || h>12 || h===0) time=String(h).padStart(2,'0')+':'+String(minute).padStart(2,'0');
    else {
      const matches=[...new Set(castingRows.filter(r=>r.date===d&&Number(r.time.slice(0,2))%12===h%12&&Number(r.time.slice(3))===minute).map(r=>r.time))];
      if(matches.length!==1)continue;
      time=matches[0];
    }
    out.set(d+' '+time,{date:d,time});
  }
  return [...out.values()].sort((a,b)=>key(a).localeCompare(key(b)));
}
export function sessionEventMap(events, castingRows=[], today=kstToday()) {
  const map=new Map();
  for(const event of events) {
    if(event.status!=='verified'||(event.end||event.start)<today)continue;
    for(const row of eventTargets(event,castingRows)) {
      const k=key(row);
      if(!map.has(k))map.set(k,[]);
      map.get(k).push(event);
    }
  }
  return map;
}
export function sessionBadges(map,row) {
  const events=map.get(key(row))??[];
  if(!events.length)return '';
  const labels=new Map();
  for(const event of events)for(const type of event.types??[]) {
    const name=label(type);if(!labels.has(name))labels.set(name,new Set());labels.get(name).add(event.name);
  }
  return '<span class="session-badges">'+[...labels].map(([name,names])=>`<span class="session-badge" title="${esc([...names].join(' · '))}">${esc(name)}</span>`).join('')+'</span>';
}
const dot = date => date.replaceAll('-','.');
const period = e => dot(e.start)+(e.end&&e.end!==e.start?' ~ '+dot(e.end):'');
const safe = url => {try {const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}};
export function renderSessionEvents(events) {
  if (!events.length)return '';
  return `<section id="session-events" class="session-events"><div class="session-events-heading"><h2>회차별 이벤트 <small>${events.length}건</small></h2><p class="note">제작사·예매처 공식 공지 기준 · 참여 조건과 변경 사항은 원문을 확인하세요.</p></div>
    <ol class="session-event-list">${events.map(e=>`<li class="session-event-card"><div class="session-event-top"><span class="session-event-types">${(e.types??[]).map(t=>`<span class="session-badge">${esc(t)}</span>`).join('')}</span><time class="session-event-period">${esc(period(e))}</time></div><h3>${esc(e.name)}</h3>
    <dl class="session-event-fields"><dt>대상 회차</dt><dd>${esc(e.target||'회차는 원문 확인')}</dd>${e.content?`<dt>증정품·내용</dt><dd>${esc(e.content)}</dd>`:''}${e.conditions?`<dt>참여 조건·유의사항</dt><dd>${esc(e.conditions)}</dd>`:''}</dl>
    ${safe(e.sourceUrl)?`<a class="link" href="${esc(safe(e.sourceUrl))}" rel="noopener noreferrer" target="_blank">공식 원문 보기 ↗</a>`:''}</li>`).join('')}</ol></section>`;
}
// 공식 이벤트에서 정확히 확인한 회차이지만 캐스팅표에 없는 경우, 캐스팅을 만들어 넣지 않는다.
export function renderEventOnlySessions(map, castingRows=[], today=kstToday()) {
  const existing=new Set(castingRows.map(key));
  const rows=[...map.keys()].filter(k=>!existing.has(k)&&k.slice(0,10)>=today).sort();
  if(!rows.length)return '';
  return `<div class="event-only-sessions"><h3>이벤트 공지에서 확인된 추가 회차</h3><p class="note">캐스팅 미확인 · 출연진과 예매 가능 여부는 원문에서 확인하세요.</p><ul>${rows.map(k=>{const [date,time]=k.split(' ');return `<li><span class="event-only-when">${esc(dot(date))} ${esc(time)}</span>${sessionBadges(map,{date,time})}</li>`}).join('')}</ul></div>`;
}
