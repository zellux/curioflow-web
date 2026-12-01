import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { currentSessionId, requireCurrentUser } from "@/server/auth";
import { listUserSessions } from "@/server/device-login";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const [sessions, currentId] = await Promise.all([listUserSessions(user.id), currentSessionId()]);
    return NextResponse.json({
      devices: sessions.map((session) => ({
        id: session.id,
        clientName: session.clientName,
        createdAt: session.createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        current: session.id === currentId
      }))
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to load signed-in devices" });
  }
}
