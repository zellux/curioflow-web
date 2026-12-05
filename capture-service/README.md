# Curioflow 静态稍后阅读

Chrome / Edge 扩展读取你主动选中的当前网页 → Debian 提取正文、预览 Markdown → 确认后写入 GitHub → GitHub Pages 自动发布。阅读端不需要数据库、模型或登录，已有的 `docs/data/library.json` 和手工编辑流程保持不变。

> **公开档案。** 确认发布后，标题、来源链接和正文进入公开仓库、Git 历史和 Pages。删除文件不能撤回 Git 历史、缓存或他人副本。只发布你有权公开的内容，不要发布私人页面或凭据。适配登录后已显示的正文不等于授权公开它。

## 启动转换服务

需要 Node.js 22 和一份可写入目标仓库的 GitHub 凭据（推荐只授权该仓库的 Contents 读写）。

```sh
npm ci --ignore-scripts --prefix capture-service
install -d -m 700 "$HOME/.config/curioflow-capture"
(umask 077; set -C; openssl rand -hex 32 > "$HOME/.config/curioflow-capture/pairing-key")
```

从仓库根目录启动 `npm start --prefix capture-service`，同时通过环境传入：

| 变量 | 用途 |
| --- | --- |
| `ARCHIVE_REPO` | 目标仓库，例如 `owner/curioflow-web` |
| `ARCHIVE_BRANCH` | 默认 `main`，分支必须已有 `docs/articles/index.json` |
| `ARCHIVE_URL` | Pages 的 HTTPS 根地址，包含项目子路径 |
| `PAIRING_KEY_FILE` | 上一步生成的配对文件；只给操作者和扩展使用 |
| `GITHUB_TOKEN_FILE` | 只允许当前用户读取的 GitHub 凭据文件；也支持 `GITHUB_TOKEN` |
| `USE_GIT_CREDENTIAL_HELPER` | 本机已经配置可写的 Git credential helper 时可设为 `true`，不用复制令牌 |
| `HOST` / `PORT` | 默认 `127.0.0.1:39291`，只允许回环地址 |

`curl http://127.0.0.1:39291/health` 返回 `{"ok":true}` 表示服务正在监听。只在内网需要远程保存时，通过受控的 HTTPS 反代（如 Tailscale Serve，不用 Funnel）连接，不要暴露公网写入入口。配对密钥与 GitHub 令牌不是同一个秘密；扩展不接触 GitHub 令牌。

## 使用扩展

1. 在 Chrome `chrome://extensions` 或 Edge `edge://extensions` 打开开发者模式，选择「加载已解压的扩展程序」，选中 `extensions/save-to-static-archive/`。
2. 在扩展填写转换服务地址与配对密钥。只在本机使用时地址是 `http://127.0.0.1:39291`；读取配对密钥请在自己的终端里打开上面的文件，不要贴进聊天、提交或工单。
3. 在要保存的文章打开扩展，提取并检查预览，确认公开发布。确认之前只发送到转换服务，不写 GitHub。
4. 提交后打开文章链接。Pages 完成部署后，在任何设备上都能阅读；首次部署或 CDN 刷新可能需要几分钟。

Firefox 可以临时加载兼容清单（`about:debugging` → 此 Firefox → 临时载入附加组件），临时安装会随重启消失；不提供签名商店包。Safari 需要 macOS/Xcode 打包，不在此 Linux 部署中。

## 数据与维护

- `docs/articles/index.json` 储存元数据，每篇正文落在 `docs/articles/<id>.json`。同一个提交更新文章与索引；GitHub 分支有并发写入时自动基于新版本重试。同一规范化 URL 不重复提交。
- 为降低泄露风险，保存链接会去掉所有查询参数和片段，不保存 Cookie、表单值或原始 HTML。依赖查询参数区分文章的网站可能被视为同一 URL；请在预览里确认实际内容。外链图片不会由转换服务下载，能否显示取决于原站。
- 目标分支需要允许凭据直接提交；后台服务不会改保护规则，也不强推。停止服务只影响新增内容，Pages 上已有文章继续可读。
- 回归测试：`npm test --prefix capture-service`、`node --test extensions/save-to-static-archive/*.test.mjs`。
