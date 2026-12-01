import { DEVICE_SESSION_DAYS, createSession } from "@/server/auth";
import { prisma } from "@/server/db";
import {
  DEVICE_CODE_POLL_INTERVAL_SECONDS,
  DEVICE_CODE_TTL_SECONDS,
  HANDOFF_TTL_SECONDS,
  decidePoll,
  formatUserCode,
  generateSecret,
  generateUserCode,
  hashSecret,
  normalizeUserCode,
  sanitizeClientName
} from "@/server/device-login-codes";

/** Upper bound on simultaneous unapproved pairing requests across the whole server. */
const MAX_PENDING_DEVICE_CODES = 100;
const USER_CODE_ATTEMPTS = 8;

export class DeviceLoginCapacityError extends Error {
  constructor() {
    super("Too many pending sign-in requests");
    this.name = "DeviceLoginCapacityError";
  }
}

async function pruneExpiredGrants(now: Date) {
  await prisma.deviceLoginGrant.deleteMany({ where: { expiresAt: { lte: now } } });
}

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

// Flow A — pairing code ----------------------------------------------------------------

export async function startDeviceCodeLogin(input: { clientName?: unknown; baseUrl: string }) {
  const now = new Date();
  await pruneExpiredGrants(now);

  const pending = await prisma.deviceLoginGrant.count({
    where: { flow: "device_code", status: "pending" }
  });
  if (pending >= MAX_PENDING_DEVICE_CODES) throw new DeviceLoginCapacityError();

  const deviceCode = generateSecret();
  const expiresAt = new Date(now.getTime() + DEVICE_CODE_TTL_SECONDS * 1000);
  const clientName = sanitizeClientName(input.clientName);

  for (let attempt = 0; attempt < USER_CODE_ATTEMPTS; attempt += 1) {
    const userCode = generateUserCode();
    try {
      await prisma.deviceLoginGrant.create({
        data: {
          flow: "device_code",
          secretHash: hashSecret(deviceCode),
          userCode,
          clientName,
          expiresAt
        }
      });
      const verificationUri = `${input.baseUrl}/link`;
      return {
        deviceCode,
        userCode: formatUserCode(userCode),
        verificationUri,
        verificationUriComplete: `${verificationUri}?code=${userCode}`,
        expiresIn: DEVICE_CODE_TTL_SECONDS,
        interval: DEVICE_CODE_POLL_INTERVAL_SECONDS
      };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new DeviceLoginCapacityError();
}

export type DeviceCodePollResult =
  | { kind: "expired_token" | "access_denied" | "slow_down" | "authorization_pending" }
  | { kind: "approved"; userId: string };

/**
 * Exchanges a device code for a session. On approval this sets the session cookie on the
 * response (via createSession) and marks the grant consumed so it can never be reused.
 */
export async function pollDeviceCodeLogin(deviceCode: string): Promise<DeviceCodePollResult> {
  const now = new Date();
  const grant = await prisma.deviceLoginGrant.findUnique({
    where: { secretHash: hashSecret(deviceCode) }
  });
  const usable = grant?.flow === "device_code" ? grant : null;
  const decision = decidePoll(usable, now);

  if (!usable) return { kind: "expired_token" };

  if (decision.kind === "slow_down" || decision.kind === "authorization_pending") {
    await prisma.deviceLoginGrant.update({ where: { id: usable.id }, data: { lastPolledAt: now } });
    return { kind: decision.kind };
  }
  if (decision.kind === "access_denied") {
    await prisma.deviceLoginGrant.delete({ where: { id: usable.id } }).catch(() => undefined);
    return decision;
  }
  if (decision.kind !== "approved" || !usable.userId) return { kind: "expired_token" };

  // Consume atomically: two concurrent polls with the same device code get one session.
  const claimed = await prisma.deviceLoginGrant.updateMany({
    where: { id: usable.id, status: "approved" },
    data: { status: "consumed", consumedAt: now, lastPolledAt: now }
  });
  if (claimed.count !== 1) return { kind: "expired_token" };

  const session = await createSession(usable.userId, {
    clientName: usable.clientName,
    days: DEVICE_SESSION_DAYS
  });
  await prisma.deviceLoginGrant.update({ where: { id: usable.id }, data: { sessionId: session.id } });
  return { kind: "approved", userId: usable.userId };
}

export type PendingDeviceCode = {
  userCode: string;
  clientName: string | null;
  createdAt: Date;
  expiresAt: Date;
};

export async function findPendingDeviceCode(input: string | null | undefined): Promise<PendingDeviceCode | null> {
  const userCode = normalizeUserCode(input);
  if (!userCode) return null;
  const grant = await prisma.deviceLoginGrant.findUnique({ where: { userCode } });
  if (!grant || grant.flow !== "device_code" || grant.status !== "pending" || grant.expiresAt <= new Date()) {
    return null;
  }
  return {
    userCode: formatUserCode(userCode),
    clientName: grant.clientName,
    createdAt: grant.createdAt,
    expiresAt: grant.expiresAt
  };
}

/** Approves or denies a pending pairing code for `userId`. Returns false if the code is not pending. */
export async function decideDeviceCode(input: string | null | undefined, userId: string, decision: "approve" | "deny") {
  const userCode = normalizeUserCode(input);
  if (!userCode) return false;
  const now = new Date();
  const updated = await prisma.deviceLoginGrant.updateMany({
    where: { userCode, flow: "device_code", status: "pending", expiresAt: { gt: now } },
    data: {
      status: decision === "approve" ? "approved" : "denied",
      userId,
      decidedAt: now
    }
  });
  return updated.count === 1;
}

// Flow B — scan to sign in (web → phone) ------------------------------------------------

export async function createHandoff(userId: string) {
  const now = new Date();
  await pruneExpiredGrants(now);
  // Only one live QR per user: showing a new one retires the previous token.
  await prisma.deviceLoginGrant.deleteMany({ where: { userId, flow: "handoff", status: "pending" } });

  const token = generateSecret();
  const grant = await prisma.deviceLoginGrant.create({
    data: {
      flow: "handoff",
      secretHash: hashSecret(token),
      userId,
      expiresAt: new Date(now.getTime() + HANDOFF_TTL_SECONDS * 1000)
    }
  });
  return { id: grant.id, token, expiresAt: grant.expiresAt };
}

export async function handoffStatus(id: string, userId: string) {
  const grant = await prisma.deviceLoginGrant.findFirst({ where: { id, userId, flow: "handoff" } });
  if (!grant) return { status: "expired" as const, clientName: null };
  if (grant.status === "consumed") return { status: "consumed" as const, clientName: grant.clientName };
  if (grant.expiresAt <= new Date()) return { status: "expired" as const, clientName: null };
  return { status: "pending" as const, clientName: null };
}

export async function cancelHandoff(id: string, userId: string) {
  await prisma.deviceLoginGrant.deleteMany({ where: { id, userId, flow: "handoff", status: "pending" } });
}

/** Redeems a scanned QR token. Sets the session cookie on success; returns null if unusable. */
export async function redeemHandoff(token: string, clientName: unknown) {
  const now = new Date();
  const grant = await prisma.deviceLoginGrant.findUnique({ where: { secretHash: hashSecret(token) } });
  if (!grant || grant.flow !== "handoff" || !grant.userId) return null;

  const label = sanitizeClientName(clientName);
  const claimed = await prisma.deviceLoginGrant.updateMany({
    where: { id: grant.id, status: "pending", expiresAt: { gt: now } },
    data: { status: "consumed", consumedAt: now, clientName: label }
  });
  if (claimed.count !== 1) return null;

  const session = await createSession(grant.userId, { clientName: label, days: DEVICE_SESSION_DAYS });
  await prisma.deviceLoginGrant.update({ where: { id: grant.id }, data: { sessionId: session.id } });
  return { userId: grant.userId };
}

// Signed-in devices ---------------------------------------------------------------------

export async function listUserSessions(userId: string) {
  return prisma.authSession.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, clientName: true, createdAt: true, expiresAt: true }
  });
}

export async function revokeUserSession(userId: string, sessionId: string) {
  const deleted = await prisma.authSession.deleteMany({ where: { id: sessionId, userId } });
  return deleted.count === 1;
}
