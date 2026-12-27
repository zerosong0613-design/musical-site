// 캐스팅표가 비었거나 일부 구간만 있을 때, 네이버 검색의 캐스팅 일정으로 안내한다.
// 네이버 화면을 긁어 오지 않고 링크로만 보낸다(이용약관·원출처 존중). 빌드와 브라우저가 같이 쓴다.

// 상설 공연(KOPIS 오픈런)은 회차별 스케줄표를 공개하지 않는다. 표를 확보한 작품은 상설로 보지 않는다.
export const isResident = (s, hasCasting) => Boolean(s?.openrun) && !hasCasting;

export const naverCastingUrl = s => `https://search.naver.com/search.naver?query=${encodeURIComponent(`뮤지컬 ${s.title} 캐스팅 일정`)}`;

const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// 무엇이 비었는지: resident(상설이라 스케줄표 자체가 없음) · none(표 없음) · expired(공개 회차가 모두 지남) · partial(공연은 이어지는데 표가 먼저 끝남)
export function castingGap(show, casting, today) {
  if (show.to && show.to < today) return null;
  const rows = casting?.shows ?? [];
  if (!rows.length) return { kind: isResident(show, false) ? 'resident' : 'none' };
  const last = rows.at(-1).date;
  if (last < today) return { kind: 'expired', last };
  if (show.to && last < show.to && !show.openrun) return { kind: 'partial', last };
  return null;
}

const MESSAGES = {
  resident: () => '상설 공연이라 회차별 스케줄표가 없어요.',
  none: () => '아직 회차별 캐스팅표를 모으지 못했어요.',
  expired: g => `${md(g.last)}까지 모은 캐스팅표는 모두 지난 회차예요.`,
  partial: g => `여기엔 ${md(g.last)}까지의 캐스팅만 있어요.`,
};

// esc는 호출하는 쪽의 HTML 이스케이프 함수를 받는다.
export function castingGapHtml(show, gap, esc) {
  if (!gap) return '';
  if (gap.kind === 'resident') return `<p class="note casting-gap casting-gap-resident" role="note">${esc(MESSAGES.resident())}</p>`;
  return `<p class="note casting-gap casting-gap-${gap.kind}" role="note">${esc(MESSAGES[gap.kind](gap))}
      <a class="link" href="${esc(naverCastingUrl(show))}" target="_blank" rel="noopener">네이버에서 캐스팅 일정 보기 ↗</a></p>`;
}
