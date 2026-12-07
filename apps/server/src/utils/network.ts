import os from "node:os";
import type { NetworkInfoPayload } from "@rrcs/shared";

function isPrivateLanIPv4(ip: string): boolean {
  if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
  if (ip.startsWith("172.")) {
    const second = Number(ip.split(".")[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function getLanNetworkInfo(port: number): NetworkInfoPayload {
  const interfaces = os.networkInterfaces();
  const candidates: string[] = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === "IPv4" && !info.internal) {
        candidates.push(info.address);
      }
    }
  }

  // Prefer standard Wi-Fi / Hotspot LAN addresses first
  candidates.sort((a, b) => {
    const aPriv = isPrivateLanIPv4(a) ? 0 : 1;
    const bPriv = isPrivateLanIPv4(b) ? 0 : 1;
    return aPriv - bPriv;
  });

  const lanUrls = candidates.map((ip) => `http://${ip}:${port}`);
  return {
    port,
    lanUrls,
    primaryLanUrl: lanUrls[0] ?? null,
  };
}

export function isAllowedLanOrigin(origin: string | undefined, configuredOrigin: string): boolean {
  if (!origin) return true;
  if (origin === configuredOrigin) return true;

  try {
    const url = new URL(origin);
    const host = url.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
    return isPrivateLanIPv4(host);
  } catch {
    return false;
  }
}
