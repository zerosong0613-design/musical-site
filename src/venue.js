// KOPIS 공연장 이름은 "시설 (관)" 꼴이다. 관 이름이 시설 이름과 같으면 "NH아트홀 (NH아트홀)"처럼 겹쳐 보이므로 괄호를 뺀다.
const squash = s => s.normalize('NFKC').replace(/\s+/g, '');
export function venueName(venue) {
  const v = String(venue ?? '').trim();
  if (!v.endsWith(')')) return v;
  // 맨 끝 괄호와 짝이 맞는 여는 괄호를 찾는다(시설 이름 안에도 괄호가 있을 수 있다).
  let depth = 0, open = -1;
  for (let i = v.length - 1; i >= 0; i--) {
    if (v[i] === ')') depth++;
    else if (v[i] === '(' && --depth === 0) { open = i; break; }
  }
  if (open <= 0) return v;
  const outer = v.slice(0, open).trim(), inner = v.slice(open + 1, -1).trim();
  if (!outer || !inner) return v;
  return squash(outer) === squash(inner) || squash(outer).startsWith(squash(inner)) ? outer : v;
}
