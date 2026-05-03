import { getCookie } from "@tanstack/react-start";

// ── Session Cookie Helpers ──
// These functions work on both client and server

function getSessionSecret(): string {
  if (typeof process !== "undefined" && process.env) {
    const secret = process.env.DISCORD_CLIENT_SECRET;
    if (!secret) {
      return "zync-fallback-secret-change-me";
    }
    return secret;
  }
  return "zync-fallback-secret-change-me";
}

function maskIp(ip: string): string {
  if (ip === "unknown") return "unknown";
  const v4 = ip.match(/^(\d+\.\d+)\.\d+\.\d+$/);
  if (v4) return `${v4[1]}.*.*`;
  const parts = ip.split(":");
  if (parts.length > 4) return parts.slice(0, 4).join(":") + "::**";
  return ip.slice(0, 8) + "***";
}

export interface SessionData {
  userId: string;
  name: string;
  avatar: string | null;
  inGuild: boolean;
  ip: string;
  device: string;
  browser: string;
  os: string;
  connectionType?: string;
  effectiveType?: string;
  downlink?: number | null;
  suspicious?: boolean;
  suspiciousReason?: string | null;
  timestamp: string;
  exp: number;
}

export function parseSessionCookie(): SessionData | null {
  if (typeof window === "undefined") return null;

  const cookie = getCookie("za_session");
  if (!cookie) return null;

  const dotIndex = cookie.lastIndexOf(".");
  if (dotIndex === -1) return null;

  const encodedPayload = cookie.slice(0, dotIndex);
  const signature = cookie.slice(dotIndex + 1);

  let payload: string;
  try {
    payload = atob(encodedPayload);
  } catch {
    return null;
  }

  let session: SessionData;
  try {
    session = JSON.parse(payload);
  } catch {
    return null;
  }

  if (Date.now() > session.exp) return null;

  return session;
}

export function getVerifiedSessionData(): SessionData | null {
  return parseSessionCookie();
}

export function clearSessionCookie() {
  if (typeof window === "undefined") return;
  // Note: This only clears client-side, server-side clearing happens via API
  document.cookie = "za_session=; path=/; max-age=0";
}
