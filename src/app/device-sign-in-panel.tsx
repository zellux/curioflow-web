"use client";

import Link from "next/link";
import type { Route } from "next";
import { useCallback, useEffect, useState } from "react";
import { deviceLoginCopy } from "@/app/device-login-copy";
import type { SystemLanguage } from "@/app/i18n";

type Device = {
  id: string;
  clientName: string | null;
  createdAt: string;
  current: boolean;
};

type Handoff =
  | { state: "idle" }
  | { state: "creating" }
  | { state: "showing"; id: string; qrSvg: string; expiresAt: number }
  | { state: "expired" }
  | { state: "used"; clientName: string | null };

const HANDOFF_POLL_MS = 2_000;

export function DeviceSignInPanel({ locale }: { locale: SystemLanguage }) {
  const copy = deviceLoginCopy(locale);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [devicesError, setDevicesError] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<Handoff>({ state: "idle" });
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const loadDevices = useCallback(async () => {
    try {
      const response = await fetch("/api/devices", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const body = await response.json() as { devices: Device[] };
      setDevices(body.devices);
      setDevicesError(false);
    } catch {
      setDevicesError(true);
    }
  }, []);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  // While a QR code is visible: tick the countdown and poll whether a phone used it.
  const showingId = handoff.state === "showing" ? handoff.id : null;
  const showingExpiresAt = handoff.state === "showing" ? handoff.expiresAt : 0;
  useEffect(() => {
    if (!showingId) return;
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= showingExpiresAt) setHandoff({ state: "expired" });
    }, 1_000);
    const poll = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/device-login/handoff/${showingId}`, { cache: "no-store" });
        if (!response.ok) return;
        const body = await response.json() as { status: string; clientName: string | null };
        if (body.status === "consumed") {
          setHandoff({ state: "used", clientName: body.clientName });
          void loadDevices();
        } else if (body.status === "expired") {
          setHandoff({ state: "expired" });
        }
      } catch {
        // Transient network errors: keep showing the code; the next poll retries.
      }
    }, HANDOFF_POLL_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [showingId, showingExpiresAt, loadDevices]);

  async function showQr() {
    setHandoff({ state: "creating" });
    setHandoffError(null);
    try {
      const response = await fetch("/api/device-login/handoff", { method: "POST" });
      if (!response.ok) throw new Error();
      const body = await response.json() as { id: string; qrSvg: string; expiresAt: string };
      setNow(Date.now());
      setHandoff({ state: "showing", id: body.id, qrSvg: body.qrSvg, expiresAt: Date.parse(body.expiresAt) });
    } catch {
      setHandoff({ state: "idle" });
      setHandoffError(copy.qrError);
    }
  }

  function hideQr() {
    if (handoff.state === "showing") {
      void fetch(`/api/device-login/handoff/${handoff.id}`, { method: "DELETE" }).catch(() => undefined);
    }
    setHandoff({ state: "idle" });
  }

  async function revoke(device: Device) {
    setRevoking(device.id);
    try {
      const response = await fetch(`/api/devices/${device.id}`, { method: "DELETE" });
      if (response.ok && device.current) {
        window.location.assign("/login");
        return;
      }
      await loadDevices();
    } finally {
      setRevoking(null);
    }
  }

  const remaining = handoff.state === "showing" ? Math.max(0, Math.ceil((handoff.expiresAt - now) / 1000)) : 0;
  const dateFormat = new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" });

  return (
    <div className="deviceSignInPanel">
      <h3 className="settingsSubsectionTitle">{copy.signInTitle}</h3>
      <p className="settingsAccountPasswordHint">{copy.signInIntro}</p>
      {handoff.state === "showing" ? (
        <div className="deviceHandoff">
          {/* SVG is generated server-side by the qrcode library from a URL we built. */}
          <div className="deviceHandoffQr" role="img" aria-label="QR code" dangerouslySetInnerHTML={{ __html: handoff.qrSvg }} />
          <div className="deviceHandoffMeta">
            <strong>{copy.qrExpiresIn(Math.floor(remaining / 60), remaining % 60)}</strong>
            <p>{copy.qrHint}</p>
            <button className="deviceSecondaryAction" onClick={hideQr} type="button">{copy.hideQr}</button>
          </div>
        </div>
      ) : handoff.state === "used" ? (
        <div className="deviceHandoffResult deviceHandoffResult--success" role="status">
          <span>{copy.qrUsed(handoff.clientName ?? copy.unnamedDevice)}</span>
          <button className="deviceSecondaryAction" onClick={() => setHandoff({ state: "idle" })} type="button">{copy.hideQr}</button>
        </div>
      ) : handoff.state === "expired" ? (
        <div className="deviceHandoffResult" role="status">
          <span>{copy.qrExpired}</span>
          <button className="settingsPasswordAction" onClick={showQr} type="button">{copy.qrNew}</button>
        </div>
      ) : (
        <button className="settingsPasswordAction" disabled={handoff.state === "creating"} onClick={showQr} type="button">
          {handoff.state === "creating" ? copy.creatingQr : copy.showQr}
        </button>
      )}
      {handoffError ? <p className="settingsPasswordNotice settingsPasswordNotice--error" role="alert">{handoffError}</p> : null}

      <div className="settingsAccountDivider" />
      <h3 className="settingsSubsectionTitle">{copy.pairingTitle}</h3>
      <p className="settingsAccountPasswordHint">{copy.pairingIntro}</p>
      <Link className="deviceSecondaryAction" href={"/link" as Route}>{copy.openLink} →</Link>

      <div className="settingsAccountDivider" />
      <h3 className="settingsSubsectionTitle">{copy.devicesTitle}</h3>
      <p className="settingsAccountPasswordHint">{copy.devicesIntro}</p>
      {devicesError ? <p className="settingsPasswordNotice settingsPasswordNotice--error" role="alert">{copy.devicesLoadError}</p> : null}
      {devices ? (
        <ul className="deviceList">
          {devices.map((device) => (
            <li key={device.id}>
              <div>
                <strong>{device.clientName ?? copy.unnamedDevice}</strong>
                <span>
                  {copy.signedInOn(dateFormat.format(new Date(device.createdAt)))}
                  {device.current ? ` · ${copy.thisBrowser}` : ""}
                </span>
              </div>
              <button
                className="deviceSecondaryAction"
                disabled={revoking === device.id}
                onClick={() => void revoke(device)}
                type="button"
              >
                {revoking === device.id ? copy.signingOut : copy.signOutDevice}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
