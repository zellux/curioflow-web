import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentUser } from "@/server/auth";
import { authThrottleStatus, delayAfterFailedAuth } from "@/server/auth-rate-limit";
import { decideDeviceCode } from "@/server/device-login";

/** Flow A, signed-in iOS client: approve or deny a pairing code (e.g. scanned off a Kindle). */
export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    const body = (await request.json().catch(() => null)) as { userCode?: unknown; decision?: unknown } | null;
    const decision = body?.decision === "deny" ? "deny" : body?.decision === "approve" ? "approve" : null;
    if (typeof body?.userCode !== "string" || !decision) {
      return NextResponse.json(
        { code: "invalid_request", message: "userCode and decision (approve | deny) are required", retryable: false },
        { status: 400 }
      );
    }

    const throttleKey = `device-link:${user.id}`;
    const throttle = await authThrottleStatus(throttleKey, null);
    if (!throttle.allowed) {
      return NextResponse.json(
        { code: "authentication_throttled", message: "Too many incorrect codes. Try again later.", retryable: true },
        { status: 429, headers: { "retry-after": String(throttle.retryAfterSeconds) } }
      );
    }

    if (!(await decideDeviceCode(body.userCode, user.id, decision))) {
      await delayAfterFailedAuth(throttleKey, null);
      return NextResponse.json(
        { code: "invalid_code", message: "That code is not valid or has expired", retryable: false },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, decision });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to update the sign-in request", fallbackStatus: 401 });
  }
}
