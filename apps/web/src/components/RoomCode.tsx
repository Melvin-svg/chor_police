import { useEffect, useState } from "react";
import type { NetworkInfoPayload } from "@rrcs/shared";
import { Check, Copy, Link2, QrCode } from "lucide-react";

interface RoomCodeProps {
  roomCode: string;
}

function resolveLanBaseUrls(info: NetworkInfoPayload): string[] {
  const currentPort = window.location.port;
  const isViteDev = import.meta.env.DEV && currentPort && currentPort !== String(info.port);
  if (!isViteDev) return info.lanUrls;

  return info.lanUrls.map((url) => {
    try {
      const parsed = new URL(url);
      parsed.port = currentPort;
      return parsed.origin;
    } catch {
      return url;
    }
  });
}

export function RoomCode({ roomCode }: RoomCodeProps) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [selectedBaseUrl, setSelectedBaseUrl] = useState<string>(window.location.origin);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [showQr, setShowQr] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/network-info")
      .then((res) => (res.ok ? (res.json() as Promise<NetworkInfoPayload>) : null))
      .then((info) => {
        if (!active || !info) return;
        const resolvedUrls = resolveLanBaseUrls(info);
        setLanUrls(resolvedUrls);
        if (
          resolvedUrls[0] &&
          (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
        ) {
          setSelectedBaseUrl(resolvedUrls[0]);
        }
      })
      .catch(() => {
        // Network info is optional (e.g. standalone preview)
      });
    return () => {
      active = false;
    };
  }, []);

  const inviteUrl = `${selectedBaseUrl}/join/${roomCode}`;

  useEffect(() => {
    if (!showQr) return;
    let cancelled = false;
    // Dynamically import qrcode only when QR rendering is visible to keep initial phone bundle small
    import("qrcode")
      .then((mod) =>
        mod.default.toDataURL(inviteUrl, {
          width: 320,
          margin: 1,
          color: { dark: "#2b1d16", light: "#fffdf7" },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUrl, showQr]);

  const copyText = async (text: string, type: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // Clipboard can be blocked on plain-HTTP LAN origins
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="label">Room code</p>
        <div className="mt-1.5 flex gap-1.5" aria-label={`Room code ${roomCode.split("").join(" ")}`}>
          {roomCode.split("").map((ch, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="chit-folded flex h-14 flex-1 items-center justify-center rounded-md font-display text-[32px] text-ink sm:h-16 sm:text-[38px]"
              style={{ transform: `rotate(${[-2, 1.5, -1, 2, -1.5, 1][i % 6]}deg)` }}
            >
              {ch}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copyText(roomCode, "code")} className="btn btn-ghost btn-sm">
          {copied === "code" ? <Check className="h-4 w-4 text-leaf" /> : <Copy className="h-4 w-4" />}
          {copied === "code" ? "Copied" : "Copy code"}
        </button>
        <button type="button" onClick={() => void copyText(inviteUrl, "link")} className="btn btn-ghost btn-sm">
          {copied === "link" ? <Check className="h-4 w-4 text-leaf" /> : <Link2 className="h-4 w-4" />}
          {copied === "link" ? "Link copied" : "Copy invite link"}
        </button>
        <button
          type="button"
          onClick={() => setShowQr((v) => !v)}
          aria-pressed={showQr}
          className="btn btn-ghost btn-sm"
        >
          <QrCode className="h-4 w-4" />
          {showQr ? "Hide QR" : "Show QR"}
        </button>
      </div>

      {showQr && (
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-cotton/70 p-4 sm:flex-row sm:items-start lg:flex-col lg:items-center xl:flex-row xl:items-start">
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt={`QR code to join room ${roomCode}`}
              className="h-40 w-40 shrink-0 rounded-lg border border-line bg-paper p-1.5"
            />
          )}
          <div className="w-full space-y-2 text-ink-soft">
            <p className="font-semibold text-ink">Same Wi-Fi or hotspot</p>
            <p>Everyone joins your network, then scans the code or opens:</p>
            <p className="rounded-lg border border-line bg-paper px-3 py-1.5 font-mono text-sm text-indigo [overflow-wrap:anywhere]">
              {inviteUrl}
            </p>
            {lanUrls.length > 1 && (
              <div>
                <label htmlFor="lan-interface-select" className="label">
                  Network address
                </label>
                <select
                  id="lan-interface-select"
                  value={selectedBaseUrl}
                  onChange={(e) => setSelectedBaseUrl(e.target.value)}
                  className="field mt-1 !min-h-10 !py-1.5 text-sm"
                >
                  {lanUrls.map((url) => (
                    <option key={url} value={url}>
                      {url}
                    </option>
                  ))}
                  <option value={window.location.origin}>{window.location.origin}</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
