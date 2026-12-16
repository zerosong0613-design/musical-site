// 작품 페이지 TheaterEvent 구조화 데이터의 organizer 값.
// 구글은 organizer를 권장 항목으로 보고, 없으면 Search Console에 "'organizer' 입력란이 누락되었습니다"를 띄운다.
// KOPIS 공연 상세의 회사 칸을 이 순서로 본다: 주최(entrpsnmH) → 주관(entrpsnmS) → 제작사(entrpsnmP)
// → 기획제작사(entrpsnm) → 기획사(entrpsnmA). 직접 넣은 organizer가 있으면 그것이 먼저다.
// 모두 비어 있으면 null을 돌려주고, 항목을 아예 넣지 않는다(지어내지 않는다. 빈 값은 오류로 잡힌다).

const companyName = n => String(n ?? '')
  .replace(/^\s*(?:\(주\)|㈜|\(재\)|\(사\)|주식회사)\s*/, '')
  .replace(/\s*(?:\(주\)|㈜|주식회사)\s*$/, '')
  .trim();

const names = value => [...new Set(String(value ?? '').split(/\s*,\s*/).map(companyName).filter(n => n && !/^(?:미정|tba|-)$/i.test(n)))];

export const ORGANIZER_FIELDS = ['organizer', 'host', 'supervisor', 'producer', 'company', 'planner'];

export function eventOrganizer(show = {}) {
  for (const field of ORGANIZER_FIELDS) {
    const list = names(show?.[field]);
    if (!list.length) continue;
    const orgs = list.map(name => ({ '@type': 'Organization', name }));
    return orgs.length === 1 ? orgs[0] : orgs;
  }
  return null;
}
