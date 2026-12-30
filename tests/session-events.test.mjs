import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEventSnapshot } from '../scripts/import-notion-events.mjs';
import { activeSessionEvents, eventTargets, sessionEventMap, sessionBadges, renderSessionEvents, renderEventOnlySessions, kstToday } from '../src/session-events.js';
const raw=(overrides={})=>({'이벤트ID':'event-1','KOPIS ID':'PF123456','검수상태':'verified','이벤트명':'공식 행사','유형':'["증정"]','date:이벤트 기간:start':'2026-12-29','date:이벤트 기간:end':'2027-01-03','대상 회차':'1/1(금) 18:00','증정품·내용':'엽서','참여 조건·유의사항':'유료 예매자','공식 원문 URL':'https://x.com/producer/status/1',...overrides});
const complete=rows=>({total:rows.length,has_more:false,rows});
const event=(overrides={})=>({...normalizeEventSnapshot(complete([raw()])).events[0],...overrides});
const rows=[{date:'2026-12-29',time:'20:00'},{date:'2027-01-01',time:'14:00'},{date:'2027-01-01',time:'18:00'},{date:'2027-01-04',time:'18:00'}];
test('Notion 조회는 검수 완료와 정확한 KOPIS ID만, 허용된 열만 공개',()=>{
  const r=normalizeEventSnapshot(complete([raw({secret:'private',url:'https://notion.so/private'}),raw({'이벤트ID':'held','검수상태':'review_needed','이벤트명':'secret held'}),raw({'이벤트ID':'no-id','KOPIS ID':'','작품명':'같은 이름'})]));
  assert.equal(r.events.length,1);assert.equal(r.held,1);assert.equal(r.unlinked,1);
  assert.doesNotMatch(JSON.stringify(r.events),/secret|notion\.so|작품명/);
  assert.deepEqual(r.events[0].types,['증정']);
});
test('전체 조회 실패·빈/부분 조회·중복 ID·잘못된 원문·날짜는 교체 전 거부',()=>{
  for(const bad of [null,complete([]),{total:2,has_more:false,rows:[raw()]},{total:1,has_more:true,rows:[raw()]},complete([raw(),raw()]),complete([raw({'공식 원문 URL':'javascript:alert(1)'})]),complete([raw({'공식 원문 URL':'https://www.notion.so/private'})]),complete([raw({'date:이벤트 기간:start':'2027-02-30'})])])assert.throws(()=>normalizeEventSnapshot(bad));
});
test('정상 전체 신판에서 검수대기로 바뀌면 숨김, 같은 URL의 다른 이벤트 보존',()=>{
  const r=normalizeEventSnapshot(complete([raw({'이벤트ID':'a','검수상태':'review_needed'}),raw({'이벤트ID':'b'}),raw({'이벤트ID':'c','유형':'["무대인사","럭키드로우"]'})]));
  assert.deepEqual(r.events.map(e=>e.id),['b','c']);
});
test('KST 종료일 포함, 종료일 없을 때 시작일, 작품 ID 정확히 일치, 날짜 정렬',()=>{
  const e=event({end:''}), other=event({id:'other',mt20id:'PF999999'}), next=event({id:'next',start:'2027-01-04',end:'2027-01-04'});
  assert.equal(kstToday(Date.parse('2026-12-29T15:00:00Z')),'2026-12-30');
  assert.deepEqual(activeSessionEvents([next,other,e],e.mt20id,'2026-12-29').map(e=>e.id),['event-1','next']);
  assert.deepEqual(activeSessionEvents([e,next],e.mt20id,'2026-12-30').map(e=>e.id),['next']);
  assert.equal(activeSessionEvents([event()],e.mt20id,'2027-01-03').length,1);
  assert.equal(activeSessionEvents([event()],e.mt20id,'2027-01-04').length,0);
  assert.equal(activeSessionEvents([event({status:'review_needed'})],e.mt20id,'2026-12-30').length,0);
});
test('연말 연초와 시간별 이벤트: 1/1 18시만, 14시는 다른 회차',()=>{
  const curtain=event({target:'12/29(화)~12/31(목), 1/1(금) 18:00 (4회차)',types:['커튼콜 촬영']});
  const greet=event({id:'greet',target:'1/1(금) 14:00',types:['무대인사']});
  const map=sessionEventMap([curtain,greet],rows,'2026-12-29');
  assert.deepEqual([...map.keys()].sort(),['2027-01-01 14:00','2027-01-01 18:00']);
  assert.match(sessionBadges(map,rows[1]),/무대인사/);assert.doesNotMatch(sessionBadges(map,rows[1]),/커튼콜/);
  assert.match(sessionBadges(map,rows[2]),/커튼콜/);assert.doesNotMatch(sessionBadges(map,rows[2]),/무대인사/);
  assert.equal(sessionBadges(map,rows[0]),'');
});
test('빈 대상·날짜만·총 회차수·요일 오류는 특정 회차 표시 안 함. 명시 전 회차만 기간 내 표에 붙임',()=>{
  for(const target of ['', '1/1(금)', '총 9회차', '1/1(토) 18:00','1/4(월) 18:00'])assert.equal(eventTargets(event({target}),rows).length,0);
  assert.deepEqual(eventTargets(event({target:'기간 내 전 회차'}),rows),rows.slice(0,3));
  assert.match(renderSessionEvents([event({target:''})]),/회차는 원문 확인/);
});
test('오후/오전 명시 또는 기존 표 단일 일치만 12시간제 해석',()=>{
  assert.deepEqual(eventTargets(event({target:'12/29(화) 8시, 1/1(금) 오후 2시'}),rows),[rows[0],rows[1]]);
  assert.deepEqual(eventTargets(event({target:'12/29(화) 8시'}),[]),[]);
  assert.deepEqual(eventTargets(event({target:'12/29(화) 8시'}),[rows[0],{date:'2026-12-29',time:'08:00'}]),[]);
});
test('캐스팅표 밖의 공식 회차는 별도 안내, 기존 회차는 중복 생성하지 않고 배우 추정 금지',()=>{
  const map=sessionEventMap([event({target:'1/1(금) 14:00, 1/1(금) 18:00'})],rows.slice(0,2),'2026-12-30');
  const html=renderEventOnlySessions(map,rows.slice(0,2),'2026-12-30');
  assert.match(html,/캐스팅 미확인/);assert.match(html,/2027\.01\.01 18:00/);assert.doesNotMatch(html,/14:00/);
  assert.equal(renderEventOnlySessions(map,rows,'2026-12-30'),'');
});
test('공식 원문, 유형, 내용, 조건은 목록에 표시하고 사용자 입력 마크업을 실행하지 않음',()=>{
  const html=renderSessionEvents([event({name:'<script>x</script>',types:['증정','사인회']})]);
  assert.match(html,/증정/);assert.match(html,/사인회/);assert.match(html,/엽서/);assert.match(html,/유료 예매자/);assert.match(html,/공식 원문 보기/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
});
