import { createHash, randomBytes, randomInt } from "node:crypto";

/** Pairing-code alphabet: no 0/O, 1/I/L, so codes survive being read off an e-ink screen. */
export const USER_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const USER_CODE_LENGTH = 6;

export const DEVICE_CODE_TTL_SECONDS = 10 * 60;
export const DEVICE_CODE_POLL_INTERVAL_SECONDS = 5;
export const HANDOFF_TTL_SECONDS = 5 * 60;
export const HANDOFF_URL_SCHEME = "curioflow";

export function generateUserCode() {
  let code = "";
  for (let index = 0; index < USER_CODE_LENGTH; index += 1) {
    code += USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)];
  }
  return code;
}

/** 256-bit bearer secret (device code or handoff token). */
export function generateSecret() {
  return randomBytes(32).toString("base64url");
}

export function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

/**
 * Normalises what a person typed: ignores case, spaces, and dashes. Returns null when the
 * result cannot be a pairing code, so lookups never hit the database with junk.
 */
export function normalizeUserCode(input: string | null | undefined) {
  const normalized = String(input ?? "").toUpperCase().replace(/[\s-]+/g, "");
  if (normalized.length !== USER_CODE_LENGTH) return null;
  for (const character of normalized) {
    if (!USER_CODE_ALPHABET.includes(character)) return null;
  }
  return normalized;
}

export function formatUserCode(code: string) {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** Strips control characters and clamps a client-supplied device label. */
export function sanitizeClientName(value: unknown) {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 80) : null;
}

/** Best-effort browser label for sessions created by the password form. */
export function clientNameFromUserAgent(userAgent: string | null | undefined) {
  const ua = String(userAgent ?? "");
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge"
    : /Firefox\//.test(ua) ? "Firefox"
      : /Chrome\//.test(ua) ? "Chrome"
        : /Safari\//.test(ua) ? "Safari"
          : null;
  const platform = /iPhone/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
      : /Android/.test(ua) ? "Android"
        : /Mac OS X|Macintosh/.test(ua) ? "macOS"
          : /Windows/.test(ua) ? "Windows"
            : /Linux/.test(ua) ? "Linux"
              : null;
  if (browser && platform) return `${browser} on ${platform}`;
  return browser ?? platform;
}

/** Builds the URL encoded into the web "scan to sign in" QR code. */
export function handoffUrl(serverUrl: string, token: string) {
  const params = new URLSearchParams({ server: serverUrl.replace(/\/+$/, ""), token });
  return `${HANDOFF_URL_SCHEME}://sign-in?${params.toString()}`;
}

export type PollDecision =
  | { kind: "expired_token" }
  | { kind: "access_denied" }
  | { kind: "slow_down" }
  | { kind: "authorization_pending" }
  | { kind: "approved" };

/** Pure RFC 8628 poll state machine; the caller persists `lastPolledAt` and consumes approvals. */
export function decidePoll(
  grant: { status: string; expiresAt: Date; lastPolledAt: Date | null } | null,
  now: Date,
  intervalSeconds = DEVICE_CODE_POLL_INTERVAL_SECONDS
): PollDecision {
  if (!grant || grant.status === "consumed" || grant.expiresAt <= now) return { kind: "expired_token" };
  if (grant.status === "denied") return { kind: "access_denied" };
  if (grant.status === "approved") return { kind: "approved" };
  // Allow one second of jitter so a client that sleeps exactly `interval` is never penalised.
  if (grant.lastPolledAt && now.getTime() - grant.lastPolledAt.getTime() < (intervalSeconds - 1) * 1000) {
    return { kind: "slow_down" };
  }
  return { kind: "authorization_pending" };
}
