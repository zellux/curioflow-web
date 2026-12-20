import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { accessVerifier } from './access.mjs';
import { createAdminServer } from './server.mjs';
import { githubArchive } from './store.mjs';

const issuer = 'https://example-team.cloudflareaccess.com';
const audience = 'a'.repeat(64);
const email = 'owner@example.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256', use: 'sig' };
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (claims = {}, header = { alg: 'RS256', kid: 'key-1' }) => {
  const body = `${base64(header)}.${base64({ iss: issuer, aud: [audience], email, type: 'app', iat: 100, nbf: 100, exp: 1000, ...claims })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
};
const verify = accessVerifier({ issuer, audience, email, clock: () => 500000, request: async () => Response.json({ keys: [jwk] }) });

test('accepts only the configured owner and a current, correctly signed assertion', async () => {
  assert.equal(await verify(token()), true);
  assert.equal(await verify(token({ email: 'other@example.com' })), false);
  assert.equal(await verify(token({ aud: ['b'.repeat(64)] })), false);
  assert.equal(await verify(token({ aud: audience })), true);
  assert.equal(await verify(token({ exp: 400 })), false);
  assert.equal(await verify(token({ type: 'org' })), false);
  assert.equal(await verify(token({}, { alg: 'none', kid: 'key-1' })), false);
  assert.equal(await verify('not-a-token'), false);
});

function memoryArchive(initial) {
  let head = '1'.repeat(40);
  let files = structuredClone(initial);
  let concurrent = false;
  const request = async (url, options) => {
    if (url.includes('/git/ref/heads/')) return Response.json({ object: { sha: head } });
    if (url.includes('/contents/')) {
      const path = url.split('/contents/')[1].split('?')[0];
      return Response.json({ encoding: 'base64', content: Buffer.from(JSON.stringify(files[path])).toString('base64') });
    }
    const { fileChanges, expectedHeadOid } = JSON.parse(options.body).variables.input;
    if (!concurrent) { concurrent = true; head = '2'.repeat(40); return Response.json({ errors: [{ message: 'head moved' }] }); }
    assert.equal(expectedHeadOid, head);
    for (const item of fileChanges.additions) files[item.path] = JSON.parse(Buffer.from(item.contents, 'base64'));
    for (const item of fileChanges.deletions) delete files[item.path];
    head = '3'.repeat(40);
    return Response.json({ data: { createCommitOnBranch: { commit: { oid: head } } } });
  };
  return { archive: githubArchive({ repo: 'owner/repo', branch: 'main', token: async () => 'token', request }), files: () => files };
}

test('marks state and deletes the capture body through one retried JSON commit', async () => {
  const seed = {
    'docs/data/library.json': { schema_version: 1, updated_at: '', articles: [{ id: 'manual-1', title: 'Manual', source: 'x', saved_at: '2026-01-01', read_state: 'unread' }] },
    'docs/articles/index.json': { version: 1, updatedAt: '', articles: [{ id: 'abcdef123456', title: 'Capture', source: 'y', savedAt: '2026-01-02', file: 'articles/abcdef123456.json' }] },
    'docs/articles/abcdef123456.json': { id: 'abcdef123456', title: 'Capture', content: 'body' }
  };
  const { archive, files } = memoryArchive(seed);
  assert.equal((await archive.mutate({ kind: 'manual', id: 'manual-1', action: 'read' })).changed, true);
  assert.equal(files()['docs/data/library.json'].articles[0].read_state, 'read');
  const [{ id }] = seed['docs/articles/index.json'].articles;
  assert.equal((await archive.snapshot('article', id)).read_state, 'unread');
  assert.equal((await archive.mutate({ kind: 'capture', id, action: 'read' })).changed, true);
  assert.equal((await archive.snapshot('article', id)).read_state, 'read');
  assert.equal((await archive.mutate({ kind: 'capture', id: 'abcdef123456', action: 'delete' })).changed, true);
  assert.equal(files()['docs/articles/index.json'].articles.length, 0);
  assert.equal(files()['docs/articles/abcdef123456.json'], undefined);
  await assert.rejects(() => archive.mutate({ kind: 'capture', id: 'f'.repeat(12), action: 'delete' }), /不存在/);
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

test('requires Access identity, same-origin form posts and explicit delete confirmation', async (t) => {
  const calls = [];
  const archive = {
    snapshot: async (kind, id) => ({ kind, id }),
    mutate: async (input) => { calls.push(input); return { changed: true }; }
  };
  const server = createAdminServer({ origin: 'https://admin.example', authenticate: async (value) => value === 'owner', archive });
  const port = await listen(server); t.after(() => server.close());
  const request = (path, options = {}) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', ...options });
  const owner = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method, headers: { host: 'admin.example', 'cf-access-jwt-assertion': 'owner', ...headers } }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject); req.end(body);
  });
  assert.equal((await request('/')).status, 403);
  assert.equal((await owner('/', { headers: { 'cf-access-jwt-assertion': '' } })).status, 403);
  const home = await owner('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /name="curioflow-owner" content="true"/);
  assert.match(home.text, /id="feed-list"/);
  assert.equal((await owner('/assets/owner.js?v=6')).status, 200);
  const article = await owner('/article.html?id=a1b2c3d4e5f6');
  assert.equal(article.status, 200);
  assert.match(article.headers['content-security-policy'], /script-src 'self'/);
  assert.deepEqual(JSON.parse((await owner('/articles/a1b2c3d4e5f6.json')).text), { kind: 'article', id: 'a1b2c3d4e5f6' });
  assert.equal((await owner('/archive-admin/server.mjs')).status, 404);
  const linked = await owner('/?kind=manual&id=sample-guide');
  assert.equal(linked.status, 302);
  assert.equal(linked.headers.location, '/article.html?kind=manual&id=sample-guide');
  assert.equal((await owner('/change')).status, 405);
  assert.equal((await owner('/change', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'kind=manual&id=one&action=read' })).status, 403);
  const post = body => owner('/change', { method: 'POST', headers: { origin: 'https://admin.example', 'content-type': 'application/x-www-form-urlencoded' }, body });
  assert.equal((await post('kind=manual&id=one&action=delete')).status, 400);
  const result = await post('kind=manual&id=one&action=read');
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse(result.text), { changed: true, ok: true });
  assert.deepEqual(calls.at(-1), { kind: 'manual', id: 'one', action: 'read' });
});
