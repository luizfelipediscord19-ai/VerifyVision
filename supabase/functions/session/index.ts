// Supabase Edge Function - Session Validation
// Deploy: supabase functions deploy session
// Deno runtime - no external imports

Deno.serve(async (req) => {
  try {
    if (req.method !== "GET") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const cookieHeader = req.headers.get("cookie") || "";
    const cookies = cookieHeader.split(";").reduce((acc, cookie) => {
      const [key, value] = cookie.trim().split("=");
      acc[key] = value;
      return acc;
    }, {} as Record<string, string>);

    const cookie = cookies["za_session"];
    if (!cookie) {
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const dotIndex = cookie.lastIndexOf(".");
    if (dotIndex === -1) {
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const encodedPayload = cookie.slice(0, dotIndex);
    const signature = cookie.slice(dotIndex + 1);

    let payload: string;
    try {
      payload = atob(encodedPayload);
    } catch {
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const secret = Deno.env.get("DISCORD_CLIENT_SECRET") || "zync-fallback-secret-change-me";
    const isValid = await verifyPayload(payload, signature, secret);
    if (!isValid) {
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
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
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (Date.now() > session.exp) {
      return new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        valid: true,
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
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[SESSION_ERROR]", err);
    return new Response(JSON.stringify({ valid: false, error: "Internal error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});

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
