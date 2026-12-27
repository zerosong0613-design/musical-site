// Public producer/venue sources only. Parse data, never execute page scripts.
import {cleanMarkupText} from '../../src/source-content.js';

const decode = s => String(s??'').replace(/<br\s*\/?>/gi,'\n').replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n))).replace(/&amp;|&quot;|&lt;|&gt;|&nbsp;/g,s=>({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&nbsp;':' '})[s]);
const plain = s => decode(s).normalize('NFKC').replace(/⠀/g,' ').replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim();
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1].toLowerCase(),m[2]??m[3]]));

export function parseEmbeddedFeed(html) {
  const items=[...html.matchAll(/<div\b(?:[^>'"]|"[^"]*"|'[^']*')*>/gi)].filter(m=>attrs(m[0]).class?.split(/\s+/).includes('sbi_item'));
  const seen=new Set(), posts=[];
  for (let i=0;i<items.length;i++) {
    const tag=attrs(items[i][0]), body=html.slice(items[i].index+items[i][0].length,items[i+1]?.index??html.length);
    const links=[...body.matchAll(/<a\b(?:[^>'"]|"[^"]*"|'[^']*')*>/gi)].map(m=>attrs(m[0]));
    const photo=links.find(a=>a.class?.split(/\s+/).includes('sbi_photo')&&/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+\/?$/.test(a.href??''));
    const id=photo?.href.match(/instagram\.com\/(?:p|reel)\/([\w-]+)/)?.[1];
    if(!id||seen.has(id))continue;
    const text=plain([...body.matchAll(/<img\b(?:[^>'"]|"[^"]*"|'[^']*')*>/gi)].map(m=>attrs(m[0])).find(a=>a.alt)?.alt);
    const date=Number(tag['data-date']);
    if(!text||!Number.isFinite(date)||date<=0)continue;
    seen.add(id);
    posts.push({id,url:photo.href,at:new Date(date*1000).toISOString(),text,image:decode(photo['data-full-res']??''),multi:tag.class.split(/\s+/).includes('sbi_type_carousel')});
  }
  return posts;
}

// General promotion, auditions, audience events and vague future announcements are not cast notices.
export function noticeKind(text) {
  const s=String(text??'').normalize('NFKC');
  if(/오디션|\[EVENT\]|관람\s*인증|캐스팅\s*보드.*(?:이벤트|추억)/i.test(s))return null;
  if(/(?:캐스팅|캐스트|스케줄|배우)\s*변경|변경\s*캐스팅/.test(s))return 'change';
  if(/(?:캐스팅|캐스트)\s*(?:스케줄|일정)[^.!?\n]{0,30}(?:추후|별도|예정)[^.!?\n]{0,20}(?:공지|공개|발표)/.test(s))return /티켓\s*오픈|예매\s*오픈/i.test(s)?'opening':null;
  if(/(?:캐스팅|캐스트)\s*(?:스케줄|일정)|casting\s*schedule/i.test(s))return 'schedule';
  if(/(?:캐스팅|캐스트)\s*(?:공개|발표|라인업)|출연진\s*(?:공개|발표)/.test(s))return 'roster';
  if(/티켓\s*오픈|예매\s*오픈|ticket\s*open/i.test(s))return 'opening';
  return null;
}

// CACI renders the current notice cards from an inline JSON object. The public
// homepage carries the article body and date too, so no login or secondary API
// calls are required. A missing/invalid object is different from an empty list.
export function parseCaciNotices(html, show, today) {
  const match=String(html).match(/\bdata:\s*(\{[^\r\n]*"NoticeTitles"\s*:\s*\[[^\r\n]*\})\s*,?\s*(?:\r?\n|$)/);
  if(!match)throw Error('충무아트센터 공식 공지 목록 구조 미확인');
  const rows=JSON.parse(match[1]).NoticeTitles;
  if(!Array.isArray(rows))throw Error('충무아트센터 공식 공지 목록 구조 미확인');
  if(show?.id!=='PF302516'||!show.venue?.includes('충무아트센터')||show.to<today)return [];
  const seen=new Set(), result=[];
  for(const row of rows) {
    const title=plain(row.Title), body=cleanMarkupText(row.Contents);
    const date=String(row.CreateDate??'').replaceAll('.','-');
    // Exact venue and current production. Exclude older seasons, other works,
    // deleted rows and a generic product/roster page as a substitute for a notice.
    if(row.IsDeleted||!/^\d+$/.test(String(row.ArticleID))||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'2026-09-01'||date>today||!/(?:뮤지컬\s*[<〈《\[]\s*레베카\s*[>〉》\]]|^레베카\s)/.test(title)||!body)continue;
    const kind=noticeKind(title);
    if(!kind||seen.has(row.ArticleID))continue;
    seen.add(row.ArticleID);
    result.push({id:'caci-'+row.ArticleID,source:'충무아트센터',kind,title,at:date+'T00:00:00+09:00',url:'https://www.caci.or.kr/community/ko/notice/'+row.ArticleID,mt20id:show.id,excerpt:body.slice(0,140),text:title+' '+body,images:[]});
  }
  return result;
}
