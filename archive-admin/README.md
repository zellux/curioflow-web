# 阅读档案管理

公开站点由 GitHub Pages 提供。`curioflow-admin.<your-domain>` 在 Cloudflare Access 登录后加载同一套阅读列表和正文页面，并在文章中显示已读切换与删除按钮。数据存放在 GitHub 的 JSON 文件里。

- Cloudflare Access 要求邮箱登录，策略只允许档案所有者。
- 本地 Node 服务校验 Access 签发的 JWT 后再读写 GitHub。
- 标记已读/待读更新 `docs/data/library.json` 或 `docs/articles/index.json`；删除扩展收藏时同时移除正文文件。
- 每次变更用 GraphQL 单次提交，遇到分支并发更新会基于新版本重试。

## 运行

服务只监听 `127.0.0.1:39292`，Cloudflare Tunnel 提供 HTTPS 入口。将 `archive-admin/` 下的 `server.mjs`、`access.mjs` 和 `store.mjs` 部署到 `~/.local/share/curioflow-archive-admin/current/`，并把 `node scripts/build-static-archive.mjs` 生成的 `_site/` 以 `docs/` 名称放在同一目录。更新阅读界面时同时更新这份部署和 GitHub Pages。数据请求直接读取 GitHub 分支上的 JSON。配置位于 `~/.config/curioflow-archive-admin/`（`0700`，文件 `0600`）。

| 变量 | 说明 |
| --- | --- |
| `ADMIN_EMAIL` | 唯一允许登录的邮箱 |
| `ACCESS_ISSUER` | `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUDIENCE` | Access 应用的 Audience (AUD) 标签 |
| `ADMIN_ORIGIN` | 管理站 HTTPS 源，用于同源校验 |
| `ARCHIVE_REPO` / `ARCHIVE_BRANCH` | 目标仓库与分支 |

GitHub 凭据由本机 credential helper 提供，并由服务端保管。

## 边界

管理站写入 GitHub 后，Pages 还需要一次部署；页面会提示“已提交”。删除只影响当前 JSON 和正文文件，Git 历史与缓存仍可能保留旧内容。
