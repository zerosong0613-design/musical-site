// Verified official current-production pages. Links only: a production page
// or seller's casting tab is not itself a confirmed new session notice.
const sources={
 PF302516:[{label:'충무아트센터 공연 안내',url:'https://www.caci.or.kr/product/ko/performance/2555'},{label:'NOL 캐스팅·공지 확인',url:'https://nol.yanolja.com/ticket/products/26013993'}],
 PF308634:[{label:'예술의전당 공연 안내',url:'https://www.sac.or.kr/site/main/show/show_view?SN=76572'},{label:'NOL 캐스팅·공지 확인',url:'https://nol.yanolja.com/ticket/products/26017078'}],
};
export function officialCastingLinks(id,esc) {
 const links=sources[id];
 return links?.length ? `<p class="note official-links"><span>최신 공식 안내</span>${links.map(l=>`<a class="link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</p>` : '';
}
