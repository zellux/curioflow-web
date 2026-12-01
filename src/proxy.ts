import { NextResponse, type NextRequest } from "next/server";
import { isPublicMobileSessionRequest } from "@/server/proxy-auth";

const SESSION_COOKIE_NAME = "curioflow_session";
const PROTECTED_PREFIXES = [
  "/app",
  "/home",
  "/api",
  "/add",
  "/archive",
  "/ask",
  "/briefing",
  "/item",
  "/link",
  "/newsletters",
  "/read",
  "/recent-posts",
  "/settings",
  "/source",
  "/status",
  "/subscriptions"
];

function isProtectedPath(pathname: string) {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isPublicTokenEndpoint(pathname: string, method: string) {
  return isPublicMobileSessionRequest(pathname, method) || pathname === "/api/account/export/download"
    // This route validates either a session or an exact-image signature itself.
    || (method === "GET" && pathname.startsWith("/api/article-images/"))
    // Internal app-to-worker wake requests authenticate with an HMAC token derived from CURIOFLOW_SECRET_KEY.
    || (method === "POST" && pathname === "/api/internal/worker/wake");
}

function isInfrastructureProbe(pathname: string) {
  return pathname === "/api/health/live" || pathname === "/api/health/ready";
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/app") {
    return NextResponse.redirect(new URL(`/home${search}`, request.url));
  }

  if (isPublicTokenEndpoint(pathname, request.method) || isInfrastructureProbe(pathname)) return NextResponse.next();
  if (!isProtectedPath(pathname)) return NextResponse.next();

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sessionCookie) return NextResponse.next();

  if (pathname.startsWith("/api")) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("returnTo", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}
