import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentLibrary, requireCurrentUser } from "@/server/auth";
import {
  getNewsletterAddressForAccount,
  getOrCreateNewsletterAddress,
  newsletterInboxCapability
} from "@/server/newsletter-address";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const capability = newsletterInboxCapability();
    const inbox = await getNewsletterAddressForAccount(user.accountId);
    return NextResponse.json({
      enabled: capability.enabled,
      address: inbox?.status === "active" ? inbox.address : null,
      // Set after the server's newsletter domain changed, so the UI can ask the user to update senders.
      previousAddress: inbox?.status === "active" ? inbox.previousAddress : null
    });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to load newsletter address" });
  }
}

export async function POST() {
  try {
    const [user, library] = await Promise.all([requireCurrentUser(), requireCurrentLibrary()]);
    const capability = newsletterInboxCapability();
    if (!capability.enabled) {
      return NextResponse.json({ error: "Newsletter inbox is not configured on this server" }, { status: 503 });
    }
    const inbox = await getOrCreateNewsletterAddress({
      accountId: user.accountId,
      displayName: user.displayName,
      libraryId: library.id
    });
    return NextResponse.json({ enabled: true, address: inbox.address, previousAddress: inbox.previousAddress }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to create newsletter address" });
  }
}
