import assert from "node:assert/strict";
import test from "node:test";
import { acceptedRecipientDomains, addressForDomain, splitNewsletterAddress } from "./newsletter-address.ts";

test("splitNewsletterAddress separates prefix, token, and domain", () => {
  assert.deepEqual(splitNewsletterAddress("Reader.Ab-c_d1@Inbox.Example.com "), {
    local: "reader.ab-c_d1",
    domain: "inbox.example.com",
    token: "ab-c_d1"
  });
  assert.equal(splitNewsletterAddress("no-token@inbox.example.com"), null);
  assert.equal(splitNewsletterAddress("reader.abc"), null);
  assert.equal(splitNewsletterAddress("reader.abc@"), null);
});

test("addressForDomain keeps the personal part and swaps the domain", () => {
  assert.equal(addressForDomain("reader.abc123@old.example.com", "new.example.com"), "reader.abc123@new.example.com");
  assert.equal(addressForDomain("reader.abc123@new.example.com", "new.example.com"), null);
  assert.equal(addressForDomain("reader.abc123@old.example.com", null), null);
});

test("acceptedRecipientDomains covers configured, stored, and previous domains", () => {
  const domains = acceptedRecipientDomains(
    { address: "reader.abc@new.example.com", previousAddress: "reader.abc@old.example.com" },
    "newer.example.com"
  );
  assert.deepEqual([...domains].sort(), ["new.example.com", "newer.example.com", "old.example.com"]);
  assert.deepEqual([...acceptedRecipientDomains({ address: "reader.abc@a.example.com", previousAddress: null }, null)], ["a.example.com"]);
});
