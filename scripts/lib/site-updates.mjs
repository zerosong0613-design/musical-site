// 최신 공지는 펼쳐 두고 이전 공지는 날짜·제목만 보이는 네이티브 접기 목록으로 남긴다.
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stamp = n => `<time datetime="${esc(n.date)}">${esc(String(n.date).replaceAll('-','.'))}</time>`;
const groups = n => (n.groups??[]).map(g => `<h3>${esc(g.title)}</h3><dl>${(g.items??[]).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`).join('');
export function renderSiteUpdates(notices) {
  const [latest,...past] = notices;
  return `<article class="about updates" data-static-page>
    <h1>운영 공지</h1>
    ${latest?`<section id="${esc(latest.id)}">
      <h2>${esc(latest.title)}</h2><p class="note">${stamp(latest)}</p>${groups(latest)}
    </section>`:'<p class="empty">운영 공지가 없습니다.</p>'}
    ${past.length?`<div class="updates-archive" aria-label="지난 수정 공지">
      <h2>지난 수정 기록</h2><p class="note">날짜와 제목을 누르면 수정 내용을 볼 수 있어요.</p>
      ${past.map(n=>`<details class="update-record" id="${esc(n.id)}">
        <summary>${stamp(n)} <span>${esc(n.title)}</span></summary>
        <div class="update-record-body">${groups(n)}</div>
      </details>`).join('')}
    </div>`:''}
  </article>`;
}
