import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { accessVerifier } from './access.mjs';
import { AdminError, githubArchive } from './store.mjs';

const staticFiles = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/article.html', ['article.html', 'text/html']],
  ['/assets/app.js', ['assets/app.js', 'text/javascript']],
  ['/assets/owner.js', ['assets/owner.js', 'text/javascript']],
  ['/assets/reader.js', ['assets/reader.js', 'text/javascript']],
  ['/assets/curioflow.css', ['assets/curioflow.css', 'text/css']],
  ['/assets/archive.css', ['assets/archive.css', 'text/css']],
  ['/assets/curioflow-logo.png', ['assets/curioflow-logo.png', 'image/png']],
  ['/fonts/base-ui.css', ['fonts/base-ui.css', 'text/css']],
  ['/fonts/reading-serif.css', ['fonts/reading-serif.css', 'text/css']]
]);
const approvedHtml = (source) => source.replace('<head>', '<head>\n<meta name="curioflow-owner" content="true">');
const defaultCsp = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'; img-src https: data:; style-src 'self' 'unsafe-inline'; font-src 'self'";
function cspFor(html) {
  const hashes = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), ([, script]) => `'sha256-${createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  return `${defaultCsp}; script-src 'self' ${hashes.join(' ')}`;
}

async function formFields(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) throw new AdminError(413, '请求过大。');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

export function createAdminServer({ origin, authenticate, archive, docsRoot = new URL('../docs/', import.meta.url) }) {
  const expected = new URL(origin);
  if (expected.protocol !== 'https:' || expected.origin !== origin) throw new Error('Expected an HTTPS owner origin');
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', defaultCsp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    const send = (status, content, type = 'text/plain') => {
      res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
      res.end(req.method === 'HEAD' ? undefined : content);
    };
    const json = (status, data) => send(status, JSON.stringify(data), 'application/json');
    try {
      if (req.headers.host !== expected.host || !await authenticate(req.headers['cf-access-jwt-assertion'])) {
        throw new AdminError(403, '需要通过 Cloudflare Access 登录。');
      }
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) throw new AdminError(400, '无效请求。');
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new AdminError(400, '无效请求。');
      if (url.pathname === '/change') {
        if (req.method !== 'POST') throw new AdminError(405, '操作仅支持 POST。');
        if (req.headers.origin !== origin || !/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw new AdminError(403, '请从阅读页面提交操作。');
        const fields = await formFields(req);
        const action = fields.get('action');
        if (action === 'delete' && fields.get('confirm') !== 'yes') throw new AdminError(400, '请先确认删除。');
        const result = await archive.mutate({ kind: fields.get('kind'), id: fields.get('id'), action });
        json(200, { ...result, ok: true });
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new AdminError(405, '请求方法不受支持。');
      const capture = /^\/articles\/([0-9a-f]{12})\.json$/.exec(url.pathname);
      if (url.pathname === '/data/library.json' || url.pathname === '/articles/index.json' || capture) {
        json(200, await archive.snapshot(url.pathname === '/data/library.json' ? 'manual' : capture ? 'article' : 'capture', capture?.[1]));
        return;
      }
      // Keep links from the previous management entry working after sign-in.
      const kind = url.searchParams.get('kind'), id = url.searchParams.get('id');
      const linked = kind === 'capture' && /^[0-9a-f]{12}$/.test(id || '') || kind === 'manual' && /^[a-zA-Z0-9_-]{1,128}$/.test(id || '');
      if (['/', '/delete'].includes(url.pathname) && linked) {
        res.writeHead(302, { Location: `/article.html?${new URLSearchParams({ kind, id })}` }); res.end(); return;
      }
      if (url.pathname === '/delete') {
        const params = new URLSearchParams({ kind: kind || '', id: id || '' });
        res.writeHead(302, { Location: `/?${params}` }); res.end(); return;
      }
      const font = /^\/fonts\/(?:base-ui|reading-serif)\/[\w.-]+\.woff2$/.exec(url.pathname);
      const item = staticFiles.get(url.pathname) || (font && [font[0].slice(1), 'font/woff2']);
      if (!item) throw new AdminError(404, '页面不存在。');
      const [name, type] = item;
      let content = await readFile(new URL(name, docsRoot), type === 'font/woff2' ? undefined : 'utf8');
      if (type === 'text/html') {
        content = approvedHtml(content);
        res.setHeader('Content-Security-Policy', cspFor(content));
      }
      send(200, content, type);
    } catch (error) {
      if (!req.complete) req.resume();
      const status = error instanceof AdminError ? error.status : 502;
      const message = error instanceof AdminError ? error.message : '暂时无法连接档案，请稍后重试。';
      json(status, { ok: false, message });
    }
  });
}

async function gitCredential() {
  const result = promisify(execFile)('git', ['-c', 'core.askPass=', 'credential', 'fill'], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 5000 });
  result.child.stdin.on('error', () => {});
  result.child.stdin.end('protocol=https\nhost=github.com\n\n');
  const prefix = 'pass' + 'word=';
  const value = (await result).stdout.split('\n').find(line => line.startsWith(prefix))?.slice(prefix.length);
  if (!value) throw new Error('No GitHub credential');
  return value;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const e = process.env;
  const authenticate = accessVerifier({ issuer: e.ACCESS_ISSUER, audience: e.ACCESS_AUDIENCE, email: e.ADMIN_EMAIL });
  const archive = githubArchive({ repo: e.ARCHIVE_REPO, branch: e.ARCHIVE_BRANCH || 'main', token: gitCredential });
  const server = createAdminServer({ origin: e.ADMIN_ORIGIN, authenticate, archive, docsRoot: new URL('./docs/', import.meta.url) });
  server.listen(39292, '127.0.0.1', () => console.log('Curioflow signed-in reader is listening on loopback.'));
}
