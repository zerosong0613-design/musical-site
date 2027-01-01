import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeOpenings, castingLink } from '../src/announcement-links.js';
import { normalizeAnnouncementShow, applyAnnouncements } from '../scripts/lib/announcements.mjs';
import { activeDiscounts, normalizeDiscountRegion } from '../src/discounts.js';
const pt={id:'ticketlink-66922',mt20id:'PF302677',title:'뮤지컬 <미세스 다웃파이어> - 평택 티켓오픈 안내',at:'2027-01-08 16:00',vendor:'티켓링크',url:'https://www.ticketlink.co.kr/help/notice/66922'};
test('평택 공지의 시간과 URL은 유지하고 서울 캐스팅 링크를 연결하지 않는다',()=>{
 const seoul={...pt,id:'ticketlink-66828',url:'https://www.ticketlink.co.kr/help/notice/66828',at:'2026-12-24 11:00'};
 const rows=mergeOpenings([pt,seoul],[]);
 assert.equal(rows.find(x=>x.id===pt.id).mt20id,null);
 assert.equal(rows.find(x=>x.id===pt.id).url,pt.url);
 assert.equal(castingLink(rows.find(x=>x.id===pt.id),new Map([['PF302677',{from:'2026-12-03',to:'2027-02-21'}]])),null);
 assert.equal(rows.find(x=>x.id===seoul.id).mt20id,'PF302677');
 const ann={...pt,id:'announcement-ceda745c13857611bef8',status:'verified',openings:[{at:pt.at,presale:false}],hasCasting:true};
 assert.equal(normalizeAnnouncementShow(ann).status,'review_needed');
 assert.equal(applyAnnouncements([ann],[pt],[]).openings[0].mt20id,null);
});
test('서울에 붙은 평택 할인 원본은 보류하고 서울의 실제 할인은 유지한다',()=>{
 const row={...pt,id:'ticketlink-66922-청소년할인',discountName:'청소년 할인',rate:'20%',status:'verified'};
 const valid={...row,id:'ticketlink-66828-청소년할인',url:'https://www.ticketlink.co.kr/help/notice/66828'};
 const normalized=normalizeDiscountRegion(row);
 assert.equal(normalized.mt20id,null);
 assert.equal(normalized.status,'review_needed');
 assert.equal(normalized.url,row.url);
 assert.deepEqual(activeDiscounts([row,valid],'2027-01-01').map(x=>x.id),[valid.id]);
});
