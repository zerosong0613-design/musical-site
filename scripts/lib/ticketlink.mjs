// 티켓링크 응답(배역별 배우 목록 + 회차별 출연자) → 회차표.
const kst = ms => new Date(ms + 9 * 3600e3).toISOString();

export function scheduledRounds(actors, rounds) {
  const allRoles = [...new Set(actors.map(a => a.productCastRoleName))];
  const roleOf = new Map(actors.map(a => [a.productCastActorId, a.productCastRoleName]));
  const byTime = new Map();
  for (const round of rounds) {
    const at = kst(round.schedule?.startDatetime ?? round.productDate);
    const cast = new Map();
    for (const a of round.scheduleActorList ?? []) {
      const role = roleOf.get(a.productCastActorId);
      if (role) cast.set(role, [...(cast.get(role) ?? []), a.personName.trim()]);
    }
    byTime.set(at.slice(0, 16), { date: at.slice(0, 10), time: at.slice(11, 16), cast });
  }
  // 어느 회차에도 출연자가 없는 배역은 예매처가 일정을 공개하지 않은 것이므로 표에서 뺀다.
  // 일부 회차에만 비어 있으면 아직 정해지지 않은 회차로 보고 그 회차만 뺀다.
  const roles = allRoles.filter(role => [...byTime.values()].some(r => r.cast.has(role)));
  const complete = [...byTime.values()].filter(r => roles.length && roles.every(role => r.cast.has(role)));
  return {
    roles,
    missingRoles: allRoles.filter(role => !roles.includes(role)),
    skipped: byTime.size - complete.length,
    shows: complete.map(r => ({ date: r.date, time: r.time, cast: roles.map(role => r.cast.get(role).join('·')) })),
  };
}
