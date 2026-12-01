import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentUser } from "@/server/auth";
import { createHandoff } from "@/server/device-login";
import { handoffUrl } from "@/server/device-login-codes";
import { requestBaseUrl } from "@/server/request-base-url";

/** Flow B: the signed-in web app creates a one-time QR code that signs a phone in. */
export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    const serverUrl = requestBaseUrl(request.headers);
    const handoff = await createHandoff(user.id);
    const qrSvg = await QRCode.toString(handoffUrl(serverUrl, handoff.token), {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2
    });
    return NextResponse.json(
      { id: handoff.id, expiresAt: handoff.expiresAt.toISOString(), serverUrl, qrSvg },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to create a sign-in code" });
  }
}
