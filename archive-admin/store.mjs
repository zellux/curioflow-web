const paths = { manual: 'docs/data/library.json', capture: 'docs/articles/index.json' };
export const validId = (kind, id) => typeof id === 'string' && (kind === 'manual' ? /^[a-zA-Z0-9_-]{1,128}$/.test(id) : kind === 'capture' && /^[0-9a-f]{12}$/.test(id));
export class AdminError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const unavailable = () => new AdminError(502, 'GitHub 暂时无法读取或提交，请稍后重试。');

export function githubArchive({ repo, branch, token, request = fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(branch)) throw new Error('Invalid repository configuration');
  const endpoint = `https://api.github.com/repos/${repo}`;
  const ref = `${endpoint}/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`;
  async function call(url, credential, body) {
    try {
      const response = await request(url, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${credential}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'curioflow-archive-admin' },
        body: body && JSON.stringify(body)
      });
      return { ok: response.ok, status: response.status, data: await response.json() };
    } catch { throw unavailable(); }
  }
  async function head(credential) {
    const result = await call(ref, credential);
    if (!result.ok || !/^[0-9a-f]{40}$/.test(result.data.object?.sha)) throw unavailable();
    return result.data.object.sha;
  }
  async function read(credential, sha, kind, id) {
    const path = kind === 'article' ? `docs/articles/${id}.json` : paths[kind];
    const result = await call(`${endpoint}/contents/${path}?ref=${sha}`, credential);
    if (kind === 'article' && result.status === 404) throw new AdminError(404, '文章已移除或不存在。');
    if (!result.ok || result.data.encoding !== 'base64') throw unavailable();
    try {
      const value = JSON.parse(Buffer.from(result.data.content, 'base64').toString('utf8'));
      if (kind === 'article') {
        if (value.id !== id || typeof value.content !== 'string') throw unavailable();
      } else {
        const version = kind === 'manual' ? value.schema_version : value.version;
        if (version !== 1 || !Array.isArray(value.articles)) throw unavailable();
      }
      return value;
    } catch { throw unavailable(); }
  }
  return {
    async snapshot(kind, id) {
      if (kind === 'article' ? !validId('capture', id) : !Object.hasOwn(paths, kind)) throw new AdminError(400, '无效的文章或档案。');
      const credential = await token();
      const sha = await head(credential);
      if (kind !== 'article') return read(credential, sha, kind);
      const [article, index] = await Promise.all([read(credential, sha, kind, id), read(credential, sha, 'capture')]);
      const row = index.articles.find(entry => entry?.id === id);
      if (!row) throw new AdminError(404, '文章已移除或不存在。');
      return { ...article, read_state: row.read_state === 'read' ? 'read' : 'unread' };
    },
    async mutate({ kind, id, action }) {
      if (!validId(kind, id) || !['read', 'unread', 'delete'].includes(action)) throw new AdminError(400, '无效的文章或操作。');
      const credential = await token();
      for (let attempt = 0; attempt < 3; attempt++) {
        const sha = await head(credential);
        const archive = await read(credential, sha, kind);
        const matches = archive.articles.filter(row => row?.id === id);
        if (!matches.length) throw new AdminError(404, '文章已移除或不存在，请刷新列表。');
        if (matches.length > 1) throw new AdminError(409, '文章编号重复，请先修复索引。');
        const row = matches[0];
        if (action === 'delete') archive.articles = archive.articles.filter(entry => entry !== row);
        else if ((row.read_state === 'read' ? 'read' : 'unread') === action) return { changed: false };
        else row.read_state = action;
        archive[kind === 'manual' ? 'updated_at' : 'updatedAt'] = new Date().toISOString();
        const additions = [{ path: paths[kind], contents: Buffer.from(JSON.stringify(archive, null, 2) + '\n').toString('base64') }];
        const deletions = action === 'delete' && kind === 'capture' ? [{ path: `docs/articles/${id}.json` }] : [];
        const result = await call('https://api.github.com/graphql', credential, {
          query: 'mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
          variables: { input: {
            expectedHeadOid: sha, branch: { repositoryNameWithOwner: repo, branchName: branch },
            message: { headline: `archive: ${action === 'delete' ? 'remove article' : `mark article ${action}`}` },
            fileChanges: { additions, deletions }
          } }
        });
        const commit = result.data.data?.createCommitOnBranch?.commit?.oid;
        if (result.ok && commit) return { changed: true, commit };
        if (await head(credential) === sha) throw unavailable();
      }
      throw new AdminError(409, '档案正在同步，请刷新后重试。');
    }
  };
}
