"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentUser } from "@/server/auth";
import { decideDeviceCode } from "@/server/device-login";

export async function decideDeviceLinkAction(formData: FormData) {
  const user = await getCurrentUser();
  const code = String(formData.get("code") ?? "");
  const decision = formData.get("decision") === "deny" ? "deny" : "approve";
  const updated = await decideDeviceCode(code, user.id, decision);
  const result = !updated ? "expired" : decision === "approve" ? "approved" : "denied";
  redirect(`/link?result=${result}` as Route);
}
