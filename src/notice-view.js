// 캐스팅 공지 화면에 쓰는 글 다듬기와 날짜 묶기. 빌드(scripts/build-site.mjs)와 화면(app.js)이 함께 쓴다.

const KST = 9 * 3600e3;
const kstDate = at => new Date(new Date(at).getTime() + KST);
// 한국 날짜 'YYYY-MM-DD'
export const kstDay = at => kstDate(at).toISOString().slice(0, 10);

// 출처는 예매처 이름만 남긴다: '티켓링크 캐스팅 일정 (예매 가능한 남은 회차 기준)' → '티켓링크'
export function noticeSource(source) {
  return String(source ?? '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s*(?:공식\s*)?캐스팅\s*(?:일정|스케줄)(?:\s*이미지)?.*$/, '')
    .trim();
}

// 작품을 찾지 못한 공지의 제목: 예매처 꼬리와 판매 꼬리표를 뗀다.
export function noticeFallbackTitle(title) {
  return String(title ?? '')
    .replace(/\s*[|｜]\s*(?:티켓링크|멜론티켓|멜론 티켓|인터파크|NOL 티켓|예스24)\s*$/, '')
    .replace(/^(?:\s*\[[^\]]*\]\s*)+/, '')
    .trim();
}

// 홍보 문구나 관람 안내처럼 캐스팅 정보가 아닌 발췌는 구분해 빼고 보여 주지 않는다.
const NOT_CASTING = /!|컴백|선보일 예정|만날 수 있|만나 볼|동선 등으로 인해|불편함이 있을 수|예매하시기/;

// 발췌 다듬기: 잘린 머리('캐스팅]', '출연진 [캐스팅]', '* CAST')를 떼고 구분 기호를 가운뎃점으로 맞춘다.
export function noticeExcerpt(text) {
  const t = String(text ?? '')
    .replace(/^\s*(?:출연진\s*)?\[?\s*캐스팅\s*\]\s*/, '')
    .replace(/^\s*[-*]?\s*CAST\s*/i, '')
    .replace(/\s*(?:┃|\||｜|ᅵ|ㅣ|ￜ)\s*/g, ' · ')
    .replace(/\s+l\s+/g, ' · ')
    .replace(/\s*​\s*/g, ' ')
    .replace(/^[\s·*-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || NOT_CASTING.test(t)) return '';
  return t;
}

// 같은 한국 날짜의 공지를 한 묶음으로. 목록은 이미 최신순이라고 본다.
export function groupNoticesByDay(list) {
  const groups = [];
  for (const n of list) {
    const day = kstDay(n.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(n);
    else groups.push({ day, items: [n] });
  }
  return groups;
}

// 최근 14일(오늘 포함) 묶음과 그보다 이전 묶음으로 나눈다. 최근 것이 하나도 없으면 모두 최근으로 본다.
export function splitRecentNoticeGroups(groups, today, days = 14) {
  const cut = new Date(`${today}T00:00:00Z`);
  cut.setUTCDate(cut.getUTCDate() - (days - 1));
  const from = cut.toISOString().slice(0, 10);
  const recent = groups.filter(g => g.day >= from);
  if (!recent.length) return { recent: groups, older: [] };
  return { recent, older: groups.filter(g => g.day < from) };
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 날짜 머리글 HTML: '12/16 <span class="day d3">수</span>'
export function noticeDayLabel(day) {
  const d = new Date(`${day}T00:00:00Z`);
  const w = d.getUTCDay();
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} <span class="day d${w}">${DAYS[w]}</span>`;
}
