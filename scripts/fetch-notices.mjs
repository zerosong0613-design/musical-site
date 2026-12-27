// EMK Instagram collection is delegated to Muse운영팀(말랑이).
// This script only checks the independent official venue fallback.
import { readFile, writeFile } from 'node:fs/promises';
import {parseCaciNotices} from './lib/producer-notices.mjs';
import {isMuseEmkNotice} from './lib/notice-ownership.mjs';

const ROOT = new URL('../', import.meta.url);

const readJSON = async (path, fallback) => {
  try { return JSON.parse(await readFile(new URL(path, ROOT), 'utf8')); } catch { return fallback; }
};
const statuses = [{source:'EMK뮤지컬컴퍼니',account:'emk_musical',status:'delegated',owner:'Muse운영팀(말랑이)'}];
const get = async url => {
  const response = await fetch(url, { headers: {'user-agent':'Mozilla/5.0 (musical-site notice check)'}, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.text();
};

const { shows = [] } = await readJSON('data/shows.json', {});
const notices = JSON.parse(await readFile(new URL('data/notices.json',ROOT),'utf8'));
if(!Array.isArray(notices))throw Error('공지 원본 형식 오류: 기존 파일 유지');
let added = 0;

console.log('EMK 인스타그램: Muse운영팀(말랑이) 전담, 기존 원본 보존');

// Official venue fallback runs independently of the producer embed. Its coverage
// is limited to this production and current cards; it cannot certify all EMK shows.
const altUrl = 'https://www.caci.or.kr/home/ko/main';
try {
  const today = new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
  const show = shows.find(s=>s.id==='PF302516'&&s.to>=today);
  if(show) {
    const candidates=parseCaciNotices(await get(altUrl),show,today);
    const casts=candidates.filter(n=>n.kind!=='opening');
    for(const n of casts) {
      const idx=notices.findIndex(old=>old.id===n.id||old.url===n.url);
      if(idx>=0) {
        const old=notices[idx];
        if(isMuseEmkNotice(old))continue;
        if(old.title===n.title&&old.excerpt===n.excerpt)continue;
        notices[idx]={...n,id:old.id,verified:true};
      }else notices.push({...n,verified:true});
      added++;
    }
    statuses.push({source:'충무아트센터',url:altUrl,mt20id:show.id,status:'checked',notices:candidates.length,castingNotices:casts.length});
    console.log(`충무아트센터 공식 대체 경로: 관련 공지 ${candidates.length}건 · 캐스팅 공지 ${casts.length}건 확인 (레베카 한정)`);
  }
} catch(e) {
  statuses.push({source:'충무아트센터',url:altUrl,mt20id:'PF302516',status:'unavailable',error:e.message});
  console.error(`✗ 충무아트센터 공식 공지: ${e.message}`);
  process.exitCode=1;
}
await writeFile(new URL('data/producer-notice-status.json',ROOT),JSON.stringify({checkedAt:new Date().toISOString(),sources:statuses},null,1)+'\n');

if (added) {
  notices.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  await writeFile(new URL('data/notices.json', ROOT), JSON.stringify(notices, null, 1) + '\n');
}
console.log(`새 캐스팅 공지 ${added}건 (누적 ${notices.length}건)`);
