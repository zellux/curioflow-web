import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("changing the newsletter domain moves addresses and keeps old mail arriving", async () => {
  const directory = mkdtempSync(join(tmpdir(), "curioflow-newsletter-domain-"));
  const env = { ...process.env };
  process.env.DATABASE_URL = `file:${join(directory, "test.db")}`;
  process.env.CURIOFLOW_NEWSLETTER_S3_BUCKET = "test-mail";
  process.env.CURIOFLOW_NEWSLETTER_INBOUND_DOMAIN = "old.example.com";
  process.env.CURIOFLOW_NEWSLETTER_SQS_URL = "https://sqs.example.com/test";
  process.env.AWS_REGION = "us-west-2";
  execFileSync(process.execPath, ["prisma/apply-migrations.mjs"], { env: process.env, stdio: "pipe" });
  const { prisma } = await import("./db.ts");
  const { getNewsletterAddressForAccount, getOrCreateNewsletterAddress } = await import("./newsletter-address.ts");
  const { enqueueNewsletterEvent } = await import("./newsletter-jobs.ts");
  const event = (id: string, recipient: string) => JSON.stringify({
    mail: { messageId: id, destination: [recipient], timestamp: new Date().toISOString(), commonHeaders: { subject: "Issue" } },
    receipt: { recipients: [recipient], action: { bucketName: "test-mail", objectKey: id } }
  });
  try {
    const account = await prisma.account.create({ data: { name: "Domain test" } });
    const library = await prisma.library.create({ data: { accountId: account.id, name: "Library" } });
    const created = await getOrCreateNewsletterAddress({ accountId: account.id, displayName: "Reader", libraryId: library.id });
    assert.match(created.address, /^reader\.[a-z0-9_-]+@old\.example\.com$/);
    const local = created.address.split("@")[0];

    // The administrator moves the inbound domain.
    process.env.CURIOFLOW_NEWSLETTER_INBOUND_DOMAIN = "new.example.com";
    const moved = await getNewsletterAddressForAccount(account.id);
    assert.equal(moved?.address, `${local}@new.example.com`);
    assert.equal(moved?.previousAddress, created.address);
    assert.equal((await getNewsletterAddressForAccount(account.id))?.address, `${local}@new.example.com`);

    // Mail to the new and the old address both reach the inbox; other domains and tokens do not.
    assert.ok(await enqueueNewsletterEvent(event("to-new", `${local}@new.example.com`)));
    assert.ok(await enqueueNewsletterEvent(event("to-old", created.address.toUpperCase())));
    assert.equal(await enqueueNewsletterEvent(event("to-other-domain", `${local}@attacker.example.com`)), undefined);
    assert.equal(await enqueueNewsletterEvent(event("wrong-token", "reader.nope@new.example.com")), undefined);
    const jobs = await prisma.job.findMany({ where: { type: "ingest_newsletter" } });
    assert.equal(jobs.length, 2);
    for (const job of jobs) assert.equal((JSON.parse(job.payloadJson) as { address: string }).address, `${local}@new.example.com`);
  } finally {
    const { prisma } = await import("./db.ts");
    await prisma.$disconnect();
    process.env = env;
    rmSync(directory, { recursive: true, force: true });
  }
});
