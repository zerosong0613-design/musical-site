// 작품 페이지 TheaterEvent 구조화 데이터의 performer 값.
// 구글은 performer를 권장 항목으로 보고, 없으면 Search Console에 "'performer' 입력란이 누락되었습니다"를 띄운다.
// 1) 공개 캐스팅표의 배우 → 2) KOPIS 출연진 → 3) 배우 이름이 없으면 제작사를 공연 단체(PerformingGroup)로.
// 셋 다 없으면 빈 배열 대신 항목을 아예 넣지 않는다(빈 값은 오류로 잡힌다).

// 한 칸에 '·'나 '/'로 여러 배우가 묶여 있으면(앙상블 배역) 한 사람씩 나눈다.
const splitNames = list => list
  .flatMap(n => String(n ?? '').split(/\s*[,·/]\s*/))
  .map(n => n.replace(/\s*(?:등|외)\s*$/, '').trim())
  .filter(n => n && !/^(?:미정|tba|-)$/i.test(n));

const companyName = n => n.replace(/^\s*(?:\(주\)|㈜|주식회사)\s*/, '').replace(/\s*(?:\(주\)|㈜|주식회사)\s*$/, '').trim();

export function eventPerformers({ actors = [], cast = '', producer = '' } = {}, limit = 40) {
  const names = [...new Set(splitNames(actors.length ? actors : [cast]))].slice(0, limit);
  if (names.length) return names.map(name => ({ '@type': 'Person', name }));
  const groups = [...new Set(String(producer ?? '').split(/\s*,\s*/).map(companyName).filter(Boolean))];
  return groups.map(name => ({ '@type': 'PerformingGroup', name }));
}
