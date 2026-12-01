const MOBILE_SESSION_PATHS = new Set([
  "/api/mobile/session",
  "/api/mobile/v1/session"
]);

const MOBILE_SESSION_METHODS = new Set(["GET", "POST", "DELETE"]);

/** Device-login steps run before the device has a session; each authenticates with its own secret. */
const PUBLIC_DEVICE_LOGIN_PATHS = new Set([
  "/api/mobile/v1/device-login/start",
  "/api/mobile/v1/device-login/poll",
  "/api/mobile/v1/device-login/redeem"
]);

export function isPublicMobileSessionRequest(pathname: string, method: string) {
  if (PUBLIC_DEVICE_LOGIN_PATHS.has(pathname)) return method.toUpperCase() === "POST";
  return MOBILE_SESSION_PATHS.has(pathname) && MOBILE_SESSION_METHODS.has(method.toUpperCase());
}
