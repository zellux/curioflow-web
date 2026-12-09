import assert from "node:assert/strict";
import test from "node:test";
import { colorSettings, resolveColorSchemeUpdate } from "./reading-color-scheme.ts";

test("responses carry the exact scheme and a legacy bright/dark projection", () => {
  assert.deepEqual(colorSettings("white"), { colorMode: "bright", colorScheme: "white" });
  assert.deepEqual(colorSettings("black"), { colorMode: "dark", colorScheme: "black" });
  assert.deepEqual(colorSettings("system"), { colorMode: "bright", colorScheme: "system" });
  assert.deepEqual(colorSettings("dark"), { colorMode: "dark", colorScheme: "dark" });
  assert.deepEqual(colorSettings(null), { colorMode: "bright", colorScheme: "bright" });
  assert.deepEqual(colorSettings("neon"), { colorMode: "bright", colorScheme: "bright" });
});

test("new clients set the scheme directly", () => {
  assert.equal(resolveColorSchemeUpdate("bright", { colorScheme: "black", colorMode: "dark" }), "black");
  assert.equal(resolveColorSchemeUpdate("black", { colorScheme: "system" }), "system");
});

test("a legacy echo of the stored projection keeps the stored scheme", () => {
  assert.equal(resolveColorSchemeUpdate("white", { colorMode: "bright" }), undefined);
  assert.equal(resolveColorSchemeUpdate("black", { colorMode: "dark" }), undefined);
  assert.equal(resolveColorSchemeUpdate("system", { colorMode: "bright" }), undefined);
});

test("a legacy client switching between light and dark still takes effect", () => {
  assert.equal(resolveColorSchemeUpdate("white", { colorMode: "dark" }), "dark");
  assert.equal(resolveColorSchemeUpdate("black", { colorMode: "bright" }), "bright");
  assert.equal(resolveColorSchemeUpdate("bright", { colorMode: "neon" }), undefined);
});
