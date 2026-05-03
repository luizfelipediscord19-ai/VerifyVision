import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP, setCookie, getCookie } from "@tanstack/react-start/server";

// ── Audit Logger ──
// Logs structured events WITHOUT sensitive data (no tokens, no full IPs).

function auditLog(event: string, details: Record<string, unknown>) {
  const entry = {
    _event: event,
    _ts: new Date().toISOString(),
    ...details,
  };
  console.log(`[AUDIT] ${JSON.stringify(entry)}`);
}

function maskIp(ip: string): string {
  if (ip === "unknown") return "unknown";
  // IPv4: show first two octets
  const v4 = ip.match(/^(\d+\.\d+)\.\d+\.\d+$/);
  if (v4) return `${v4[1]}.*.*`;
  // IPv6: show first 4 groups
  const parts = ip.split(":");
  if (parts.length > 4) return parts.slice(0, 4).join(":") + "::**";
  return ip.slice(0, 8) + "***";
}

function maskToken(token: string): string {
  if (token.length <= 8) return "***";
  return token.slice(0, 4) + "…" + token.slice(-4);
}

// ── Helpers ──

function getClientIp(): string {
  const cf = getRequestHeader("cf-connecting-ip");
  if (cf) return cf;
  try {
    const ip = getRequestIP({ xForwardedFor: false });
    if (ip) return ip;
  } catch { /* fall through */ }
  return "unknown";
}

function parseUA(ua: string) {
  const isMobile = /Mobile|Android|iPhone|iPad|iPod/i.test(ua);
  let browser = "Desconhecido";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = "Safari";
  else if (/OPR\//.test(ua)) browser = "Opera";
  let os = "Desconhecido";
  if (/Windows/.test(ua)) os = "Windows";
  else if (/Mac OS/.test(ua)) os = "macOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(ua)) os = "iOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return { device: isMobile ? "Mobile" : "PC", browser, os };
}

// ── Secure Token Access ──
// Tokens are read lazily from env at call time, never stored in module scope.
// Each accessor validates presence and logs masked token fingerprint for audit.

function getBotToken(): string {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new Error("DISCORD_BOT_TOKEN not configured");
  return token;
}

function getGuildId(): string {
  const id = process.env.DISCORD_GUILD_ID;
  if (!id) throw new Error("DISCORD_GUILD_ID not configured");
  return id;
}

function getWebhookUrl(): string | null {
  return process.env.DISCORD_WEBHOOK_URL ?? null;
}

function getSessionSecret(): string {
  const secret = process.env.DISCORD_CLIENT_SECRET;
  if (!secret) {
    auditLog("session_secret_fallback", { warning: "Using fallback secret — configure DISCORD_CLIENT_SECRET" });
    return "zync-fallback-secret-change-me";
  }
  return secret;
}

// ── Rate limit ──
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW = 60_000;

function checkRateLimit(ip: string): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return { allowed: true, retryAfterMs: 0 };
  }
  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterMs: entry.resetAt - now };
  }
  return { allowed: true, retryAfterMs: 0 };
}

// ── Suspicious behavior detection ──
// Tracks verification frequency per Discord ID and per device fingerprint.
// Flags as suspicious if the same ID or device verifies too often in a short window.

interface SuspiciousEntry {
  timestamps: number[];
}

const suspiciousById = new Map<string, SuspiciousEntry>();
const suspiciousByDevice = new Map<string, SuspiciousEntry>();
const SUSPICIOUS_WINDOW = 15 * 60_000; // 15 minutes
const SUSPICIOUS_THRESHOLD = 5; // 5+ verifications in window = suspicious

function recordAndCheckSuspicious(discordId: string, deviceFingerprint: string): {
  suspicious: boolean;
  reason: string | null;
  idCount: number;
  deviceCount: number;
} {
  const now = Date.now();

  // Track by Discord ID
  let idEntry = suspiciousById.get(discordId);
  if (!idEntry) {
    idEntry = { timestamps: [] };
    suspiciousById.set(discordId, idEntry);
  }
  idEntry.timestamps = idEntry.timestamps.filter((t) => now - t < SUSPICIOUS_WINDOW);
  idEntry.timestamps.push(now);

  // Track by device fingerprint
  let devEntry = suspiciousByDevice.get(deviceFingerprint);
  if (!devEntry) {
    devEntry = { timestamps: [] };
    suspiciousByDevice.set(deviceFingerprint, devEntry);
  }
  devEntry.timestamps = devEntry.timestamps.filter((t) => now - t < SUSPICIOUS_WINDOW);
  devEntry.timestamps.push(now);

  const idCount = idEntry.timestamps.length;
  const deviceCount = devEntry.timestamps.length;

  let suspicious = false;
  let reason: string | null = null;

  if (idCount >= SUSPICIOUS_THRESHOLD && deviceCount >= SUSPICIOUS_THRESHOLD) {
    suspicious = true;
    reason = `ID verificado ${idCount}x e dispositivo usado ${deviceCount}x nos últimos 15 min`;
  } else if (idCount >= SUSPICIOUS_THRESHOLD) {
    suspicious = true;
    reason = `Mesmo ID verificado ${idCount}x nos últimos 15 min`;
  } else if (deviceCount >= SUSPICIOUS_THRESHOLD) {
    suspicious = true;
    reason = `Mesmo dispositivo verificou ${deviceCount}x nos últimos 15 min`;
  }

  return { suspicious, reason, idCount, deviceCount };
}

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

function recordActivityLog(userId: string, entry: ActivityLogEntry) {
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

function getActivityLogs(userId: string): ActivityLogEntry[] {
  return activityLogsByUser.get(userId) ?? [];
}

async function sendWebhook(webhookUrl: string, embed: Record<string, unknown>) {
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "Zync Apps Verify", embeds: [embed] }),
    });
    auditLog("webhook_sent", { status: res.status, ok: res.ok });
  } catch (err) {
    auditLog("webhook_error", { error: err instanceof Error ? err.message : "unknown" });
  }
}

// ── HMAC session ──

async function signPayload(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

async function verifyPayload(payload: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  try {
    const sigBytes = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(payload));
  } catch {
    return false;
  }
}

// ── Server Functions ──

/** Verify a user by their Discord ID using the bot token. */
export const verifyByDiscordId = createServerFn({ method: "POST" })
  .inputValidator((d: { discordId: string; network?: { connectionType?: string; effectiveType?: string; downlink?: number | null } }) => {
    if (!d?.discordId || typeof d.discordId !== "string" || !/^\d{17,20}$/.test(d.discordId)) {
      throw new Error("Discord ID inválido.");
    }
    return {
      discordId: d.discordId,
      network: {
        connectionType: typeof d.network?.connectionType === "string" ? d.network.connectionType.slice(0, 30) : "Desconhecido",
        effectiveType: typeof d.network?.effectiveType === "string" ? d.network.effectiveType.slice(0, 10) : "Desconhecido",
        downlink: typeof d.network?.downlink === "number" ? d.network.downlink : null,
      },
    };
  })
  .handler(async ({ data }) => {
    let botToken: string;
    let guildId: string;
    try {
      botToken = getBotToken();
      guildId = getGuildId();
    } catch {
      auditLog("verify_config_error", { discordId: data.discordId });
      return { ok: false as const, errorCode: "CONFIG", error: "Bot não configurado. Contate o administrador." };
    }
    const webhookUrl = getWebhookUrl();

    const ip = getClientIp();
    const maskedIp = maskIp(ip);
    const ua = getRequestHeader("user-agent") ?? "unknown";
    const { device, browser, os } = parseUA(ua);
    const now = new Date();

    auditLog("verify_attempt", {
      discordId: data.discordId,
      ip: maskedIp,
      device,
      browser,
      os,
      botTokenFingerprint: maskToken(botToken),
    });

    // Rate limit
    const rl = checkRateLimit(ip);
    if (!rl.allowed) {
      const seconds = Math.ceil(rl.retryAfterMs / 1000);
      auditLog("rate_limit_hit", { ip: maskedIp, discordId: data.discordId });
      if (webhookUrl) {
        await sendWebhook(webhookUrl, {
          title: "🚫 Bloqueio — Rate Limit",
          color: 0xff4444,
          fields: [
            { name: "IP", value: `\`${ip}\``, inline: true },
            { name: "Dispositivo", value: `${device} · ${browser}`, inline: true },
            { name: "Sistema", value: os, inline: true },
          ],
          footer: { text: "Zync Apps Security" },
          timestamp: now.toISOString(),
        });
      }
      return { ok: false as const, errorCode: "RATE_LIMIT", error: `Muitas tentativas. Aguarde ${seconds} segundos.` };
    }

    // 1. Fetch user info from Discord
    const userRes = await fetch(`https://discord.com/api/v10/users/${data.discordId}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });

    auditLog("discord_user_fetch", { discordId: data.discordId, status: userRes.status });

    if (userRes.status === 404 || !userRes.ok) {
      return { ok: false as const, errorCode: "NOT_FOUND", error: "Usuário não encontrado no Discord. Verifique o ID." };
    }
    const user = (await userRes.json()) as {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
    };

    // 2. Check guild membership
    const memberRes = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${data.discordId}`,
      { headers: { Authorization: `Bot ${botToken}` } }
    );
    const isInGuild = memberRes.ok;

    auditLog("guild_check", { discordId: data.discordId, guildId, inGuild: isInGuild, status: memberRes.status });

    const displayName = user.global_name || user.username;
    const avatarUrl = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
      : undefined;

    // 2.5 Suspicious behavior detection
    const deviceFingerprint = `${device}:${browser}:${os}:${maskedIp}`;
    const suspiciousCheck = recordAndCheckSuspicious(data.discordId, deviceFingerprint);

    if (suspiciousCheck.suspicious) {
      auditLog("suspicious_behavior", {
        discordId: data.discordId,
        reason: suspiciousCheck.reason,
        idCount: suspiciousCheck.idCount,
        deviceCount: suspiciousCheck.deviceCount,
        ip: maskedIp,
        device,
      });
    }

    // 3. Send webhook
    const webhookFields = [
      { name: "Usuário", value: `${displayName} (\`${user.id}\`)`, inline: false },
      { name: "No servidor", value: isInGuild ? "✅ Sim" : "❌ Não", inline: true },
      { name: "IP", value: `\`${ip}\``, inline: true },
      { name: "Dispositivo", value: device, inline: true },
      { name: "Navegador", value: browser, inline: true },
      { name: "Sistema", value: os, inline: true },
      { name: "Conexão", value: `${data.network.connectionType} (${data.network.effectiveType})${data.network.downlink != null ? ` · ${data.network.downlink} Mbps` : ""}`, inline: true },
    ];

    if (suspiciousCheck.suspicious) {
      webhookFields.push({ name: "⚠️ Alerta", value: suspiciousCheck.reason ?? "Comportamento suspeito detectado", inline: false });
    }

    if (webhookUrl) {
      const webhookTitle = suspiciousCheck.suspicious
        ? "🚨 Atividade suspeita detectada"
        : isInGuild ? "✅ Usuário verificado" : "⚠️ Verificado (fora do servidor)";
      const webhookColor = suspiciousCheck.suspicious ? 0xff0000 : isInGuild ? 0x22c55e : 0xf59e0b;

      await sendWebhook(webhookUrl, {
        title: webhookTitle,
        color: webhookColor,
        thumbnail: avatarUrl ? { url: avatarUrl } : undefined,
        fields: webhookFields,
        footer: { text: "Zync Apps Security" },
        timestamp: now.toISOString(),
      });
    }

    // 4. Create signed session cookie
    const sessionPayload = JSON.stringify({
      userId: user.id,
      name: displayName,
      avatar: avatarUrl ?? null,
      inGuild: isInGuild,
      ip,
      device,
      browser,
      os,
      connectionType: data.network.connectionType,
      effectiveType: data.network.effectiveType,
      downlink: data.network.downlink,
      suspicious: suspiciousCheck.suspicious,
      suspiciousReason: suspiciousCheck.reason,
      timestamp: now.toISOString(),
      exp: Date.now() + 3600_000,
    });
    const signature = await signPayload(sessionPayload, getSessionSecret());
    const cookieValue = `${btoa(sessionPayload)}.${signature}`;

    setCookie("za_session", cookieValue, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 3600,
    });

    // Record activity log
    recordActivityLog(user.id, {
      event: "verify_success",
      timestamp: now.toISOString(),
      device, browser, os,
      ip: maskedIp,
      connectionType: data.network.connectionType,
      suspicious: suspiciousCheck.suspicious,
      inGuild: isInGuild,
      success: true,
    });

    auditLog("verify_success", {
      discordId: data.discordId,
      displayName,
      inGuild: isInGuild,
      suspicious: suspiciousCheck.suspicious,
      ip: maskedIp,
    });

    return {
      ok: true as const,
      user: { id: user.id, name: displayName, avatar: avatarUrl ?? null },
      inGuild: isInGuild,
      suspicious: suspiciousCheck.suspicious,
      suspiciousReason: suspiciousCheck.reason,
      meta: {
        ip, device, browser, os, timestamp: now.toISOString(),
        connectionType: data.network.connectionType,
        effectiveType: data.network.effectiveType,
        downlink: data.network.downlink,
      },
    };
  });

/** Server-side session validation for the dashboard. */
export const getVerifiedSession = createServerFn({ method: "GET" }).handler(async () => {
  const cookie = getCookie("za_session");
  if (!cookie) {
    auditLog("session_check", { result: "no_cookie" });
    return { valid: false as const };
  }

  const dotIndex = cookie.lastIndexOf(".");
  if (dotIndex === -1) {
    auditLog("session_check", { result: "malformed_cookie" });
    return { valid: false as const };
  }

  const encodedPayload = cookie.slice(0, dotIndex);
  const signature = cookie.slice(dotIndex + 1);

  let payload: string;
  try {
    payload = atob(encodedPayload);
  } catch {
    auditLog("session_check", { result: "decode_failed" });
    return { valid: false as const };
  }

  const isValid = await verifyPayload(payload, signature, getSessionSecret());
  if (!isValid) {
    auditLog("session_check", { result: "invalid_signature" });
    return { valid: false as const };
  }

  let session: {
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
  };
  try {
    session = JSON.parse(payload);
  } catch {
    auditLog("session_check", { result: "parse_failed" });
    return { valid: false as const };
  }

  if (Date.now() > session.exp) {
    auditLog("session_check", { result: "expired", userId: session.userId });
    return { valid: false as const };
  }

  auditLog("session_check", { result: "valid", userId: session.userId });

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

/** Server-side logout. */
export const clearVerifiedSession = createServerFn({ method: "POST" }).handler(async () => {
  auditLog("logout", {});
  setCookie("za_session", "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return { ok: true };
});

/** Retrieve activity logs for the current session user. */
export const getUserActivityLogs = createServerFn({ method: "GET" }).handler(async () => {
  const cookie = getCookie("za_session");
  if (!cookie) return { logs: [] };

  const dotIndex = cookie.lastIndexOf(".");
  if (dotIndex === -1) return { logs: [] };

  const encodedPayload = cookie.slice(0, dotIndex);
  const signature = cookie.slice(dotIndex + 1);

  let payload: string;
  try {
    payload = atob(encodedPayload);
  } catch {
    return { logs: [] };
  }

  const isValid = await verifyPayload(payload, signature, getSessionSecret());
  if (!isValid) return { logs: [] };

  let session: { userId: string; exp: number };
  try {
    session = JSON.parse(payload);
  } catch {
    return { logs: [] };
  }

  if (Date.now() > session.exp) return { logs: [] };

  return { logs: getActivityLogs(session.userId) };
});
