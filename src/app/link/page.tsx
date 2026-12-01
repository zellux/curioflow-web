import Link from "next/link";
import type { Route } from "next";
import { cookies } from "next/headers";
import { AuthShell } from "@/app/auth-shell";
import { deviceLoginCopy } from "@/app/device-login-copy";
import { normalizeSystemLanguage } from "@/app/i18n";
import { decideDeviceLinkAction } from "@/app/link/actions";
import { getCurrentUser } from "@/server/auth";
import { authThrottleStatus, delayAfterFailedAuth } from "@/server/auth-rate-limit";
import { findPendingDeviceCode } from "@/server/device-login";

export const dynamic = "force-dynamic";

type LinkPageProps = {
  searchParams?: Promise<{ code?: string; result?: string }>;
};

export default async function LinkPage({ searchParams }: LinkPageProps) {
  const params = (await searchParams) ?? {};
  const user = await getCurrentUser();
  const locale = normalizeSystemLanguage((await cookies()).get("curioflow-system-language")?.value);
  const copy = deviceLoginCopy(locale);

  if (params.result === "approved" || params.result === "denied" || params.result === "expired") {
    const [title, body] = params.result === "approved"
      ? [copy.approvedTitle, copy.approvedBody]
      : params.result === "denied"
        ? [copy.deniedTitle, copy.deniedBody]
        : [copy.expiredTitle, copy.expiredBody];
    return (
      <AuthShell>
        <section className="authCard deviceLinkCard" aria-labelledby="link-title">
          <div className="authCardHeader">
            <p className="authCardEyebrow">{copy.linkEyebrow}</p>
            <h2 id="link-title">{title}</h2>
            <p>{body}</p>
          </div>
          {params.result === "approved" ? (
            <Link className="authSubmit" href="/home">
              <span>{copy.backToLibrary}</span>
              <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <Link className="authSubmit" href={"/link" as Route}>
              <span>{copy.continue}</span>
              <span aria-hidden="true">→</span>
            </Link>
          )}
        </section>
      </AuthShell>
    );
  }

  const enteredCode = typeof params.code === "string" ? params.code.slice(0, 16) : "";
  let error: string | null = null;

  if (enteredCode) {
    const throttleKey = `device-link:${user.id}`;
    const throttle = await authThrottleStatus(throttleKey, null);
    if (!throttle.allowed) {
      error = copy.throttled;
    } else {
      const pending = await findPendingDeviceCode(enteredCode);
      if (pending) {
        const requested = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(pending.createdAt);
        return (
          <AuthShell>
            <section className="authCard deviceLinkCard" aria-labelledby="link-title">
              <div className="authCardHeader">
                <p className="authCardEyebrow">{copy.linkEyebrow}</p>
                <h2 id="link-title">{copy.confirmTitle}</h2>
                <p>{copy.confirmIntro}</p>
              </div>
              <dl className="deviceLinkSummary">
                <div>
                  <dt>{copy.codeLabel}</dt>
                  <dd className="deviceLinkCode">{pending.userCode}</dd>
                </div>
                <div>
                  <dt>{copy.deviceLabel}</dt>
                  <dd>{pending.clientName ?? copy.unknownDevice}</dd>
                </div>
                <div>
                  <dt>{copy.requestedAt}</dt>
                  <dd>{requested}</dd>
                </div>
              </dl>
              <form action={decideDeviceLinkAction} className="deviceLinkActions">
                <input type="hidden" name="code" value={pending.userCode} />
                <button className="authSubmit" name="decision" value="approve" type="submit">
                  <span>{copy.approve}</span>
                  <span aria-hidden="true">→</span>
                </button>
                <button className="deviceLinkDeny" name="decision" value="deny" type="submit">{copy.deny}</button>
              </form>
            </section>
          </AuthShell>
        );
      }
      await delayAfterFailedAuth(throttleKey, null);
      error = copy.invalidCode;
    }
  }

  return (
    <AuthShell>
      <section className="authCard deviceLinkCard" aria-labelledby="link-title">
        <div className="authCardHeader">
          <p className="authCardEyebrow">{copy.linkEyebrow}</p>
          <h2 id="link-title">{copy.linkTitle}</h2>
          <p>{copy.linkIntro}</p>
        </div>
        <form action="/link" method="get" className="authForm">
          <div className="authField">
            <label htmlFor="code">{copy.codeLabel}</label>
            <input
              id="code"
              name="code"
              className="deviceLinkCodeInput"
              defaultValue={enteredCode}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={16}
              placeholder={copy.codePlaceholder}
              required
              autoFocus
            />
          </div>
          {error ? <p className="authNotice authNoticeError" role="alert">{error}</p> : null}
          <button className="authSubmit" type="submit">
            <span>{copy.continue}</span>
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </section>
    </AuthShell>
  );
}
