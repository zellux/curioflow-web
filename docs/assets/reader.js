(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const id = params.get('id'), kind = params.get('kind') === 'manual' ? 'manual' : 'capture';
  const owner = window.curioflowOwner;
  const create = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const safeUrl = (raw, image = false) => {
    try {
      const url = new URL(raw);
      return (url.protocol === 'https:' || (!image && url.protocol === 'http:')) && !url.username && !url['pass' + 'word'] ? url.href : '';
    } catch { return ''; }
  };
  function inline(parent, text) {
    const tokens = /(!?)\[([^\]\n]*)\]\(([^)\s]+)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
    let offset = 0;
    for (const match of text.matchAll(tokens)) {
      parent.append(text.slice(offset, match.index));
      const [, image, label, raw, code, bold, emphasis] = match;
      if (raw) {
        const href = safeUrl(raw, Boolean(image));
        if (href && image) {
          const img = create('img'); img.src = href; img.alt = label; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; parent.append(img);
        } else if (href) {
          const link = create('a', '', label); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; parent.append(link);
        } else parent.append(label);
      } else parent.append(code ? create('code', '', code) : bold ? create('strong', '', bold) : create('em', '', emphasis));
      offset = match.index + match[0].length;
    }
    parent.append(text.slice(offset));
  }
  function markdown(root, text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const heading = /^(#{1,6})\s+(.+)$/, bullet = /^\s*([-+*]|\d+\.)\s+(.+)$/;
    let i = 0;
    while (i < lines.length) {
      const line = lines[i++];
      if (!line.trim()) continue;
      if (/^\s*```/.test(line)) {
        const code = []; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
        if (i < lines.length) i++;
        const pre = create('pre'), inner = create('code', '', code.join('\n')); pre.append(inner); root.append(pre); continue;
      }
      const head = line.match(heading);
      if (head) { const h = create(`h${Math.min(6, head[1].length + 1)}`); inline(h, head[2]); root.append(h); continue; }
      if (bullet.test(line)) {
        const ordered = /^\d/.test(line.match(bullet)[1]);
        const list = create(ordered ? 'ol' : 'ul'); let next = line;
        while (next) {
          const li = create('li'); inline(li, next.match(bullet)[2]); list.append(li);
          next = bullet.test(lines[i] || '') && /^\d/.test(lines[i].match(bullet)[1]) === ordered ? lines[i++] : '';
        }
        root.append(list); continue;
      }
      if (line.startsWith('>')) {
        let quote = line.replace(/^>\s?/, '');
        while (lines[i]?.startsWith('>')) quote += '\n' + lines[i++].replace(/^>\s?/, '');
        const block = create('blockquote'), p = create('p'); inline(p, quote); block.append(p); root.append(block); continue;
      }
      let paragraph = line;
      while (lines[i]?.trim() && !heading.test(lines[i]) && !bullet.test(lines[i]) && !/^\s*```|^>/.test(lines[i])) paragraph += '\n' + lines[i++];
      const p = create('p'); inline(p, paragraph); root.append(p);
    }
  }
  function paragraphs(root, text) {
    for (const block of text.split(/\n{2,}/)) if (block.trim()) root.append(create('p', '', block.trim()));
  }
  function dateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
  }
  function renderNotes(article) {
    const root = $('notes');
    for (const item of article.highlights || []) {
      const entry = create('div', 'readerAnnotation');
      entry.append(create('p', '', `“${item.text}”`));
      if (item.note) entry.append(create('small', '', item.note));
      root.append(entry);
    }
    for (const item of article.notes || []) {
      const entry = create('div', 'readerAnnotation');
      entry.append(create('p', '', item.text));
      if (item.created_at) entry.append(create('small', '', dateLabel(item.created_at)));
      root.append(entry);
    }
    $('notes-card').hidden = !root.childElementCount;
  }
  (async () => {
    const valid = kind === 'manual' ? /^[a-zA-Z0-9_-]{1,128}$/.test(id || '') : /^[0-9a-f]{12}$/.test(id || '');
    if (!valid) { $('status').textContent = 'This article link is incomplete.'; return; }
    try {
      let article, summary = '', date = '';
      if (kind === 'manual') {
        const response = await fetch('./data/library.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const library = await response.json();
        article = Array.isArray(library.articles) ? library.articles.find((row) => row.id === id) : null;
        if (!article) throw new Error('404');
        summary = typeof article.summary === 'string' ? article.summary : '';
        date = article.saved_at || article.published_at || '';
      } else {
        const response = await fetch(`./articles/${id}.json`, { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        article = await response.json();
        if (article.id !== id || typeof article.content !== 'string') throw new Error('invalid');
        summary = typeof article.excerpt === 'string' ? article.excerpt : '';
        date = article.savedAt || '';
      }
      if (typeof article.title !== 'string') throw new Error('invalid');
      const source = article.source || (() => { try { return new URL(article.url).hostname; } catch { return ''; } })();
      document.title = `${article.title} · Curioflow`;
      $('title').textContent = article.title;
      const meta = $('meta');
      meta.append(create('span', 'tag', 'Article'));
      const original = safeUrl(article.url);
      if (original) {
        const link = create('a', 'readerSourceLink', source); link.href = original; link.target = '_blank'; link.rel = 'noreferrer'; meta.append(link);
      } else meta.append(create('strong', '', source));
      meta.append(create('span', '', '·'), create('span', '', dateLabel(date)));
      $('byline').append(document.createTextNode('By '), create('strong', '', source));
      const words = kind === 'capture' ? article.content : (article.body || '');
      $('reading-time').textContent = `${Math.max(1, Math.ceil(words.length / 900))} min`;
      if (summary) { $('summary').textContent = summary; $('summary-card').hidden = false; }
      if (kind === 'manual') paragraphs($('body'), typeof article.body === 'string' ? article.body : '');
      else markdown($('body'), article.content);
      renderNotes(article);
      if (original) { $('original').href = original; $('original').hidden = false; }
      const login = owner.loginUrl({ kind, id });
      if (login) { $('reader-login').href = login; $('reader-login').hidden = false; }
      owner.mount($('reader-owner'), { kind, id, title: article.title, read_state: article.read_state }, (action) => {
        if (action === 'delete') location.replace('./');
      });
      $('status').hidden = true; $('reader').hidden = false;
    } catch (error) {
      $('status').textContent = error.message === '404' ? 'This article is not available yet.' : 'Could not load this article. Try refreshing.';
    }
  })();
})();
