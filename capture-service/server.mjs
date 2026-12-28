import { execFile } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { CaptureError, extractArticle, hash } from './article.mjs';
import { githubPublisher } from './github.mjs';

const MAX_BODY = 2 * 1024 * 1024;
const PREVIEW_TTL = 15 * 60 * 1000;
const originPattern = /^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
const fingerprint = ({ url, title, content }) => hash(JSON.stringify([url, title, content]));
const reject = (status, code, message) => new CaptureError(status, code, message);

async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw reject(415, 'invalid_type', '请求必须是 JSON。');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_BODY) { req.resume(); throw reject(413, 'request_too_large', '网页太大，无法保存。'); }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); }
  catch { throw reject(400, 'invalid_json', '请求 JSON 无效。'); }
}

export function createCaptureServer({ key, publish, readerBase, clock = Date.now, log = console.error }) {
  if (typeof key !== 'string' || !/^[\x21-\x7e]{24,256}$/.test(key)) throw new Error('A strong pairing key is required');
  const reader = new URL(readerBase);
  if (reader.protocol !== 'https:' || reader.username || reader.password || reader.search || reader.hash) throw new Error('ARCHIVE_URL must be a public HTTPS URL');
  if (!reader.pathname.endsWith('/')) reader.pathname += '/';
  const auth = Buffer.from(hash(`Bearer ${key}`), 'hex');
  const previews = new Map();
  const active = new Map();
  let pending = 0;
  return createServer({ requestTimeout: 30000, headersTimeout: 10000, connectionsCheckingInterval: 5000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    const origin = req.headers.origin;
    try {
      if (origin && !originPattern.test(origin)) throw reject(403, 'origin_denied', '只接受扩展或本机客户端的请求。');
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'GET' && req.url === '/health') { send(200, { ok: true }); return; }
      if (!['/preview', '/save'].includes(req.url)) throw reject(404, 'not_found', '接口不存在。');
      if (req.method === 'OPTIONS' && origin) {
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.writeHead(204); res.end(); return;
      }
      if (req.method !== 'POST') throw reject(405, 'method_not_allowed', '只接受 POST 请求。');
      if (!timingSafeEqual(auth, Buffer.from(hash(req.headers.authorization || ''), 'hex'))) throw reject(401, 'unauthorized', '配对密钥无效。');
      if (pending >= 8) throw reject(429, 'busy', '转换服务正忙，请稍后重试。');
      pending++;
      try {
        const input = await readJson(req);
        const now = clock();
        for (const [id, preview] of previews) if (preview.until <= now) previews.delete(id);
        if (req.url === '/preview') {
          const article = extractArticle(input, new Date(now));
          if (previews.size >= 32) previews.delete(previews.keys().next().value);
          previews.set(fingerprint(article), { article, until: now + PREVIEW_TTL });
          send(200, { article });
          return;
        }
        const digest = input && ['url', 'title', 'content'].every((field) => typeof input[field] === 'string') && fingerprint(input);
        const preview = previews.get(digest);
        if (!preview) throw reject(409, 'preview_required', '预览已过期或内容已变化，请在扩展里重新预览。');
        let work = active.get(digest);
        if (!work) {
          work = Promise.resolve().then(() => publish(preview.article)).finally(() => active.delete(digest));
          active.set(digest, work);
        }
        const result = await work;
        send(200, { ...result, readerUrl: new URL(`article.html?id=${encodeURIComponent(result.id)}`, reader).href });
      } finally { pending--; }
    } catch (error) {
      if (!req.complete) req.resume();
      if (error instanceof CaptureError) send(error.status, { error: error.code, message: error.message });
      else { log('Capture request failed unexpectedly'); send(500, { error: 'internal_error', message: '转换服务无法处理请求。' }); }
    }
  });
}

async function main() {
  const env = process.env;
  const port = Number(env.PORT || 39291);
  const host = env.HOST || '127.0.0.1';
  if (!['127.0.0.1', '::1'].includes(host) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Capture service must listen on a valid loopback address');
  const key = env.PAIRING_KEY_FILE ? (await readFile(env.PAIRING_KEY_FILE, 'utf8')).trim() : env.PAIRING_KEY;
  const getToken = async () => {
    if (env.GITHUB_TOKEN_FILE) return (await readFile(env.GITHUB_TOKEN_FILE, 'utf8')).trim();
    if (env.GITHUB_TOKEN) return env.GITHUB_TOKEN;
    if (env.USE_GIT_CREDENTIAL_HELPER !== 'true') throw new Error('No credential source');
    const child = promisify(execFile)('git', ['-c', 'core.askPass=', 'credential', 'fill'], { env: { ...env, GIT_TERMINAL_PROMPT: '0' }, timeout: 5000 });
    child.child.stdin.on('error', () => {});
    child.child.stdin.end('protocol=https\nhost=github.com\n\n');
    return (await child).stdout.match(/^password=(.+)$/m)?.[1];
  };
  const publish = githubPublisher({ repo: env.ARCHIVE_REPO || '', branch: env.ARCHIVE_BRANCH || 'main', getToken });
  const server = createCaptureServer({ key, publish, readerBase: env.ARCHIVE_URL });
  server.listen(port, host, () => console.log(`Curioflow capture listening at ${host}:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error('Curioflow capture configuration is invalid.'); process.exitCode = 1; });
