(() => {
  'use strict';
  const DATA_URL = './data/library.json', INDEX_URL = './articles/index.json';
  const STORAGE_KEY = "curioflow-static-library-v1";
  const $ = (selector) => document.querySelector(selector);
  const owner = window.curioflowOwner;
  const state = { published: [], library: [], captures: [], source: '', read: 'all', view: 'library', q: '' };
  const text = (value) => typeof value === 'string' ? value : '';
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const normalize = (row, index, kind) => ({
    kind,
    id: text(row.id) || `${kind}-${index}`,
    title: text(row.title) || 'Untitled',
    url: text(row.url),
    source: text(row.source) || (() => { try { return new URL(row.url).hostname; } catch { return 'Uncategorized'; } })(),
    date: text(kind === 'manual' ? row.saved_at || row.published_at : row.savedAt),
    summary: text(kind === 'manual' ? row.summary : row.excerpt),
    body: text(kind === 'manual' ? row.body : ''),
    read: row.read_state === 'read',
    tags: Array.isArray(row.tags) ? row.tags.filter((tag) => typeof tag === 'string') : [],
    notes: Array.isArray(row.notes) ? row.notes.length : 0,
    highlights: Array.isArray(row.highlights) ? row.highlights.length : 0
  });
  const normalizeLibrary = (data) => {
    if (!data || !Array.isArray(data.articles)) throw new Error('Invalid library');
    return data.articles.map((row, index) => normalize(row, index, 'manual'));
  };
  const draftRows = () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return null;
      const data = JSON.parse(stored);
      if (!data || !Array.isArray(data.articles)) return null;
      return data.articles.map((row, index) => normalize(row, index, 'manual'));
    } catch { return null; }
  };
  const publishedIds = () => new Set(state.published.map((row) => `${row.kind}:${row.id}`));
  const allRows = () => [...state.library, ...state.captures];
  const sourceName = (row) => row.source || 'Uncategorized';
  const dateLabel = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date);
  };
  const minutes = (row) => Math.max(1, Math.ceil((row.body || row.summary).replace(/\s+/g, ' ').length / 900));

  function queryFromLocation() {
    const params = new URLSearchParams(location.search);
    state.source = params.get('source') || '';
    state.view = params.get('view') === 'highlights' ? 'highlights' : 'library';
    state.read = ['read', 'unread'].includes(params.get('read')) ? params.get('read') : 'all';
    state.q = params.get('q') || '';
    $('#search').value = state.q;
  }
  function pushState(patch) {
    Object.assign(state, patch);
    const params = new URLSearchParams();
    if (state.source) params.set('source', state.source);
    if (state.view !== 'library') params.set('view', state.view);
    if (state.read !== 'all') params.set('read', state.read);
    if (state.q) params.set('q', state.q);
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
    renderAll();
  }
  const matches = (row) => {
    if (state.source && sourceName(row) !== state.source) return false;
    if (state.read === 'read' && !row.read) return false;
    if (state.read === 'unread' && row.read) return false;
    if (state.view === 'highlights' && !row.notes && !row.highlights) return false;
    if (!state.q) return true;
    const needle = state.q.toLocaleLowerCase();
    return [row.title, row.source, row.summary, row.tags.join(' '), row.body].join(' ').toLocaleLowerCase().includes(needle);
  };
  const rows = () => allRows().filter(matches).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  function notice(message) {
    const box = $('#notice');
    $('#notice-text').textContent = message;
    box.hidden = false;
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => { box.hidden = true; }, 5000);
  }

  function renderSidebar() {
    const list = $('#source-list'); list.replaceChildren();
    const groups = new Map();
    for (const row of allRows()) {
      const name = sourceName(row);
      const group = groups.get(name) || { total: 0, unread: 0 };
      group.total += 1;
      if (!row.read) group.unread += 1;
      groups.set(name, group);
    }
    const entries = [...groups.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));
    for (const [name, group] of entries) {
      const row = el('div', `feedSideRow${name === state.source ? ' active' : ''}`);
      const link = el('a', 'feedSideLink');
      link.href = `./?source=${encodeURIComponent(name)}`;
      link.addEventListener('click', (event) => { event.preventDefault(); pushState({ source: name, view: 'library' }); });
      const body = el('span', 'feedSideText');
      body.append(el('span', '', name));
      const meta = el('span', 'feedSideMeta');
      if (group.unread) meta.append(el('strong', 'feedSideCount', String(group.unread)));
      link.append(body, meta);
      row.append(link);
      list.append(row);
    }
    const totals = allRows();
    $('#feeds-count').textContent = String(entries.length);
    $('#nav-unread').textContent = String(totals.filter((row) => !row.read).length);
    $('#nav-read').textContent = String(totals.filter((row) => row.read).length);
    $('#nav-highlights').textContent = String(totals.filter((row) => row.notes || row.highlights).length);
    document.querySelectorAll('.navList a').forEach((link) => {
      const view = link.dataset.view;
      const active = view === 'library' ? state.view === 'library' && !state.source && state.read === 'all'
        : view === 'highlights' ? state.view === 'highlights'
        : view === state.read;
      link.classList.toggle('active', active);
    });
    $('#feeds-heading').classList.toggle('active', !state.source && state.view === 'library');
  }

  function renderList() {
    const list = $('#feed-list'); list.replaceChildren();
    const visible = rows();
    const ids = publishedIds();
    for (const row of visible) {
      const item = el('article', `feedItem${row.read ? ' isRead' : ''}`);
      const isPublished = ids.has(`${row.kind}:${row.id}`) || row.kind === 'capture';
      const href = `./article.html?${new URLSearchParams({ kind: row.kind, id: row.id })}`;
      const main = document.createElement(isPublished ? 'a' : 'div');
      main.className = 'feedItemMain';
      if (isPublished) main.href = href;
      const byline = el('div', 'itemByline feedItemByline');
      byline.append(el('span', 'tag', 'Article'));
      byline.append(el('strong', '', sourceName(row)));
      byline.append(el('span', 'itemDateDivider', '·'));
      byline.append(el('span', 'itemDate', dateLabel(row.date)));
      if (!isPublished) byline.append(el('span', 'tag', 'Draft'));
      if (row.read) {
        byline.append(el('span', 'readProgressLabel isRead', '✓ Read'));
      } else {
        const unread = el('span', 'readProgressLabel isUnread');
        unread.append(el('span', 'unreadDot'));
        byline.append(unread);
      }
      byline.append(el('span', 'readTime', `${minutes(row)} min`));
      main.append(byline, el('h2', '', row.title));
      if (row.summary) main.append(el('p', '', row.summary));
      item.append(main);
      list.append(item);
    }
    $('#empty-state').hidden = visible.length > 0;
    list.hidden = visible.length === 0;
    const heading = state.view === 'highlights' ? 'Highlights' : state.source || 'Library';
    $('#page-heading').textContent = heading;
    $('#mobile-page-title').textContent = heading;
    $('#result-count').textContent = `${visible.length} of ${allRows().length}`;
    document.querySelectorAll('.chips a').forEach((link) => link.classList.toggle('active', link.dataset.read === state.read));
  }

  function renderAll() { renderSidebar(); renderList(); }

  async function load() {
    queryFromLocation();
    const [manual, index] = await Promise.allSettled([
      fetch(DATA_URL, { cache: 'no-store' }).then((response) => response.ok ? response.json() : Promise.reject()),
      fetch(INDEX_URL, { cache: 'no-store' }).then((response) => response.ok ? response.json() : Promise.reject())
    ]);
    const published = manual.status === 'fulfilled' ? normalizeLibrary(manual.value) : [];
    state.published = published;
    const drafts = draftRows();
    if (drafts) {
      const byId = new Map(drafts.map((row) => [row.id, row]));
      const publishedIds = new Set(published.map((row) => row.id));
      state.library = published.map((row) => {
        const draft = byId.get(row.id);
        return draft ? { ...draft, read: row.read } : row;
      }).concat(drafts.filter((row) => !publishedIds.has(row.id)));
    } else state.library = published;
    state.captures = index.status === 'fulfilled' && Array.isArray(index.value.articles)
      ? index.value.articles.filter((row) => /^[0-9a-f]{12}$/.test(row?.id || '')).map((row, i) => normalize(row, i, 'capture'))
      : [];
    renderAll();
  }

  function setupOwner() {
    const login = owner.loginUrl();
    if (login) { $('#owner-login').href = login; $('#owner-login').hidden = false; }
    $('#owner-logout').hidden = !owner.signedIn;
  }

  function setupEvents() {
    $('#search').addEventListener('input', (event) => pushState({ q: event.target.value.trim() }));
    $('#search-form').addEventListener('submit', (event) => event.preventDefault());
    document.querySelectorAll('.chips a').forEach((link) => link.addEventListener('click', (event) => {
      event.preventDefault(); pushState({ read: link.dataset.read, view: 'library' });
    }));
    document.querySelectorAll('.navList a').forEach((link) => link.addEventListener('click', (event) => {
      event.preventDefault();
      const view = link.dataset.view;
      pushState(view === 'highlights' ? { view: 'highlights', read: 'all', source: '' }
        : view === 'library' ? { view: 'library', read: 'all', source: '' }
        : { view: 'library', read: view, source: '' });
    }));
    $('#feeds-heading').addEventListener('click', (event) => { event.preventDefault(); pushState({ source: '', view: 'library' }); });
    $('#sources-collapse').addEventListener('click', () => {
      const open = $('#sources-collapse').getAttribute('aria-expanded') === 'true';
      $('#sources-collapse').setAttribute('aria-expanded', String(!open));
      $('#sources-body').hidden = open;
      $('#sources-collapse .sideGroupChevron').classList.toggle('isOpen', !open);
    });
    const shell = $('#app-shell');
    const closeMenu = () => shell.classList.remove('isSidebarOpen');
    $('#sidebar-toggle').addEventListener('click', () => shell.classList.toggle('isSidebarOpen'));
    $('#sidebar-scrim').addEventListener('click', closeMenu);
    $('#notice-close').addEventListener('click', () => { $('#notice').hidden = true; });
    $('#add-button').addEventListener('click', () => $('#add-dialog').showModal());
    $('#mobile-add').addEventListener('click', () => $('#add-dialog').showModal());
    $('#add-close').addEventListener('click', () => $('#add-dialog').close());
    $('#add-cancel').addEventListener('click', () => $('#add-dialog').close());
    $('#add-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const title = text(values.get('title')).trim();
      if (!title) return;
      const row = {
        kind: 'manual', id: `article-${Date.now().toString(36)}`, title,
        url: text(values.get('url')).trim(), source: text(values.get('source')).trim() || 'Manual',
        date: new Date().toISOString(), summary: text(values.get('summary')).trim(), body: text(values.get('body')).trim(),
        read: false, tags: [], notes: 0, highlights: 0
      };
      let draft;
      try { draft = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"schema_version":1,"articles":[]}'); } catch { draft = { schema_version: 1, articles: [] }; }
      if (!Array.isArray(draft.articles)) draft.articles = [];
      draft.articles.unshift({
        id: row.id, title: row.title, url: row.url, source: row.source, saved_at: row.date,
        read_state: 'unread', summary: row.summary, body: row.body, tags: [], notes: [], highlights: []
      });
      draft.updated_at = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
      state.library = normalizeLibrary(draft);
      event.currentTarget.reset(); $('#add-dialog').close(); notice('Saved as a local draft.'); renderAll();
    });
  }

  setupOwner();
  setupEvents();
  load().catch(() => notice('Could not load the archive. Refresh to try again.'));
})();
