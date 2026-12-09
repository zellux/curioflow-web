import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { extractArticle, indexWithArticle, newIndex } from './article.mjs';
import { githubPublisher } from './github.mjs';
import { createCaptureServer } from './server.mjs';

const key = 'test-only-pairing-value-not-real';
const fixture = {
  url: 'https://example.org/field-notes?session=not-public#paragraph', title: 'Field notes',
  html: `<title>Field notes</title><article><h1>Field notes</h1><p>清晨来到河边观察飞鸟，纪录了水位和天气。这里是测试用的虚构文章，不包含任何个人资料。This unique phrase only appears in the article body.</p><p><a href="/references?secret=demo">A reference</a> and a second paragraph of observations.</p><form>UNPUBLISHED FORM</form><div hidden>UNPUBLISHED HIDDEN</div><script>UNPUBLISHED SCRIPT</script></article>`
};

test('extracts rendered article into Markdown without forms, scripts, hidden content or URL queries', () => {
  const article = extractArticle(fixture, new Date('2026-01-01T00:00:00Z'));
  assert.match(article.content, /纪录了水位和天气/);
  assert.match(article.content, /\[A reference\]\(https:\/\/example.org\/references\)/);
  assert.doesNotMatch(article.content, /UNPUBLISHED|secret=demo/);
  assert.equal(article.url, 'https://example.org/field-notes');
  assert.equal(article.id, extractArticle({ ...fixture, url: 'https://example.org/field-notes?other=demo' }).id);
  const next = indexWithArticle(newIndex(), article);
  assert.equal(next.index.articles[0].file, `articles/${article.id}.json`);
  assert.equal(next.index.articles[0].content, undefined);
  assert.equal(indexWithArticle(next.index, article).duplicate, true);
});

test('requires pairing and an exact, unexpired preview before publishing', async (t) => {
  let writes = 0;
  let now = Date.now();
  const server = createCaptureServer({ key, readerBase: 'https://example.org/archive/', clock: () => now, publish: async ({ id }) => ({ id, status: ++writes === 1 ? 'saved' : 'already-saved' }) });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (route, value, extra = {}) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...extra }, body: JSON.stringify(value) });
  assert.deepEqual(await fetch(base + '/health').then((r) => r.json()), { ok: true });
  assert.equal((await post('/preview', fixture, { Authorization: '' })).status, 401);
  assert.equal((await post('/preview', fixture, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await post('/save', {})).status, 409);
  assert.equal((await post('/preview', { ...fixture, html: 'x'.repeat(2 * 1024 * 1024) })).status, 413);
  const { article } = await post('/preview', fixture, { Origin: `chrome-extension://${'a'.repeat(32)}` }).then((r) => r.json());
  assert.equal(writes, 0);
  assert.equal((await post('/save', { ...article, content: 'changed' })).status, 409);
  const saved = await post('/save', article).then((r) => r.json());
  assert.equal(saved.status, 'saved');
  assert.equal(saved.readerUrl, `https://example.org/archive/article.html?id=${article.id}`);
  assert.equal((await post('/save', article).then((r) => r.json())).status, 'already-saved');
  now += 16 * 60000;
  assert.equal((await post('/save', article)).status, 409);
  assert.equal(writes, 2);
});

test('atomic GitHub commit retries a stale head without losing concurrent changes', async () => {
  const article = extractArticle(fixture);
  const other = extractArticle({ ...fixture, url: 'https://example.net/concurrent' });
  let head = 'old';
  let index = newIndex();
  let commits = 0;
  const reply = (value) => Response.json(value);
  const publish = githubPublisher({ repo: 'example/archive', branch: 'main', getToken: () => 'mock', fetcher: async (url, params) => {
    if (url.includes('/git/ref/heads/')) return reply({ object: { sha: head } });
    if (url.includes('/contents/')) {
      assert.ok(url.endsWith(`?ref=${head}`));
      return reply({ content: Buffer.from(JSON.stringify(index)).toString('base64') });
    }
    const { expectedHeadOid, fileChanges } = JSON.parse(params.body).variables.input;
    assert.equal(expectedHeadOid, head);
    assert.equal(fileChanges.additions.length, 2);
    if (commits++ === 0) {
      index = indexWithArticle(index, other).index;
      head = 'concurrent';
      return reply({ errors: [{ message: 'Expected head mismatch' }] });
    }
    const [indexFile, bodyFile] = fileChanges.additions;
    assert.equal(indexFile.path, 'docs/articles/index.json');
    assert.equal(bodyFile.path, `docs/articles/${article.id}.json`);
    index = JSON.parse(Buffer.from(indexFile.contents, 'base64'));
    assert.deepEqual(index.articles.map((row) => row.id), [article.id, other.id]);
    assert.deepEqual(JSON.parse(Buffer.from(bodyFile.contents, 'base64')), article);
    head = 'new';
    return reply({ data: { createCommitOnBranch: { commit: { oid: head } } } });
  } });
  assert.equal((await publish(article)).commit, 'new');
  assert.equal((await publish(article)).status, 'already-saved');
  assert.equal(commits, 2);
});
