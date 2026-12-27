// 제작사 홈페이지에 실린 자사 인스타그램 피드 → data/notices.json
// 인스타그램에는 직접 접근하지 않는다. 제작사 홈페이지 한 장만 읽는다.
// 캐스팅 관련 글만 남기고, 본문은 앞부분 발췌와 원문 링크만 저장한다.
// 사용: node scripts/fetch-notices.mjs [--all]   (--all: 걸러지기 전 글 전체를 화면에 출력)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import {parseEmbeddedFeed,noticeKind,parseCaciNotices} from './lib/producer-notices.mjs';

const ROOT = new URL('../', import.meta.url);
const SHOW_ALL = process.argv.includes('--all');

// 홈페이지에 Smash Balloon 인스타그램 피드(sbi_item)를 싣는 제작사만 해당한다.
const SOURCES = [
  { account: 'emk_musical', name: 'EMK뮤지컬컴퍼니', url: 'https://emkmusical.com/' },
];

const readJSON = async (path, fallback) => {
  try { return JSON.parse(await readFile(new URL(path, ROOT), 'utf8')); } catch { return fallback; }
};
const statuses = [];
const get = async url => {
  const response = await fetch(url, { headers: {'user-agent':'Mozilla/5.0 (musical-site notice check)'}, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.text();
};

const { shows = [] } = await readJSON('data/shows.json', {});
const notices = await readJSON('data/notices.json', []);
const known = new Set(notices.map(n => n.id));
let added = 0;

for (const src of SOURCES) {
  let posts;
  try {
    posts = parseEmbeddedFeed(await get(src.url));
    if (!posts.length) throw new Error('인스타그램 피드를 찾지 못했습니다(홈페이지 구조가 바뀌었을 수 있음)');
  } catch (e) {
    console.error(`✗ ${src.name}: ${e.message}`);
    statuses.push({source:src.name,url:src.url,status:'unavailable',error:e.message});
    process.exitCode = 1;
    continue;
  }
  statuses.push({source:src.name,url:src.url,status:'checked',posts:posts.length,matchingNotices:posts.filter(p=>noticeKind(p.text)).length});
  console.log(`${src.name}: 최신 글 ${posts.length}개 확인`);

  for (const p of posts) {
    const kind = noticeKind(p.text);
    if (SHOW_ALL) console.log(`  ${kind ? '●' : '·'} ${p.at?.slice(0, 16)} ${p.id} ${p.text.replace(/\n/g, ' ').slice(0, 70)}`);
    if (!kind || known.has(p.id)) continue;

    // KOPIS 제목의 "[서울]", "(Musical ...)" 꼬리표는 떼고 맞춘다.
    const show = shows.find(s => p.text.includes(s.title.replace(/\s*[\[(].*$/, '')));
    notices.push({
      id: p.id, account: src.account, source: src.name, kind,
      at: p.at, url: p.url, mt20id: show?.id ?? null,
      excerpt: p.text.replace(/\n/g, ' ').slice(0, 140),
      multi: p.multi, text: p.text, images: p.image ? [p.image] : [],
    });
    known.add(p.id);
    added++;
    console.log(`  + [${kind}] ${p.url} ${show?.title ?? '(작품 미지정)'}`);

    // 표 변환용으로 첫 장을 받아 둔다. 주소가 금방 만료되므로 지금 받아야 한다.
    if (kind === 'schedule' && /^https:\/\//.test(p.image)) {
      try {
        const img = await fetch(p.image, { signal: AbortSignal.timeout(20000) });
        if (!img.ok) throw new Error(`HTTP ${img.status}`);
        await mkdir(new URL('inbox/', ROOT), { recursive: true });
        await writeFile(new URL(`inbox/${src.account}_${p.id}.jpg`, ROOT), Buffer.from(await img.arrayBuffer()));
        console.log(`    이미지 저장: inbox/${src.account}_${p.id}.jpg${p.multi ? ' (여러 장짜리 글: 나머지는 원문에서 직접 저장)' : ''}`);
      } catch (e) {
        console.log(`    이미지 저장 실패: ${e.message}`);
      }
    }
  }
}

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
        if(old.title===n.title&&old.excerpt===n.excerpt)continue;
        notices[idx]={...n,id:old.id,verified:true};
      }else notices.push({...n,verified:true});
      known.add(n.id); added++;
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
