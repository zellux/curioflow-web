(() => {
  'use strict';
  const signedIn = document.querySelector('meta[name="curioflow-owner"][content="true"]') !== null;
  function loginUrl({ kind, id } = {}) {
    const labels = location.hostname.split('.');
    if (signedIn || location.protocol !== 'https:' || labels[0] !== 'curioflow' || labels.length < 3) return '';
    const url = new URL(`https://${['curioflow-admin', ...labels.slice(1)].join('.')}/`);
    if (kind === 'capture') { url.pathname = '/article.html'; url.searchParams.set('id', id); }
    else if (kind === 'manual') { url.searchParams.set('kind', kind); url.searchParams.set('id', id); }
    return url.href;
  }
  const mounted = new WeakMap();
  const pending = new Set();
  function mount(root, article, onChange) {
    const key = article ? `${article.kind}:${article.id}` : null;
    mounted.set(root, { key, article });
    const isCurrent = () => mounted.get(root).key === key;
    root.hidden = !signedIn || !article;
    const read = root.querySelector('[data-owner-read]');
    const remove = root.querySelector('[data-owner-delete]');
    const message = root.querySelector('[role="status"]');
    read.onclick = remove.onclick = null;
    read.disabled = remove.disabled = pending.has(key);
    message.textContent = read.disabled ? '正在保存…' : '';
    if (root.hidden) return;
    const label = () => { read.textContent = mounted.get(root).article.read_state === 'read' ? '标为待读' : '标为读过'; };
    label();
    async function change(action) {
      if (pending.has(key)) return;
      if (action === 'delete' && !window.confirm(`从公开档案删除《${article.title}》？Git 历史仍会保留。`)) return;
      pending.add(key);
      read.disabled = remove.disabled = true;
      message.textContent = '正在保存…';
      try {
        const body = new URLSearchParams({ kind: article.kind, id: article.id, action });
        if (action === 'delete') body.set('confirm', 'yes');
        const response = await fetch('/change', { method: 'POST', mode: 'same-origin', redirect: 'manual', referrerPolicy: 'same-origin', body });
        if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) throw new Error('登录可能已过期。请刷新页面后重试。');
        const data = await response.json();
        if (!response.ok || data.ok !== true) throw new Error(data.message || '操作未完成。');
        if (action !== 'delete') article.read_state = action;
        if (isCurrent()) {
          if (action !== 'delete') mounted.get(root).article.read_state = action;
          label();
          message.textContent = action === 'delete' ? '已删除。' : '已同步到 GitHub。';
        }
        onChange(action);
      } catch (error) {
        if (isCurrent()) message.textContent = error instanceof TypeError || error instanceof SyntaxError ? '暂时无法保存，请稍后重试。' : error.message;
      } finally {
        pending.delete(key);
        if (isCurrent()) read.disabled = remove.disabled = false;
      }
    }
    read.onclick = () => change(article.read_state === 'read' ? 'unread' : 'read');
    remove.onclick = () => change('delete');
  }
  if (signedIn) window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
  window.curioflowOwner = { signedIn, loginUrl, mount };
})();
