import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEmbeddedFeed,noticeKind,parseCaciNotices} from '../scripts/lib/producer-notices.mjs';
const item = (id,alt) => `<div data-date='1798092032' class='sbi_type_carousel sbi_item'><div><a data-full-res="https://example.org/a.jpg" class="sbi_photo" href="https://www.instagram.com/p/${id}/"><img src="abc" alt="${alt}"></a></div></div>`;
test('reads valid embedded posts irrespective of attribute order, deduplicates and rejects empty shells',()=>{
 const a=item('id1','레베카 캐스팅 스케줄 공개');
 assert.equal(parseEmbeddedFeed(a+a).length,1);
 assert.equal(parseEmbeddedFeed(a)[0].multi,true);
 assert.equal(parseEmbeddedFeed(a)[0].id,'id1');
 assert.deepEqual(parseEmbeddedFeed('<div id="sbi_images"></div>'),[]);
});
test('distinguishes valid posts with no new notices from unavailable feed',()=>{
 assert.equal(noticeKind('캐스트들의 성탄절 인사'),null);
 assert.equal(noticeKind('[EVENT] 캐스팅 보드 인증'),null);
 assert.equal(noticeKind('2028 벤허 오디션 일정'),null);
 assert.equal(noticeKind('캐스팅 스케줄 추후 공지 예정'),null);
 assert.equal(noticeKind('레베카 캐스팅 변경 안내'),'change');
 assert.equal(noticeKind('레베카 캐스팅 스케줄 공개'),'schedule');
});
const show={id:'PF302516',venue:'충무아트센터 (대극장)',to:'2027-03-14'};
const row=(id,title,date='2026.12.26')=>({ArticleID:id,Title:title,Contents:'<p>공식 공지 본문</p>',CreateDate:date});
const page=rows=>'data: '+JSON.stringify({NoticeTitles:rows})+',\n';
test('venue fallback parses exact production notices and refuses malformed data or wrong production',()=>{
 const rows=[row(123,'뮤지컬 <레베카> 캐스팅 변경 공지'),row(124,'뮤지컬 <레베카> 4차 티켓오픈 안내'),row(125,'뮤지컬 <다른 작품> 캐스팅 변경 공지'),row(126,'뮤지컬 <레베카> 캐스팅 변경 공지','2024.01.01'),row(127,'뮤지컬 <레베카> 캐스팅 변경 공지','2027.01.01')];
 const result=parseCaciNotices(page(rows),show,'2026-12-27');
 assert.deepEqual(result.map(n=>[n.id,n.kind]),[['caci-123','change'],['caci-124','opening']]);
 assert.equal(result[0].url,'https://www.caci.or.kr/community/ko/notice/123');
 assert.equal(result[0].mt20id,show.id);
 assert.deepEqual(parseCaciNotices(page([]),show,'2026-12-27'),[]);
 assert.deepEqual(parseCaciNotices(page(rows),{...show,id:'wrong'},'2026-12-27'),[]);
 assert.throws(()=>parseCaciNotices('<html>error</html>',show,'2026-12-27'),/구조 미확인/);
});
import {officialCastingLinks} from '../src/official-casting-sources.js';
test('official links are scoped to exact productions, not other seasons or missing IDs',()=>{
 assert.match(officialCastingLinks('PF302516',String),/performance\/2555.*26013993/);
 assert.match(officialCastingLinks('PF308634',String),/SN=76572.*26017078/);
 assert.equal(officialCastingLinks('PF294946',String),'');
});
