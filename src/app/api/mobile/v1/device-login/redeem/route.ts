import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/server/auth";
import { redeemHandoff } from "@/server/device-login";
import { mobileSessionBody } from "@/server/mobile-session";

/** Flow B: a phone redeems the token it scanned from the web "Sign in on another device" QR. Public. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; clientName?: unknown } | null;
  if (typeof body?.token !== "string" || !body.token) {
    return NextResponse.json(
      { code: "invalid_request", message: "token is required", retryable: false },
      { status: 400 }
    );
  }

  const redeemed = await redeemHandoff(body.token, body.clientName);
  const user = redeemed ? await getAuthenticatedUser() : null;
  if (!user) {
    return NextResponse.json(
      { code: "expired_token", message: "This QR code expired or was already used. Show a new one.", retryable: false },
      { status: 400, headers: { "cache-control": "no-store" } }
    );
  }
  return NextResponse.json(await mobileSessionBody(user), { headers: { "cache-control": "no-store" } });
}
