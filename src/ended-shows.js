const isoDay = /^\d{4}-\d{2}-\d{2}$/;

// 새 목록에 다시 나타난 번호는 공개 목록의 분류 여부와 관계없이 보관에서 뺀다.
export function reconcileEndedShows({ archived, previous, current, seenIds, today }) {
  const seen = new Set([...seenIds, ...current.map(s => s.id)]);
  const retained = new Map(archived.filter(s => !seen.has(s.id)).map(s => [s.id, s]));
  const missingUnfinished = [];
  for (const show of previous) {
    if (seen.has(show.id)) continue;
    if (!show.openrun && isoDay.test(show.to) && show.to < today) {
      retained.set(show.id, { ...show, droppedAt: today });
    } else {
      missingUnfinished.push(show);
    }
  }
  return {
    shows: [...retained.values()].sort((a,b) => a.id.localeCompare(b.id)),
    missingUnfinished,
  };
}
