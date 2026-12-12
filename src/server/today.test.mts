import test from "node:test";
import assert from "node:assert/strict";
import { pickDailyHighlight, remainingReadingMinutes } from "./today.ts";
import type { LibraryAnnotationEntry } from "@/server/annotations";

function makeAnnotation(id: string, createdAt: string): LibraryAnnotationEntry {
  return {
    id,
    itemId: `item-${id}`,
    quote: `Quote ${id}`,
    note: null,
    colorKey: "yellow",
    colorHex: "#F3D27A",
    language: "original",
    pdfPage: null,
    createdAt,
    item: {
      id: `item-${id}`,
      title: `Title ${id}`,
      author: null,
      url: "https://example.com/post",
      type: "url",
      sourceName: "Example",
      archivedAt: null
    }
  };
}

test("remainingReadingMinutes returns null when total minutes is missing and at least 1 minute when valid", () => {
  assert.equal(remainingReadingMinutes(null, 0.5), null);
  assert.equal(remainingReadingMinutes(0, 0.5), null);
  assert.equal(remainingReadingMinutes(10, 0.62), 4);
  assert.equal(remainingReadingMinutes(10, 0.99), 1);
  assert.equal(remainingReadingMinutes(8, 0), 8);
});

test("pickDailyHighlight prefers annotations older than 7 days and stays stable within the same UTC day", () => {
  const now = new Date("2026-12-12T18:00:00Z");
  const recent = makeAnnotation("recent", "2026-12-11T10:00:00Z");
  const oldA = makeAnnotation("old-a", "2026-11-01T10:00:00Z");
  const oldB = makeAnnotation("old-b", "2026-11-15T10:00:00Z");

  const first = pickDailyHighlight([recent, oldA, oldB], now);
  const second = pickDailyHighlight([recent, oldA, oldB], new Date("2026-12-12T23:59:00Z"));
  assert.ok(first);
  assert.notEqual(first.id, "recent");
  assert.equal(first.id, second?.id);
});

test("pickDailyHighlight falls back to recent annotations when no older ones exist", () => {
  const now = new Date("2026-12-12T18:00:00Z");
  const recent = makeAnnotation("recent", "2026-12-11T10:00:00Z");
  assert.equal(pickDailyHighlight([recent], now)?.id, "recent");
  assert.equal(pickDailyHighlight([], now), null);
});
