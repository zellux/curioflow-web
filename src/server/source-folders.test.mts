import assert from "node:assert/strict";
import test from "node:test";
import { MAX_FOLDER_NAME_LENGTH, parseFolderName } from "./source-folders.ts";

test("parseFolderName treats null and blank names as the top level", () => {
  assert.deepEqual(parseFolderName(null), { ok: true, name: null });
  assert.deepEqual(parseFolderName(""), { ok: true, name: null });
  assert.deepEqual(parseFolderName("   \t "), { ok: true, name: null });
});

test("parseFolderName trims and collapses whitespace", () => {
  assert.deepEqual(parseFolderName("  Machine   Learning \n"), { ok: true, name: "Machine Learning" });
});

test("parseFolderName rejects non-strings and overly long names", () => {
  assert.equal(parseFolderName(42).ok, false);
  assert.equal(parseFolderName(undefined).ok, false);
  assert.equal(parseFolderName("x".repeat(MAX_FOLDER_NAME_LENGTH)).ok, true);
  assert.equal(parseFolderName("x".repeat(MAX_FOLDER_NAME_LENGTH + 1)).ok, false);
});
