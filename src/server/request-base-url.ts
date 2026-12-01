/** Public origin used in links handed to other devices (emails, pairing URLs, QR codes). */
export function requestBaseUrl(requestHeaders: Headers) {
  const configured = process.env.CURIOFLOW_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
  if (!host) return "http://localhost:3000";

  const proto =
    requestHeaders.get("x-forwarded-proto") ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");

  return `${proto}://${host}`;
}
