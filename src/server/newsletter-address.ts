import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/server/db";
import { newsletterInboundConfiguration } from "@/server/newsletter-inbound-config";

function addressPrefix(value: string) {
  const normalized = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return normalized || "reader";
}

function tokenHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// Addresses look like `<prefix>.<token>@<domain>`. The prefix and token never contain ".",
// and token_hash is unique, so the token identifies the inbox independent of the domain.
export function splitNewsletterAddress(value: string) {
  const address = value.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return null;
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  const token = local.slice(local.lastIndexOf(".") + 1);
  if (!token || token === local) return null;
  return { local, domain, token };
}

// The stored address under the currently configured domain, or null if it is already current.
export function addressForDomain(address: string, domain: string | null) {
  const parts = splitNewsletterAddress(address);
  if (!parts || !domain || parts.domain === domain) return null;
  return `${parts.local}@${domain}`;
}

// Domains a recipient may use for a stored inbox: the configured domain, the stored one, and
// the one before the last domain change (mail can keep arriving there while MX moves over).
export function acceptedRecipientDomains(input: { address: string; previousAddress: string | null }, configuredDomain: string | null) {
  return new Set([
    configuredDomain,
    splitNewsletterAddress(input.address)?.domain,
    input.previousAddress ? splitNewsletterAddress(input.previousAddress)?.domain : null
  ].filter((domain): domain is string => Boolean(domain)));
}

export function newsletterInboxCapability() {
  const configuration = newsletterInboundConfiguration();
  return { enabled: configuration.enabled, domain: configuration.domain };
}

// Moves an inbox to the configured domain when CURIOFLOW_NEWSLETTER_INBOUND_DOMAIN changed,
// keeping the personal part and remembering the old address.
async function moveToConfiguredDomain<T extends { id: string; address: string }>(inbox: T): Promise<T> {
  const next = addressForDomain(inbox.address, newsletterInboundConfiguration().domain);
  if (!next) return inbox;
  try {
    return await prisma.newsletterAddress.update({
      where: { id: inbox.id },
      data: { address: next, previousAddress: inbox.address }
    }) as unknown as T;
  } catch {
    // A concurrent request moved it first (unique address); read the current row.
    return (await prisma.newsletterAddress.findUnique({ where: { id: inbox.id } }) as unknown as T | null) ?? inbox;
  }
}

export async function getNewsletterAddressForAccount(accountId: string) {
  const inbox = await prisma.newsletterAddress.findUnique({ where: { accountId } });
  return inbox ? moveToConfiguredDomain(inbox) : null;
}

// Resolves SMTP recipients to active inboxes. Exact matches on the current or previous address
// always count; otherwise the token identifies the inbox, so mail sent to an address under the
// previous domain still arrives after a domain change. Returns each inbox once.
export async function findActiveNewsletterAddresses(recipients: string[]) {
  const configuredDomain = newsletterInboundConfiguration().domain;
  const normalized = [...new Set(recipients.map((recipient) => recipient.trim().toLowerCase()).filter(Boolean))];
  const byToken = new Map<string, { local: string; domain: string }[]>();
  for (const recipient of normalized) {
    const parts = splitNewsletterAddress(recipient);
    if (!parts) continue;
    const hash = tokenHash(parts.token);
    byToken.set(hash, [...(byToken.get(hash) ?? []), parts]);
  }
  if (!normalized.length) return [];

  const inboxes = await prisma.newsletterAddress.findMany({
    where: {
      status: "active",
      OR: [
        { address: { in: normalized } },
        { previousAddress: { in: normalized } },
        ...(byToken.size ? [{ tokenHash: { in: [...byToken.keys()] } }] : [])
      ]
    }
  });
  const exact = new Set(normalized);
  return inboxes.filter((inbox) => {
    if (exact.has(inbox.address) || (inbox.previousAddress && exact.has(inbox.previousAddress))) return true;
    const stored = splitNewsletterAddress(inbox.address);
    const domains = acceptedRecipientDomains(inbox, configuredDomain);
    return (byToken.get(inbox.tokenHash) ?? []).some((parts) => parts.local === stored?.local && domains.has(parts.domain));
  });
}

export async function getOrCreateNewsletterAddress(input: {
  accountId: string;
  displayName: string;
  libraryId: string;
}) {
  const configuration = newsletterInboundConfiguration();
  const domain = configuration.domain;
  if (!configuration.enabled || !domain) throw new Error("Newsletter inbox is not configured on this server");

  const existing = await getNewsletterAddressForAccount(input.accountId);
  if (existing) return existing;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = randomBytes(6).toString("base64url").toLowerCase();
    const address = `${addressPrefix(input.displayName)}.${token}@${domain}`;
    try {
      return await prisma.newsletterAddress.create({
        data: {
          accountId: input.accountId,
          libraryId: input.libraryId,
          address,
          tokenHash: tokenHash(token)
        }
      });
    } catch (error) {
      const racedAddress = await getNewsletterAddressForAccount(input.accountId);
      if (racedAddress) return racedAddress;
      if (attempt === 4) throw error;
    }
  }

  throw new Error("Unable to allocate newsletter address");
}
