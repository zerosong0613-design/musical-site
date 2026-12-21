import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { reconcileEndedShows } from '../src/ended-shows.js';

test('종료일이 지난 비오픈런만 추가하고 재등장하면 보관에서 제거한다', () => {
  const show = (id, to, extra = {}) => ({ id, to, ...extra });
  const expired = show('PF1', '2026-12-20', { cast: '출연자' });
  const old = show('PF2', '2026-10-01', { droppedAt: '2026-10-02' });
  const back = show('PF3', '2026-10-01');
  const rawBack = show('PF4', '2026-10-01');
  const stillToday = show('PF5', '2026-12-21');
  const future = show('PF6', '2026-12-22');
  const openrun = show('PF7', '2026-12-20', { openrun: true });
  const unknown = show('PF8', '');
  const { shows, missingUnfinished } = reconcileEndedShows({
    archived: [{ ...expired, cast: '이전 기록' }, old, back, rawBack],
    previous: [expired, stillToday, future, openrun, unknown],
    current: [back], seenIds: ['PF4'], today: '2026-12-21',
  });
  assert.deepEqual(shows, [{ ...expired, droppedAt: '2026-12-21' }, old]);
  assert.deepEqual(missingUnfinished, [stillToday, future, openrun, unknown]);
});

test('종료 페이지는 별도 HTML이며 사이트맵·목록·구조화 일정에서 제외된다', async t => {
  const fixture = await mkdtemp(join(tmpdir(), 'musical-ended-test-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  for (const path of ['src', 'scripts', 'data', 'index.html', 'package.json', 'config.json',
    'og.png', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png',
    'icon-192.png', 'icon-512.png', 'site.webmanifest']) {
    await cp(new URL(`../${path}`, import.meta.url), join(fixture, path), { recursive: true });
  }
  const finished = { id:'PF999901', title:'테스트 작품 [옛 극장]', from:'2020-01-01', to:'2020-02-01',
    venue:'옛 극장', cast:'테스트 배우', producer:'테스트 제작사', droppedAt:'2020-02-02',
    links:[{ name:'예매처', url:'https://example.org/book' }] };
  const alias = { ...finished, id:'PF999902' };
  const current = { ...finished, id:'PF999903', title:'테스트 작품 [새 극장]',
    from:'2000-01-01', to:'2099-01-01', area:'서울', seats:500, child:'N' };
  const data = await readFile(join(fixture, 'data/shows.json'), 'utf8').then(JSON.parse);
  data.shows.push(current);
  await writeFile(join(fixture, 'data/shows.json'), JSON.stringify(data));
  await writeFile(join(fixture, 'data/ended-shows.json'), JSON.stringify({ shows:[finished, alias] }));
  await writeFile(join(fixture, 'data/show-aliases.json'), JSON.stringify({ [alias.id]:current.id }));
  execFileSync(process.execPath, ['scripts/build-site.mjs'], { cwd:fixture });
  const read = f => readFile(join(fixture, 'dist', f), 'utf8');
  const page = await read(`show/${finished.id}.html`);
  assert.match(page, /data-ended-show="PF999901"/);
  assert.match(page, /이 공연은 2020\.02\.01에 끝났어요/);
  assert.match(page, /rel="canonical" href="[^"]+\/show\/PF999901"/);
  assert.match(page, /href="\/show\/PF999903">지금 공연 중인/);
  assert.match(page, /테스트 제작사/);
  assert.doesNotMatch(page, /example\.org\/book|네이버에서 캐스팅 일정|name="robots" content="noindex"/);
  const jsonLd = [...page.matchAll(/application\/ld\+json">([^<]+)/g)].map(m => JSON.parse(m[1]));
  assert.deepEqual(jsonLd.map(x => x['@type']), ['BreadcrumbList']);
  for (const f of ['sitemap.xml', 'llms.txt', 'index.html'])
    assert.doesNotMatch(await read(f), /PF999901|PF999902/);
  const redirected = await read(`show/${alias.id}.html`);
  assert.match(redirected, /http-equiv="refresh"[^>]+\/show\/PF999903/);
  assert.doesNotMatch(redirected, /data-ended-show/);
});
