# Mobile API v1 Compatibility Contract

The mobile protocol is part of the self-hosted backend. The iOS application remains closed-source, but users may connect it to either Curioflow Cloud or their own compatible Curioflow server.

Self-hosted servers advertise `plan: "self_hosted"` and the `ios_access` capability without consulting Cloud billing. Official Curioflow Cloud applies its private subscription entitlement before serving product/data operations.

All supported native clients use the `/api/mobile/v1` prefix. The unversioned `/api/mobile` routes remain compatibility aliases during migration and must not gain fields or semantics that are absent from v1 fixtures.

Session responses include:

- `protocol.version`: the server protocol version;
- `protocol.minimumClientVersion`: the oldest supported app version;
- `protocol.capabilities`: additive feature identifiers that clients must treat as an open set.

Errors use `{ code, message, retryable, requestId?, details? }`. Clients may display `message`, branch on `code`, honor `Retry-After`, and must tolerate unknown codes and fields. DTO enums are open: an unknown enum value must fall back to an `unknown` presentation rather than fail the whole payload.

Mutation requests are limited to 100 combined item and annotation mutations. Every durable mutation carries `deviceId` and `clientMutationId`; acknowledgements are matched only by `clientMutationId`. Replays within the receipt-retention window return the stored result. Annotation creates use a client-generated `annotationId`, allowing later offline updates or deletes to refer to the same record before the create is acknowledged.

Servers advertising `original_pdf_file` serve the uploaded PDF for a PDF item at `GET /api/mobile/v1/items/{id}/file` (`application/pdf`, with an `ETag` of the file hash and `304` on a matching `If-None-Match`). Items without an original file return `404` with code `file_not_found`. Native PDF highlights still use the annotation contract: `quote` carries the selected text so the web reader can match it in the extracted text, and `location` may add `pageIndex` (zero-based first page) and `rects`, a list of `{ page, x, y, width, height }` line boxes in PDF page space (points, origin bottom-left, independent of any client-side margin trimming), for exact placement in the original file. Clients that find no `rects` locate the highlight by searching for `quote`.

Canonical session and sync examples live under `test/fixtures/mobile-v1`. The identical files under the iOS repository's `ProtocolFixtures/mobile-v1` directory must decode in Swift before either side changes the contract.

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
