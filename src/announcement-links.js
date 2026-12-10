// 판매기간 연결과 수동 입력 우선 병합.
// PC→모바일 이동 안내가 작품 번호를 버리지 않도록 상세 주소로 직접 연결한다.
export function mobileVendorUrl(url, isPhone = false) {
 if(!isPhone)return url;
 let u;try{u=new URL(url);}catch{return url;}
 if(u.hostname==='ticket.clipservice.co.kr'&&u.pathname.toLowerCase()==='/clipservice/ticket/showdetail') {
  const id=u.searchParams.get('playNum');
  if(/^\d+$/.test(id??''))return `https://m-ticket.clipservice.co.kr/Play/PlayDetail?playNum=${id}`;
 }
 const id=url.match(/^https:\/\/ticket\.yes24\.com\/New\/Notice\/NoticeMain\.aspx#id=(\d+)$/)?.[1];
 return id?`https://m.ticket.yes24.com/Notice/Detail.aspx?bid=${id}`:url;
}
// 표기가 없는 가족 공연은 공식 예매처에서 확인한 작품명·공지 ID만 제외한다.
// KOPIS 미등록, 관람 연령, '캣츠' 자체는 제외 근거가 아니다.
const FAMILY_OPENING_IDS = new Set([
 'nol-26017604', 'yes24-18964', // 수원 타키포오: 동일 공연의 두 예매처
 'nol-26013994', 'ticketlink-66691', // 숲속 100층짜리 집, 베베핀
 'nol-26017292', 'ticketlink-66671', // 수원 헬로카봇
 'ticketlink-66597', // 어린이뮤지컬 캣츠 (내한공연과 별개)
]);
const FAMILY_PRODUCTIONS = [
 '타키포오몬스터전쟁의서막더좀비',
 '숲속100층짜리집',
 '베베핀뮤지컬두근두근새친구',
 '헬로카봇카봇크루가되어줘',
];
export function isFamilyOpening({ id, title }) {
 if (FAMILY_OPENING_IDS.has(id)) return true;
 const name = String(title ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
 return /(?:어린이|가족|유아|아동|키즈)(?:뮤지컬|음악극|공연)/.test(name)
  || FAMILY_PRODUCTIONS.some(known => name.includes(known));
}

export function mergeOpenings(auto,manual) {
 const key=o=>`${o.mt20id??o.id}|${o.at}|${o.vendor}|${!!o.presale}`;
 const result=new Map(auto.map(o=>[key(o),o]));for(const o of manual)result.set(key(o),o);
 return [...result.values()].filter(o=>!isFamilyOpening(o)).sort((a,b)=>a.at.localeCompare(b.at));
}
export function castingLink(opening,index) {
 const c=index.get(opening.mt20id);if(!c)return null;
 const from=opening.performanceFrom,to=opening.performanceTo;
 if(from&&to&&(c.to<from||c.from>to))return null;
 return `/show/${opening.mt20id}${from&&to?'?from='+from+'&to='+to:''}`;
}

