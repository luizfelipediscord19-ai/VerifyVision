// Supabase Edge Function - Verify User
// Deploy: supabase functions deploy verify
// Deno runtime - no external imports

// ── Audit Logger ──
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
  const v4 = ip.match(/^(\d+\.\d+)\.\d+\.\d+$/);
  if (v4) return `${v4[1]}.*.*`;
  const parts = ip.split(":");
  if (parts.length > 4) return parts.slice(0, 4).join(":") + "::**";
  return ip.slice(0, 8) + "***";
}

function maskToken(token: string): string {
  if (token.length <= 8) return "***";
  return token.slice(0, 4) + "…" + token.slice(-4);
}

// ── Helpers ──
function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const ips = xff.split(",");
    return ips[0].trim();
  }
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
function getBotToken(): string {
  const token = Deno.env.get("DISCORD_BOT_TOKEN");
  if (!token) throw new Error("DISCORD_BOT_TOKEN not configured");
  return token;
}

function getGuildId(): string {
  const id = Deno.env.get("DISCORD_GUILD_ID");
  if (!id) throw new Error("DISCORD_GUILD_ID not configured");
  return id;
}

function getWebhookUrl(): string | null {
  return Deno.env.get("DISCORD_WEBHOOK_URL") ?? null;
}

function getSessionSecret(): string {
  const secret = Deno.env.get("DISCORD_CLIENT_SECRET");
  if (!secret) {
    auditLog("session_secret_fallback", { warning: "Using fallback secret" });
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
interface SuspiciousEntry {
  timestamps: number[];
}

const suspiciousById = new Map<string, SuspiciousEntry>();
const suspiciousByDevice = new Map<string, SuspiciousEntry>();
const SUSPICIOUS_WINDOW = 15 * 60_000;
const SUSPICIOUS_THRESHOLD = 5;

function recordAndCheckSuspicious(discordId: string, deviceFingerprint: string): {
  suspicious: boolean;
  reason: string | null;
  idCount: number;
  deviceCount: number;
} {
  const now = Date.now();

  let idEntry = suspiciousById.get(discordId);
  if (!idEntry) {
    idEntry = { timestamps: [] };
    suspiciousById.set(discordId, idEntry);
  }
  idEntry.timestamps = idEntry.timestamps.filter((t) => now - t < SUSPICIOUS_WINDOW);
  idEntry.timestamps.push(now);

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

// ── Activity Log ──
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
  logs.unshift(entry);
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
      body: JSON.stringify({ username: "Vision Group Verify", embeds: [embed] }),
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

// ── Main Handler ──
Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { discordId, network } = body;

    if (!discordId || typeof discordId !== "string" || !/^\d{17,20}$/.test(discordId)) {
      return new Response(JSON.stringify({ error: "Discord ID inválido." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    let botToken: string;
    let guildId: string;
    try {
      botToken = getBotToken();
      guildId = getGuildId();
    } catch {
      auditLog("verify_config_error", { discordId });
      return new Response(JSON.stringify({ error: "Bot não configurado." }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const webhookUrl = getWebhookUrl();
    const ip = getClientIp(req);
    const maskedIp = maskIp(ip);
    const ua = req.headers.get("user-agent") ?? "unknown";
    const { device, browser, os } = parseUA(ua);
    const now = new Date();

    auditLog("verify_attempt", {
      discordId,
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
      auditLog("rate_limit_hit", { ip: maskedIp, discordId });
      if (webhookUrl) {
        await sendWebhook(webhookUrl, {
          title: "🚫 Bloqueio — Rate Limit",
          color: 0xff4444,
          fields: [
            { name: "IP", value: `\`${ip}\``, inline: true },
            { name: "Dispositivo", value: `${device} · ${browser}`, inline: true },
            { name: "Sistema", value: os, inline: true },
          ],
          footer: { text: "Vision Group Security" },
          timestamp: now.toISOString(),
        });
      }
      return new Response(JSON.stringify({ error: `Muitas tentativas. Aguarde ${seconds} segundos.` }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 1. Fetch user info from Discord
    const userRes = await fetch(`https://discord.com/api/v10/users/${discordId}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });

    auditLog("discord_user_fetch", { discordId, status: userRes.status });

    if (userRes.status === 404 || !userRes.ok) {
      return new Response(JSON.stringify({ error: "Usuário não encontrado no Discord." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    const user = await userRes.json();

    // 2. Check guild membership
    const memberRes = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`,
      { headers: { Authorization: `Bot ${botToken}` } }
    );
    const isInGuild = memberRes.ok;

    auditLog("guild_check", { discordId, guildId, inGuild: isInGuild, status: memberRes.status });

    const displayName = user.global_name || user.username;
    const avatarUrl = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
      : undefined;

    // 2.5 Suspicious behavior detection
    const deviceFingerprint = `${device}:${browser}:${os}:${maskedIp}`;
    const suspiciousCheck = recordAndCheckSuspicious(discordId, deviceFingerprint);

    if (suspiciousCheck.suspicious) {
      auditLog("suspicious_behavior", {
        discordId,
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
      { name: "Conexão", value: `${network?.connectionType || "Desconhecido"} (${network?.effectiveType || "Desconhecido"})`, inline: true },
    ];

    if (suspiciousCheck.suspicious) {
      webhookFields.push({ name: "⚠️ Alerta", value: suspiciousCheck.reason ?? "Comportamento suspeito", inline: false });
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
        footer: { text: "Vision Group Security" },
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
      connectionType: network?.connectionType || "Desconhecido",
      effectiveType: network?.effectiveType || "Desconhecido",
      downlink: network?.downlink ?? null,
      suspicious: suspiciousCheck.suspicious,
      suspiciousReason: suspiciousCheck.reason,
      timestamp: now.toISOString(),
      exp: Date.now() + 3600_000,
    });
    const signature = await signPayload(sessionPayload, getSessionSecret());
    const cookieValue = `${btoa(sessionPayload)}.${signature}`;

    const headers = new Headers();
    headers.set("Content-Type", "application/json");
    headers.set(
      "Set-Cookie",
      `za_session=${cookieValue}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600`
    );

    // Record activity log
    recordActivityLog(user.id, {
      event: "verify_success",
      timestamp: now.toISOString(),
      device, browser, os,
      ip: maskedIp,
      connectionType: network?.connectionType || "Desconhecido",
      suspicious: suspiciousCheck.suspicious,
      inGuild: isInGuild,
      success: true,
    });

    auditLog("verify_success", {
      discordId,
      displayName,
      inGuild: isInGuild,
      suspicious: suspiciousCheck.suspicious,
      ip: maskedIp,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        user: { id: user.id, name: displayName, avatar: avatarUrl ?? null },
        inGuild: isInGuild,
        suspicious: suspiciousCheck.suspicious,
        suspiciousReason: suspiciousCheck.reason,
        meta: {
          ip, device, browser, os, timestamp: now.toISOString(),
          connectionType: network?.connectionType || "Desconhecido",
          effectiveType: network?.effectiveType || "Desconhecido",
          downlink: network?.downlink ?? null,
        },
      }),
      { status: 200, headers }
    );
  } catch (err) {
    auditLog("verify_error", { error: err instanceof Error ? err.message : "unknown" });
    return new Response(JSON.stringify({ error: "Erro interno." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
