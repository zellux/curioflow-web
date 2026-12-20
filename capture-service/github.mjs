import { CaptureError, indexWithArticle, json } from './article.mjs';

const mutation = `mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`;
export function githubPublisher({ repo, branch, getToken, fetcher = fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(branch)) throw new Error('Invalid repository or branch');
  const base = `https://api.github.com/repos/${repo}`;
  async function request(url, token, body) {
    try {
      return await fetcher(url, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'curioflow-capture' },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch { throw new CaptureError(502, 'github_unreachable', '无法连接 GitHub，可以重试。'); }
  }
  function failure() { return new CaptureError(502, 'github_write_failed', 'GitHub 未接受提交。请检查服务的仓库写入权限与分支设置。'); }
  return async (article) => {
    let token;
    try { token = await getToken(); } catch { throw failure(); }
    if (!token) throw failure();
    for (let attempt = 0; attempt < 4; attempt++) {
      const ref = await request(`${base}/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`, token);
      if (!ref.ok) throw failure();
      const head = (await ref.json()).object?.sha;
      const response = await request(`${base}/contents/docs/articles/index.json?ref=${head}`, token);
      if (!response.ok) throw failure();
      let index;
      try { index = JSON.parse(Buffer.from((await response.json()).content, 'base64')); } catch { throw failure(); }
      const next = indexWithArticle(index, article);
      if (next.duplicate) return { id: next.id, status: 'already-saved' };
      const files = [['docs/articles/index.json', json(next.index)], [`docs/${next.file}`, json(article)]];
      const result = await request('https://api.github.com/graphql', token, { query: mutation, variables: { input: {
        branch: { repositoryNameWithOwner: repo, branchName: branch }, expectedHeadOid: head,
        message: { headline: 'archive: save article' },
        fileChanges: { additions: files.map(([path, body]) => ({ path, contents: Buffer.from(body).toString('base64') })) }
      } } });
      const payload = await result.json().catch(() => ({}));
      const commit = payload.data?.createCommitOnBranch?.commit?.oid;
      if (result.ok && commit) return { id: article.id, status: 'saved', commit };
      const newRef = await request(`${base}/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`, token);
      if (!newRef.ok || (await newRef.json()).object?.sha === head) throw failure();
    }
    throw new CaptureError(409, 'branch_busy', 'GitHub 分支正在更新，请稍后重试。');
  };
}
