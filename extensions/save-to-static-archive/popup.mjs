export function endpoint(value) {
  const url = new URL(value.trim());
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('请填写 HTTPS 服务地址或本机 http://127.0.0.1:39291（不含路径）。');
  }
  return { base: url.origin, permission: `${url.protocol}//${url.hostname}/*` };
}

// Runs in the top frame's isolated world, only when the user clicks Preview.
export function capturePage() {
  const url = new URL(location.href);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('只能保存普通网页。');
  if (document.body.getElementsByTagName('*').length > 20000) throw new Error('页面太大，请使用手工添加。');
  const omitted = 'script,style,link,meta,iframe,object,embed,form,input,select,textarea,button,template,noscript,svg,canvas,video,audio,nav,footer,[hidden],[aria-hidden="true"],[inert],[contenteditable]:not([contenteditable="false"])';
  const kept = new Set(['href', 'src', 'alt', 'title', 'class', 'id', 'role']);
  const clean = document.implementation.createHTMLDocument('');
  function copy(node, target) {
    if (node.nodeType === 3) { target.append(clean.createTextNode(node.nodeValue)); return; }
    if (node.nodeType !== 1 || node.matches(omitted)) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return;
    const element = clean.createElement(node.localName.includes('-') ? 'div' : node.localName);
    for (const { name, value } of node.attributes) {
      if (!kept.has(name)) continue;
      if (name === 'href' || name === 'src') {
        try {
          const link = new URL(value, document.baseURI);
          if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) continue;
          link.search = ''; link.hash = '';
          element.setAttribute(name, link.href);
        } catch { continue; }
      } else element.setAttribute(name, value);
    }
    for (const child of node.childNodes) copy(child, element);
    target.append(element);
  }
  for (const node of document.body.childNodes) copy(node, clean.body);
  clean.title = document.title;
  url.search = ''; url.hash = '';
  const html = clean.documentElement.outerHTML;
  if (new TextEncoder().encode(html).length > 1_800_000) throw new Error('页面太大，请使用手工添加。');
  return { url: url.href, title: document.title, html };
}

const api = globalThis.browser ?? globalThis.chrome;
if (api && globalThis.document) {
  const $ = (id) => document.getElementById(id);
  let config, article;
  const settings = $('settings'), info = $('info'), capture = $('capture'), publish = $('publish'), reader = $('reader');
  const busy = (value) => { capture.disabled = publish.disabled = $('configure').querySelector('button').disabled = value; };
  const clear = () => { article = undefined; $('preview').hidden = reader.hidden = true; };
  async function request(path, value) {
    const response = await fetch(config.base + path, {
      method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.pairing}` }, body: JSON.stringify(value), signal: AbortSignal.timeout(90000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `转换服务返回 ${response.status}`);
    return result;
  }
  const fail = (error) => { info.textContent = error instanceof TypeError ? '无法连接转换服务。请核对地址、服务状态和浏览器权限。' : (error.message || '操作未完成，请重试。'); };
  busy(true);
  api.storage.local.get('captureConnection').then(({ captureConnection }) => {
    if (captureConnection) {
      config = captureConnection;
      $('endpoint').value = config.base;
    } else settings.open = true;
  }).catch(fail).finally(() => busy(false));
  $('configure').addEventListener('submit', async (event) => {
    event.preventDefault(); clear(); busy(true);
    try {
      const address = endpoint($('endpoint').value);
      const pairing = $('pairing').value.trim() || (address.base === config?.base ? config.pairing : '');
      if (!/^[\x21-\x7e]{24,256}$/.test(pairing)) throw new Error('请填写服务生成的配对密钥。');
      if (!await api.permissions.request({ origins: [address.permission] })) throw new Error('未授予连接该服务的权限。');
      const previous = config?.permission;
      const next = { ...address, pairing };
      await api.storage.local.set({ captureConnection: next });
      config = next;
      if (previous && previous !== address.permission) await api.permissions.remove({ origins: [previous] }).catch(() => {});
      $('pairing').value = ''; settings.open = false;
      info.textContent = '连接设置已保存。现在可以预览当前页。';
    } catch (error) { fail(error); } finally { busy(false); }
  });
  capture.addEventListener('click', async () => {
    clear();
    if (!config) { settings.open = true; info.textContent = '请先配置转换服务地址和配对密钥。'; return; }
    busy(true); info.textContent = '正在提取正文…';
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !/^https?:\/\//.test(tab.url || '')) throw new Error('请在可阅读的网页打开扩展。');
      const [frame] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: capturePage });
      if (!frame?.result) throw new Error('无法读取此网页的正文。');
      const result = await request('/preview', frame.result);
      if (typeof result.article?.content !== 'string') throw new Error('转换服务未返回正文。');
      article = result.article;
      $('preview-title').textContent = article.title;
      $('preview-url').textContent = article.url;
      $('preview-body').textContent = article.content;
      $('preview').hidden = false;
      info.textContent = '还未发布。请检查完整正文和链接。';
    } catch (error) { fail(error); } finally { busy(false); }
  });
  publish.addEventListener('click', async () => {
    if (!article) return;
    busy(true); info.textContent = '正在提交到 GitHub…';
    try {
      const { url, title, content } = article;
      const result = await request('/save', { url, title, content });
      const link = new URL(result.readerUrl);
      if (!['saved', 'already-saved'].includes(result.status) || link.protocol !== 'https:' || link.username || link.password) throw new Error('服务未返回有效的阅读链接。');
      clear(); reader.href = link.href; reader.hidden = false;
      info.textContent = result.status === 'already-saved' ? '已收藏，不会重复发布。' : '已提交到 GitHub；Pages 更新可能需要几分钟。';
    } catch (error) { fail(error); } finally { busy(false); }
  });
}
