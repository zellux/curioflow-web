# Curioflow

Curioflow is a self-hosted, multi-platform reading, source-flow, and knowledge-library application. Gather RSS & Atom feeds, newsletters, saved web pages, and PDFs into one personal library on your own server — with clean reading, AI summaries, on-demand translation, highlights, margin notes, and full-library search synced across **Web**, **native iPhone & iPad**, and **Chrome**.

[Website](https://curioflow.net) · [iPhone & iPad App (App Store)](https://apps.apple.com/app/curioflow/id6838046177) · [Kindle Install Pack (GitHub Releases)](https://github.com/zellux/curioflow-web/releases/tag/kindle-v0.1.0) · [Chrome Extension](https://chromewebstore.google.com/detail/save-to-curioflow/pmllmlmnfbddhbkgpngnmgdphpnmbbkl) · [Docker Setup](docs/docker-deployment.md)

![Curioflow web workspace showing categorized RSS feeds in the sidebar and recent posts](docs/screenshots/web-subscriptions.png)

## Multi-platform — one server, native clients everywhere

Most open-source self-hosted reading tools stop at a web interface. Curioflow is built from the ground up to work seamlessly across every screen you read on, including a **full native SwiftUI app for iPhone and iPad on the App Store** — all connecting directly to your own self-hosted server over the open mobile sync protocol.

| Platform | Client | Highlights |
| --- | --- | --- |
| **Web** | Bundled with every server | Full desktop & mobile web workspace, installable as a PWA / desktop app |
| **iPhone & iPad** | [Download on the App Store](https://apps.apple.com/app/curioflow/id6838046177) (iOS & iPadOS 17+) | Native SwiftUI client with offline reading & local search, highlights & notes, on-demand translation, progress sync, and Share Sheet saving for links & PDFs |
| **Kindle** | [Download install pack](https://github.com/zellux/curioflow-web/releases/tag/kindle-v0.1.0) (jailbroken Paperwhite & Colorsoft, firmware 5.16.3+ `kindlehf`) | Native Linux E-Ink client with offline SQLite sync, paginated 300 PPI book serif & CJK typography, highlights, and QR-code device pairing |
| **Chrome & Chromium** | [Save to Curioflow](https://chromewebstore.google.com/detail/save-to-curioflow/pmllmlmnfbddhbkgpngnmgdphpnmbbkl) | One-click saving (`Alt+Shift+S`) directly to your own server with no third-party relay |

### iPhone & iPad

<table>
  <tr>
    <td align="center" width="44%">
      <img src="docs/screenshots/ios-ipad-library.png" alt="Curioflow on iPad showing the Library view with offline badges, reading progress, and search" height="380" />
      <br /><sub><b>iPad Library</b> — offline cache, search & reading progress</sub>
    </td>
    <td align="center" width="28%">
      <img src="docs/screenshots/ios-iphone-reader.png" alt="Curioflow on iPhone showing an article open in the reader with a key-point summary card" height="380" />
      <br /><sub><b>iPhone Reader</b> — clean typography & summaries</sub>
    </td>
    <td align="center" width="28%">
      <img src="docs/screenshots/ios-iphone-translation.png" alt="Curioflow on iPhone showing an article translated to Simplified Chinese with the Reading Language switcher open" height="380" />
      <br /><sub><b>On-demand translation</b> — switch reading languages anytime</sub>
    </td>
  </tr>
</table>

### Web interface

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/web-reader.png" alt="Curioflow web reader showing a newsletter issue, grouped newsletter sidebar, and key-point summary" />
      <br /><sub><b>Reader & Summaries</b> — distraction-free reading for articles and newsletters</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/web-highlights.png" alt="Curioflow web reader showing colored highlights in an article alongside the Highlights and notes drawer" />
      <br /><sub><b>Highlights & Notes</b> — four highlight colors and margin notes synced everywhere</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/web-library.png" alt="Curioflow web Library view with search, All/Unread/Read filters, progress bars, and note counts" />
      <br /><sub><b>Library & Search</b> — instant search, read-status filters, and note counts</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/web-newsletter.png" alt="Curioflow Newsletter settings showing a private subscription address" />
      <br /><sub><b>Private Newsletter Address</b> — subscribe to newsletters without cluttering email</sub>
    </td>
  </tr>
</table>

> **Repository scope:** This repository contains the open-source web/backend server, the Chrome extension, and the open mobile v1 sync protocol. The native iPhone & iPad client connects directly to your self-hosted server and is distributed via the App Store (closed-source). It does not include private deployment operations.

## Docker

Production images are published to `ghcr.io/zellux/curioflow-web`. After
starting the stack with `docker compose -f docker-compose.prod.yml up -d`,
open your Curioflow URL to create the first owner account (registration closes
automatically afterward), or create an account from the command line with
`docker compose -f docker-compose.prod.yml run --rm -e USERNAME=... -e EMAIL=... -e PASSWORD=... app npm run user:create`.
See [Docker deployment](docs/docker-deployment.md) for image tags, Compose setup,
account creation, deployment, and rollback.

## Local setup

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
USERNAME=reader EMAIL=reader@example.com PASSWORD=replace-me ACCOUNT_ID=account-local USER_ID=user-local LIBRARY_ID=library-local npm run user:create
npm run dev
```

`npm run user:create` requires a `PASSWORD` environment variable. Open
`http://localhost:3000/home` and sign in with the password you supplied.

## Chrome extension

Install [Save to Curioflow from the Chrome Web Store](https://chromewebstore.google.com/detail/save-to-curioflow/pmllmlmnfbddhbkgpngnmgdphpnmbbkl)
to save the current page to your self-hosted Curioflow library with one click or `Alt+Shift+S`.
See the [extension guide](extensions/save-to-curioflow/README.md) for server setup
and local development instructions.

<p>
  <img src="docs/screenshots/chrome-extension.png" alt="Save to Curioflow Chrome extension popup confirming a saved page" width="340" />
</p>

## Production database

Local development uses SQLite through `prisma/schema.prisma`. Self-hosted production uses PostgreSQL through `prisma/postgres/schema.prisma` and its separate migration history.

```bash
export CURIOFLOW_SECRET_KEY="$(openssl rand -base64 32)"
export DATABASE_URL="postgresql://curioflow:password@db:5432/curioflow?schema=public"
npm run db:generate:prod
npm run db:migrate:prod
npm run db:seed:prod
npm run build
npm run start
```

Run `npm run db:generate:prod` before production builds. `CURIOFLOW_SECRET_KEY` is required in production before storing LLM API keys.

## Configuration

Curioflow uses user-provided LLM credentials. Resource and monthly managed-work limits are configurable through environment variables; the self-hosted defaults are intentionally generous.

Password-reset email can be configured through Amazon SES. Operational metrics can optionally be written to an InfluxDB 1.x-compatible endpoint. See [.env.example](.env.example) for available settings.

## Verification

```bash
npm run test:state
npm run test:services
npm run typecheck
npm run lint
npm run build
gitleaks git . --config .gitleaks.toml
```

Ask Library also has deterministic offline and optional live-model evaluation suites documented in [docs/ask-evals.md](docs/ask-evals.md).

The service regression suite runs the real sync, job, search, PDF, and listing
services against a temporary SQLite database. Only the authenticated request
context is substituted; no live credentials or model calls are used. To run it
against PostgreSQL, generate the production client and set
`CURIOFLOW_TEST_DATABASE_URL` to a disposable test database. The suite migrates
that database and inserts fixtures, so never point it at an existing installation.
Pull requests and Docker publication run verification on both database providers;
images are published only after verification succeeds.

## Scope

- Next.js App Router with TypeScript.
- SQLite locally and PostgreSQL for self-hosted production.
- Password authentication and account-scoped ownership.
- Authenticated mobile v1 session, sync, source, annotation, and upload APIs for the closed-source iOS client.
- Reading library, archive, RSS/Atom, PDFs, notes, and annotations.
- Background ingestion, source refresh, summaries, retries, and job visibility.
- Account export in JSON, Markdown, and OPML formats.

## License

Curioflow Web is available under the [MIT License](LICENSE).
