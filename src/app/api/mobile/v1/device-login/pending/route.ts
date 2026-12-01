import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentUser } from "@/server/auth";
import { authThrottleStatus, delayAfterFailedAuth } from "@/server/auth-rate-limit";
import { findPendingDeviceCode } from "@/server/device-login";

/** Flow A, signed-in iOS client: show what is asking to sign in before approving it. */
export async function GET(request: Request) {
  try {
    const user = await requireCurrentUser();
    const throttleKey = `device-link:${user.id}`;
    const throttle = await authThrottleStatus(throttleKey, null);
    if (!throttle.allowed) {
      return NextResponse.json(
        { code: "authentication_throttled", message: "Too many incorrect codes. Try again later.", retryable: true },
        { status: 429, headers: { "retry-after": String(throttle.retryAfterSeconds) } }
      );
    }

    const pending = await findPendingDeviceCode(new URL(request.url).searchParams.get("code"));
    if (!pending) {
      await delayAfterFailedAuth(throttleKey, null);
      return NextResponse.json(
        { code: "invalid_code", message: "That code is not valid or has expired", retryable: false },
        { status: 404 }
      );
    }
    return NextResponse.json(pending);
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to look up the code", fallbackStatus: 401 });
  }
}
