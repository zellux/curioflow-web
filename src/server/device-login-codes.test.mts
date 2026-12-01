import assert from "node:assert/strict";
import test from "node:test";
import {
  USER_CODE_ALPHABET,
  USER_CODE_LENGTH,
  clientNameFromUserAgent,
  decidePoll,
  formatUserCode,
  generateSecret,
  generateUserCode,
  handoffUrl,
  hashSecret,
  normalizeUserCode,
  sanitizeClientName
} from "./device-login-codes.ts";

test("user codes use only the unambiguous alphabet", () => {
  for (let index = 0; index < 200; index += 1) {
    const code = generateUserCode();
    assert.equal(code.length, USER_CODE_LENGTH);
    for (const character of code) assert.ok(USER_CODE_ALPHABET.includes(character), code);
  }
  for (const ambiguous of "01ILO") assert.ok(!USER_CODE_ALPHABET.includes(ambiguous));
});

test("typed codes ignore case, spaces and dashes; junk is rejected", () => {
  assert.equal(normalizeUserCode("k7f-q2m"), "K7FQ2M");
  assert.equal(normalizeUserCode(" K7F Q2M "), "K7FQ2M");
  assert.equal(normalizeUserCode("K7FQ2"), null);
  assert.equal(normalizeUserCode("K7FQ2M9"), null);
  assert.equal(normalizeUserCode("K0FQ2M"), null, "0 is not in the alphabet");
  assert.equal(normalizeUserCode(null), null);
  assert.equal(formatUserCode("K7FQ2M"), "K7F-Q2M");
});

test("secrets are 256-bit and stored only as hashes", () => {
  const secret = generateSecret();
  assert.equal(Buffer.from(secret, "base64url").length, 32);
  assert.notEqual(generateSecret(), secret);
  assert.match(hashSecret(secret), /^[0-9a-f]{64}$/);
  assert.notEqual(hashSecret(secret), secret);
});

test("client names are cleaned and clamped", () => {
  assert.equal(sanitizeClientName("  Kindle\nPaperwhite\t6 "), "Kindle Paperwhite 6");
  assert.equal(sanitizeClientName("x".repeat(200))?.length, 80);
  assert.equal(sanitizeClientName(""), null);
  assert.equal(sanitizeClientName(42), null);
});

test("browser labels come from the user agent", () => {
  assert.equal(
    clientNameFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"),
    "Safari on macOS"
  );
  assert.equal(
    clientNameFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"),
    "Edge on Windows"
  );
  assert.equal(clientNameFromUserAgent(""), null);
});

test("handoff URL carries the server and token for the phone scanner", () => {
  const url = new URL(handoffUrl("https://reader.example.com/", "tok_123"));
  assert.equal(url.protocol, "curioflow:");
  assert.equal(url.searchParams.get("server"), "https://reader.example.com");
  assert.equal(url.searchParams.get("token"), "tok_123");
});

test("poll state machine follows RFC 8628", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const later = new Date(now.getTime() + 60_000);
  const pending = { status: "pending", expiresAt: later, lastPolledAt: null };

  assert.deepEqual(decidePoll(null, now), { kind: "expired_token" });
  assert.deepEqual(decidePoll(pending, now), { kind: "authorization_pending" });
  assert.deepEqual(
    decidePoll({ ...pending, lastPolledAt: new Date(now.getTime() - 1_000) }, now),
    { kind: "slow_down" }
  );
  assert.deepEqual(
    decidePoll({ ...pending, lastPolledAt: new Date(now.getTime() - 4_500) }, now),
    { kind: "authorization_pending" },
    "one second of jitter is tolerated"
  );
  assert.deepEqual(decidePoll({ ...pending, status: "approved" }, now), { kind: "approved" });
  assert.deepEqual(decidePoll({ ...pending, status: "denied" }, now), { kind: "access_denied" });
  assert.deepEqual(decidePoll({ ...pending, status: "consumed" }, now), { kind: "expired_token" });
  assert.deepEqual(decidePoll({ ...pending, status: "approved", expiresAt: now }, now), { kind: "expired_token" });
});
