import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentUser } from "@/server/auth";
import { cancelHandoff, handoffStatus } from "@/server/device-login";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await requireCurrentUser();
    return NextResponse.json(await handoffStatus(id, user.id), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to load sign-in status" });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await requireCurrentUser();
    await cancelHandoff(id, user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to cancel the sign-in code" });
  }
}
