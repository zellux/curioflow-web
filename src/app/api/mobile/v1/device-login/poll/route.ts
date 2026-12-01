import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/server/auth";
import { pollDeviceCodeLogin } from "@/server/device-login";
import { mobileSessionBody } from "@/server/mobile-session";

const MESSAGES = {
  authorization_pending: "Waiting for the code to be approved",
  slow_down: "Polling too fast; increase the interval by 5 seconds",
  access_denied: "The sign-in request was denied",
  expired_token: "The code expired or was already used"
} as const;

/** Flow A step 3: exchange the device code for a session once approved (RFC 8628 errors). Public. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { deviceCode?: unknown } | null;
  if (typeof body?.deviceCode !== "string" || !body.deviceCode) {
    return NextResponse.json(
      { code: "invalid_request", message: "deviceCode is required", retryable: false },
      { status: 400 }
    );
  }

  const result = await pollDeviceCodeLogin(body.deviceCode);
  if (result.kind !== "approved") {
    return NextResponse.json(
      {
        code: result.kind,
        message: MESSAGES[result.kind],
        retryable: result.kind === "authorization_pending" || result.kind === "slow_down"
      },
      { status: 400, headers: { "cache-control": "no-store" } }
    );
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ code: "expired_token", message: MESSAGES.expired_token, retryable: false }, { status: 400 });
  }
  return NextResponse.json(await mobileSessionBody(user), { headers: { "cache-control": "no-store" } });
}
