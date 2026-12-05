# Mobile API v1 Compatibility Contract

Native clients connect to a compatible Curioflow server. Self-hosted servers advertise `plan: "self_hosted"` and the `ios_access` capability.

All supported native clients use the `/api/mobile/v1` prefix. The unversioned `/api/mobile` routes remain compatibility aliases during migration and must not gain fields or semantics that are absent from v1 fixtures.

Session responses include:

- `protocol.version`: the server protocol version;
- `protocol.minimumClientVersion`: the oldest supported app version;
- `protocol.capabilities`: additive feature identifiers that clients must treat as an open set.

Errors use `{ code, message, retryable, requestId?, details? }`. Clients may display `message`, branch on `code`, honor `Retry-After`, and must tolerate unknown codes and fields. DTO enums are open: an unknown enum value must fall back to an `unknown` presentation rather than fail the whole payload.

Mutation requests are limited to 100 combined item and annotation mutations. Every durable mutation carries `deviceId` and `clientMutationId`; acknowledgements are matched only by `clientMutationId`. Replays within the receipt-retention window return the stored result. Annotation creates use a client-generated `annotationId`, allowing later offline updates or deletes to refer to the same record before the create is acknowledged.

Servers advertising `original_pdf_file` serve the uploaded PDF for a PDF item at `GET /api/mobile/v1/items/{id}/file` (`application/pdf`, with an `ETag` of the file hash and `304` on a matching `If-None-Match`). Items without an original file return `404` with code `file_not_found`. Native PDF highlights still use the annotation contract: `quote` carries the selected text so the web reader can match it in the extracted text, and `location` may add `pageIndex` (zero-based first page) and `rects`, a list of `{ page, x, y, width, height }` line boxes in PDF page space (points, origin bottom-left, independent of any client-side margin trimming), for exact placement in the original file. Clients that find no `rects` locate the highlight by searching for `quote`.

Canonical [session](../test/fixtures/mobile-v1/session.json) and [sync](../test/fixtures/mobile-v1/sync.json) examples are shared by Web, iOS, and Kindle. The identical files under the iOS repository's `ProtocolFixtures/mobile-v1` directory and the Kindle repository's `crates/curioflow-core/tests/fixtures` directory must decode in Swift and Rust before either side changes the contract. Run `curioflow-ops/scripts/check-mobile-fixtures.sh` to confirm the copies match.

Servers advertising `single_item_sync` serve `GET /api/mobile/v1/items/{id}`. The response includes `userId`, `libraryId`, and `item` in the same format as an item in library sync. Missing, deleted, and out-of-library articles return `item: null`. This request does not advance the library sync cursor.

Servers advertising `device_login` let a client sign in without typing a password (see `curioflow-ops/proposals/device-login.md`):

- **Pairing code** (for keyboardless devices, RFC 8628): `POST /api/mobile/v1/device-login/start` with `{ clientName }` returns `{ deviceCode, userCode, verificationUri, verificationUriComplete, expiresIn, interval }`. Show `userCode` (and optionally a QR code of `verificationUriComplete`); keep `deviceCode` secret. Poll `POST /api/mobile/v1/device-login/poll` with `{ deviceCode }` no faster than `interval` seconds. While waiting it returns `400` with code `authorization_pending`; `slow_down` means add 5 seconds to the interval; `access_denied` and `expired_token` end the attempt. On approval it returns the session body and sets the session cookie. A signed-in client can approve a code itself: `GET /api/mobile/v1/device-login/pending?code=` describes the request, and `POST /api/mobile/v1/device-login/approve` with `{ userCode, decision: "approve" | "deny" }` decides it.
- **Scan to sign in**: the web app shows a single-use QR code for `curioflow://sign-in?server=<origin>&token=<token>`, valid for 5 minutes. A client redeems it at `POST <server>/api/mobile/v1/device-login/redeem` with `{ token, clientName }`; it returns the session body and sets the cookie, or `400 expired_token`.

Sessions created by either flow last 180 days and appear in Settings → Account → Signed-in devices, where they can be revoked.

PATCH-like update payloads use omission to mean unchanged. A client must not send a default for a field it does not model.

Initial snapshots and incremental sync both paginate. Keep the initial `cursor`
(absent for a snapshot), `scope`, and returned `watermark` unchanged while following
the opaque `nextPageCursor` until `hasMore` is false. Only then persist `syncCursor`.
The limit applies per response, defaults to 100, and is capped at 250. Snapshot
pages use stable item identity ordering; clients apply their own display ordering.
Changes made during a snapshot are delivered by the following incremental sync.
Migration 0010 re-emits existing items so clients affected by older truncated
snapshots recover their missing items through incremental sync.

Servers advertising `article_tags` provide a dedicated, authenticated tag snapshot
at `GET /api/mobile/v1/tags`. It returns `libraryId`, `tags` (each with `id`,
`name`, `itemCount`, and `itemIds`), and `items` (lightweight summaries of
tagged articles, including archived articles). Store the snapshot under the current
account and library and replace it atomically. A matching `If-None-Match`
receives `304`. This endpoint has no effect on the article sync cursor.

Mobile tag edits require a connection. Use `POST /api/mobile/v1/tags` with
`{ name }` to create a tag, `PATCH /api/mobile/v1/tags/{id}` to rename it,
`DELETE /api/mobile/v1/tags/{id}` to delete it, or
`POST /api/mobile/v1/tags/{id}/merge` with `{ targetTagId }` to merge it.
`PATCH /api/mobile/v1/items/{id}/tags` accepts `addTagIds`, `removeTagIds`,
`createTagNames` and optional `saveToLibrary`. Send the same
`Idempotency-Key` on retries of the same mutation. Refresh the tag snapshot
after a successful edit.

A generated `item.document.summary` can include up to five
`suggestedTags` strings for the current library. Accepting a suggestion uses
the existing article-tag mutation endpoint. Older summaries may omit this field.

An article can have at most five tags. An edit that would add tags past that
limit fails with `409` and code `tag_limit_reached`; removals always succeed.
Articles already over the limit keep their tags but cannot gain more.
