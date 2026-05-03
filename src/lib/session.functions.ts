import { createIsomorphicFn } from "@tanstack/react-start";

// ── Activity Log (in-memory) ──
// Stores the last N verification events per user for dashboard display.

interface ActivityLogEntry {
  event: string;
  timestamp: string;
  device: string;
  browser: string;
  os: string;
  ip: string;
  connectionType: string;
  suspicious: boolean;
  inGuild: boolean;
  success: boolean;
  errorCode?: string;
}

const activityLogsByUser = new Map<string, ActivityLogEntry[]>();
const MAX_LOG_ENTRIES = 20;

export function recordActivityLog(userId: string, entry: ActivityLogEntry) {
  let logs = activityLogsByUser.get(userId);
  if (!logs) {
    logs = [];
    activityLogsByUser.set(userId, logs);
  }
  logs.unshift(entry); // newest first
  if (logs.length > MAX_LOG_ENTRIES) {
    logs.length = MAX_LOG_ENTRIES;
  }
}

export function getActivityLogs(userId: string): ActivityLogEntry[] {
  return activityLogsByUser.get(userId) ?? [];
}

// ── Session Helpers (client and server) ──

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

// Client-side cookie parsing
function getCookieClient(name: string): string | null {
  if (typeof document === "undefined") return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    const cookieValue = parts.pop();
    if (cookieValue) return cookieValue.split(";").shift() || null;
  }
  return null;
}

function parseSessionCookie(): {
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
} | null {
  const cookie = getCookieClient("za_session");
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

  let session: any;
  try {
    session = JSON.parse(payload);
  } catch {
    return null;
  }

  if (Date.now() > session.exp) return null;

  return session;
}

// ── Isomorphic Functions ──

/** Get verified session data (works on client and server) */
export const getVerifiedSession = createIsomorphicFn()
  .server(async () => {
    const session = parseSessionCookie();
    if (!session) return { valid: false as const };

    return {
      valid: true as const,
      user: { id: session.userId, name: session.name, avatar: session.avatar },
      inGuild: session.inGuild,
      suspicious: session.suspicious ?? false,
      suspiciousReason: session.suspiciousReason ?? null,
      meta: {
        ip: session.ip,
        device: session.device,
        browser: session.browser,
        os: session.os,
        connectionType: session.connectionType ?? "Desconhecido",
        effectiveType: session.effectiveType ?? "Desconhecido",
        downlink: session.downlink ?? null,
        timestamp: session.timestamp,
      },
    };
  })
  .client(() => {
    const session = parseSessionCookie();
    if (!session) return { valid: false as const };

    return {
      valid: true as const,
      user: { id: session.userId, name: session.name, avatar: session.avatar },
      inGuild: session.inGuild,
      suspicious: session.suspicious ?? false,
      suspiciousReason: session.suspiciousReason ?? null,
      meta: {
        ip: session.ip,
        device: session.device,
        browser: session.browser,
        os: session.os,
        connectionType: session.connectionType ?? "Desconhecido",
        effectiveType: session.effectiveType ?? "Desconhecido",
        downlink: session.downlink ?? null,
        timestamp: session.timestamp,
      },
    };
  });

/** Clear verified session (works on client and server) */
export const clearVerifiedSession = createIsomorphicFn()
  .server(async () => {
    return { ok: true };
  })
  .client(async () => {
    if (typeof document !== "undefined") {
      document.cookie = "za_session=; path=/; max-age=0";
    }
    return { ok: true };
  });

/** Get user activity logs (works on client and server) */
export const getUserActivityLogs = createIsomorphicFn()
  .server(async () => {
    const session = parseSessionCookie();
    if (!session) return { logs: [] };
    return { logs: getActivityLogs(session.userId) };
  })
  .client(async () => {
    const session = parseSessionCookie();
    if (!session) return { logs: [] };
    return { logs: getActivityLogs(session.userId) };
  });
