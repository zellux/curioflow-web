import { createHash } from 'node:crypto';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import Turndown from 'turndown';

export class CaptureError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const hash = (text) => createHash('sha256').update(text).digest('hex');
export const json = (value) => JSON.stringify(value, null, 2) + '\n';
export const newIndex = () => ({ version: 1, updatedAt: '', articles: [] });
const unsafe = 'script,style,iframe,object,embed,form,input,select,textarea,button,template,noscript,svg,canvas,video,audio,[hidden],[aria-hidden="true"],[inert],[contenteditable="true"]';

function publicUrl(value, base) {
  const url = new URL(value, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Unsupported URL');
  url.search = '';
  url.hash = '';
  return url;
}

export function extractArticle(input, now = new Date()) {
  if (typeof input?.url !== 'string' || input.url.length > 4096 || typeof input.title !== 'string' || input.title.length > 4096 || typeof input.html !== 'string' || !input.html.trim()) {
    throw new CaptureError(400, 'invalid_capture', '需要网页链接、标题和 HTML。');
  }
  let url;
  try { url = publicUrl(input.url); }
  catch { throw new CaptureError(400, 'invalid_url', '仅支持普通 HTTP(S) 网页。'); }
  // jsdom does not execute scripts or load resources with these defaults.
  const dom = new JSDOM(input.html, { url: url.href });
  try {
    const doc = dom.window.document;
    if (doc.querySelectorAll('*').length > 20000) throw new CaptureError(413, 'page_too_large', '网页结构太大，无法提取。');
    doc.querySelectorAll(unsafe).forEach((el) => el.remove());
    doc.querySelectorAll('[style]').forEach((el) => {
      if (el.style.display === 'none' || el.style.visibility === 'hidden') el.remove();
    });
    doc.querySelectorAll('a[href],img[src]').forEach((el) => {
      const attr = el.tagName === 'IMG' ? 'src' : 'href';
      const raw = el.getAttribute(attr).trim();
      try {
        if (!raw || raw.startsWith('#')) throw new Error('No destination');
        const target = publicUrl(raw, url.href);
        if (attr === 'src' && target.protocol !== 'https:') throw new Error('Image must use HTTPS');
        el.setAttribute(attr, target.href);
      } catch { el.removeAttribute(attr); }
      if (attr === 'src') for (const key of el.getAttributeNames()) if (!['src', 'alt'].includes(key)) el.removeAttribute(key);
    });
    const found = new Readability(doc, { charThreshold: 100, maxElemsToParse: 20000 }).parse();
    const plain = (found?.textContent || '').replace(/\s+/gu, ' ').trim();
    if (plain.length < 40) throw new CaptureError(422, 'unreadable', '没有提取到足够的正文。请等页面加载后重试。');
    const markdown = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(found.content).trim();
    if (!markdown || Buffer.byteLength(markdown) > 750000) throw new CaptureError(422, 'invalid_content_size', '正文为空或过大，未发布。');
    return {
      id: hash(url.href).slice(0, 12), url: url.href,
      title: (found.title || input.title || url.hostname).replace(/\s+/gu, ' ').trim().slice(0, 240) || url.hostname,
      excerpt: Array.from(plain).slice(0, 300).join(''), content: markdown,
      savedAt: now.toISOString(), source: url.hostname
    };
  } finally { dom.window.close(); }
}

export function indexWithArticle(index, article) {
  if (index?.version !== 1 || !Array.isArray(index.articles)) throw new CaptureError(502, 'invalid_index', 'GitHub 的文章索引格式不正确，未覆盖任何内容。');
  const { id, url, title, excerpt, savedAt, source } = article;
  const previous = index.articles.find((row) => row?.id === id || row?.url === url);
  if (previous) {
    if (previous.url !== url) throw new CaptureError(409, 'id_conflict', '检测到文章编号冲突，未覆盖已有文章。');
    return { duplicate: true, id: previous.id };
  }
  const file = `articles/${id}.json`;
  return { id, file, index: { ...index, updatedAt: savedAt, articles: [{ id, url, title, excerpt, savedAt, source, file }, ...index.articles] } };
}
