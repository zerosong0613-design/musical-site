import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSiteUpdates} from '../scripts/lib/site-updates.mjs';
test('최신 운영 공지만 펼쳐 두고 지난 공지는 중복 본문 없이 닫힌 details에 보존한다',()=>{
 const html=renderSiteUpdates([
  {id:'today',date:'2026-12-28',title:'오늘 수정',groups:[{title:'개선',items:[['오늘','오늘 본문']]}]},
  {id:'yesterday',date:'2026-12-27',title:'이전 수정',groups:[{title:'개선',items:[['이전','지난 본문']]}]}
 ]);
 assert.match(html,/<section id="today">[\s\S]*오늘 본문[\s\S]*<\/section>/);
 assert.match(html,/<details class="update-record" id="yesterday">[\s\S]*<summary>.*이전 수정.*<\/summary>[\s\S]*지난 본문[\s\S]*<\/details>/);
 assert.doesNotMatch(html,/<details[^>]*\bopen\b/);
 assert.equal((html.match(/지난 본문/g)||[]).length,1);
});

test('운영 공지는 전체 라벨 및 본문 문자열을 유지한다',async()=>{
 const {readFile}=await import('node:fs/promises');
 const items=JSON.parse(await readFile(new URL('../data/site-notices.json',import.meta.url),'utf8'));
 for(const n of items)for(const g of n.groups??[])for(const pair of g.items??[]){
  assert.ok(Array.isArray(pair)&&pair.length===2&&pair.every(x=>typeof x==='string'&&x.length>0),n.id);
 }
 const html=renderSiteUpdates(items);
 assert.match(html,/브라더스 까라마조프 프리뷰/);
 assert.match(html,/소원을 담은 의류수거함/);
});
