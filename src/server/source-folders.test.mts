import assert from "node:assert/strict";
import test from "node:test";
import { MAX_FOLDER_NAME_LENGTH, parseFeedLayout, parseFolderName, parseFolderOrder } from "./source-folders.ts";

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

test("parseFolderOrder ignores malformed JSON and non-string entries", () => {
  assert.deepEqual(parseFolderOrder(null), []);
  assert.deepEqual(parseFolderOrder("not json"), []);
  assert.deepEqual(parseFolderOrder('{"a":1}'), []);
  assert.deepEqual(parseFolderOrder('["Design", 3, "Research"]'), ["Design", "Research"]);
});

test("parseFeedLayout accepts a valid layout and normalizes folder names", () => {
  const result = parseFeedLayout({ root: ["a"], folders: [{ name: "  Design  ", feeds: ["b", "c"] }, { name: "Empty", feeds: [] }] });
  assert.deepEqual(result, { ok: true, layout: { root: ["a"], folders: [{ name: "Design", feeds: ["b", "c"] }, { name: "Empty", feeds: [] }] } });
});

test("parseFeedLayout rejects duplicates and bad shapes", () => {
  assert.equal(parseFeedLayout(null).ok, false);
  assert.equal(parseFeedLayout({ root: [] }).ok, false);
  assert.equal(parseFeedLayout({ root: ["a"], folders: [{ name: "X", feeds: ["a"] }] }).ok, false);
  assert.equal(parseFeedLayout({ root: [], folders: [{ name: "X", feeds: [] }, { name: " X ", feeds: [] }] }).ok, false);
  assert.equal(parseFeedLayout({ root: [], folders: [{ name: "", feeds: [] }] }).ok, false);
  assert.equal(parseFeedLayout({ root: [7], folders: [] }).ok, false);
});
