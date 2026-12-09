// Reading color schemes synced to mobile clients. The exact scheme is stored in
// reading_preferences.color_mode; clients that predate `colorScheme` only decode
// "bright" | "dark", so responses also carry that legacy projection as `colorMode`.

export const DEFAULT_COLOR_SCHEME = "bright";
const LEGACY_COLOR_MODES = new Set(["bright", "dark"]);
const COLOR_SCHEMES = new Set(["bright", "white", "dark", "black", "system"]);

export function normalizeColorScheme(value: string | null | undefined) {
  return value && COLOR_SCHEMES.has(value) ? value : DEFAULT_COLOR_SCHEME;
}

export function legacyColorMode(scheme: string) {
  return scheme === "dark" || scheme === "black" ? "dark" : "bright";
}

export function colorSettings(stored: string | null | undefined) {
  const colorScheme = normalizeColorScheme(stored);
  return { colorMode: legacyColorMode(colorScheme), colorScheme };
}

/**
 * The scheme to store for a settings push, or undefined to keep the current one.
 * Older clients echo the legacy colorMode with every push; an echo that matches the stored
 * scheme's projection (e.g. "bright" while White is stored) must not reset the scheme.
 */
export function resolveColorSchemeUpdate(stored: string, update: { colorMode?: string; colorScheme?: string }) {
  if (update.colorScheme) return normalizeColorScheme(update.colorScheme);
  if (!update.colorMode || !LEGACY_COLOR_MODES.has(update.colorMode)) return undefined;
  return update.colorMode === legacyColorMode(normalizeColorScheme(stored)) ? undefined : update.colorMode;
}
