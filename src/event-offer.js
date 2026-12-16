// TheaterEvent offers 의 availability·validFrom 을 정한다.
// validFrom 은 '처음 판매를 연 날'이어야 하므로 1차 티켓 오픈 일시(한국 시간)만 쓴다.
// 2차·3차·마지막처럼 나중 회차만 알면 처음 판매일을 모르는 것이라 지어내지 않고 뺀다.
const KST = at => {
  const m = String(at ?? '').match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  return m ? `${m[1]}T${m[2] ?? '00'}:${m[3] ?? '00'}:00+09:00` : null;
};

export function offerTiming(openings = [], now = new Date()) {
  const first = openings.filter(o => String(o?.round ?? '').trim() === '1차');
  const times = first.map(o => KST(o?.at)).filter(Boolean).sort();
  const validFrom = times[0] ?? null;
  const opened = times.some(t => new Date(t) <= now);
  const availability = validFrom && !opened ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock';
  return { availability, ...(validFrom ? { validFrom } : {}) };
}
