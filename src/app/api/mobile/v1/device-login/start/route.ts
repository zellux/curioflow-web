import { NextResponse } from "next/server";
import { DeviceLoginCapacityError, startDeviceCodeLogin } from "@/server/device-login";
import { requestBaseUrl } from "@/server/request-base-url";

/** Flow A step 1: a device without a keyboard asks for a pairing code. Public. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { clientName?: unknown } | null;
  try {
    const grant = await startDeviceCodeLogin({
      clientName: body?.clientName,
      baseUrl: requestBaseUrl(request.headers)
    });
    return NextResponse.json(grant, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof DeviceLoginCapacityError) {
      return NextResponse.json(
        { code: "too_many_requests", message: "Too many pending sign-in requests. Try again later.", retryable: true },
        { status: 429, headers: { "retry-after": "60" } }
      );
    }
    throw error;
  }
}
