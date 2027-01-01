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
 'ticketlink-66879', 'nol-26018006', // 번개맨 시즌3: NOL 아동/가족 분류
 'ticketlink-66907', 'nol-26018095', // 트니트니: NOL 아동/가족, 티켓링크 영유아 놀이뮤지컬
 'ticketlink-66920', // 인터플롯 공식 어린이 가족 뮤지컬
 'ticketlink-66941', 'nol-26018259', // 환장 RPG: NOL 아동/가족극, 동일 용인 공연
]);
const FAMILY_PRODUCTIONS = [
 '타키포오몬스터전쟁의서막더좀비',
 '숲속100층짜리집',
 '베베핀뮤지컬두근두근새친구',
 '헬로카봇카봇크루가되어줘',
 '번개맨시즌3엄마아빠가사라진날',
 '트니트니뮤지컬트니와프렌즈꿈나라마법사',
 '소원을담은의류수거함',
 '김동희세계관환장RPG핵쟁이마왕과의대결',
];
// 어린이 캐릭터 공연: 제목에 캐릭터 이름이 있으면 가족 공연으로 본다
const KIDS_BRANDS = /아기상어|핑크퐁|뽀로로|꼬마버스타요|캐치티니핑|티니핑|브레드이발소|신비아파트|코코몽|로보카폴리|미니특공대|슈퍼윙스/;
export function isFamilyOpening({ id, title }) {
 if (FAMILY_OPENING_IDS.has(id)) return true;
 const name = String(title ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
 return /(?:어린이|가족|유아|아동|키즈)(?:뮤지컬|음악극|공연)/.test(name)
  || KIDS_BRANDS.test(name)
  || FAMILY_PRODUCTIONS.some(known => name.includes(known));
}

// 지방 공연 공지를 다른 지역의 기존 작품으로 잘못 연결하지 않는다.
// 확인된 원문 ID/URL과 잘못 연결된 서울 ID가 모두 일치할 때만 보류한다.
export function unlinkRegionalOpening(record) {
 const id = record.id ?? '';
 const url = record.url ?? record.sourceUrl ?? '';
 const incheon = record.mt20id === 'PF300974' && (
  id === 'ticketlink-66813' || id === 'announcement-7baecfe5b7a1852c48c5'
  || /^https:\/\/(?:[\w-]+\.)?ticketlink\.co\.kr\/help\/notice\/66813\/?(?:[?#]|$)/.test(url));
 const pyeongtaek = record.mt20id === 'PF302677' && (
  id === 'ticketlink-66922' || id === 'announcement-ceda745c13857611bef8' || id.startsWith('ticketlink-66922-')
  || /^https:\/\/(?:[\w-]+\.)?ticketlink\.co\.kr\/help\/notice\/66922\/?(?:[?#]|$)/.test(url));
 return incheon || pyeongtaek ? { ...record, mt20id: null } : record;
}
// 기존 수집기가 사용하던 함수명도 동일한 보호 규칙으로 유지한다.
export const unlinkIncheonOpening = unlinkRegionalOpening;

export function mergeOpenings(auto,manual) {
 auto=auto.map(unlinkIncheonOpening);manual=manual.map(unlinkIncheonOpening);
 const key=o=>`${o.mt20id??o.id}|${o.at}|${o.vendor}|${!!o.presale}`;
 // 같은 공식 공지 ID의 수동 확인은 오픈 시각·선예매 여부가 달라도 자동 원본보다 우선한다.
 const manualIds=new Set(manual.map(o=>o.id).filter(Boolean));
 const result=new Map(auto.filter(o=>!manualIds.has(o.id)).map(o=>[key(o),o]));for(const o of manual)result.set(key(o),o);
 return [...result.values()].filter(o=>!isFamilyOpening(o)).sort((a,b)=>a.at.localeCompare(b.at));
}
export function castingLink(opening,index) {
 const c=index.get(opening.mt20id);if(!c)return null;
 const from=opening.performanceFrom,to=opening.performanceTo;
 if(from&&to&&(c.to<from||c.from>to))return null;
 return `/show/${opening.mt20id}${from&&to?'?from='+from+'&to='+to:''}`;
}


// 같은 작품·같은 시각의 오픈은 예매처가 달라도 한 줄로 묶는다. 작품 번호가 없으면 제목의 괄호 속 이름으로 맞춘다.
const openingName = title => {
 const t = String(title ?? '').normalize('NFKC');
 // 작품 이름은 꺾쇠·낫표를 먼저 본다. 대괄호는 [서울]처럼 지역이나 행사 이름에도 쓰인다.
 const inside = t.match(/[〈<「『](.+?)[〉>」』]/)?.[1] ?? t.match(/[\[［](.+?)[\]］]/)?.[1] ?? t.replace(/뮤지컬|티켓\s*오픈|안내|\d+차|마지막/g, '');
 return inside.replace(/[^\p{L}\p{N}]/gu, '');
};
export function groupOpenings(list) {
 const groups = new Map();
 for (const o of list) {
  const key = `${o.mt20id || openingName(o.title)}|${o.at}|${!!o.presale}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(o);
 }
 return [...groups.values()].map(items => {
  const first = items[0];
  const pick = field => items.find(o => o[field])?.[field];
  return {
   ...first,
   mt20id: pick('mt20id') ?? first.mt20id,
   items,
   vendors: [...new Set(items.map(o => o.vendor).filter(Boolean))],
   round: [...new Set(items.map(o => o.round).filter(Boolean))].join('·'),
   performanceFrom: pick('performanceFrom'), performanceTo: pick('performanceTo'),
   exclusive: items.length === 1 && !!first.exclusive,
  };
 });
}
