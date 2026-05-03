import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { InteractiveBg } from "@/components/InteractiveBg";
import { Button } from "@/components/ui/button";
import {
  Check, Globe, Smartphone, Monitor, Clock, ShieldCheck, LogOut,
  CircleDot, CheckCircle2, Circle, Loader2, Wifi, AlertTriangle,
  Activity, FileText, Shield, XCircle, User, Lock,
} from "lucide-react";
import { getVerifiedSession, clearVerifiedSession, getUserActivityLogs } from "@/lib/session.functions";

interface SessionData {
  valid: true;
  user: { id: string; name: string; avatar: string | null };
  inGuild: boolean;
  suspicious: boolean;
  suspiciousReason: string | null;
  meta: {
    ip: string; device: string; browser: string; os: string; timestamp: string;
    connectionType: string; effectiveType: string; downlink: number | null;
  };
}

interface LogEntry {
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

export const Route = createFileRoute("/dashboard")({
  component: Dashboard,
  head: () => ({
    meta: [
      { title: "Vision Group — Dashboard" },
      { name: "description", content: "Painel de verificação Vision Group." },
    ],
  }),
});

function formatRelativeTime(timestamp: string): string {
  const now = Date.now();
  const then = new Date(timestamp).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Agora";
  if (mins < 60) return `${mins}min atrás`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return `${days}d atrás`;
}

function getLogIcon(entry: LogEntry) {
  if (entry.suspicious) return { Icon: AlertTriangle, color: "text-red-400", bg: "bg-red-500/15" };
  if (!entry.success) return { Icon: XCircle, color: "text-destructive", bg: "bg-destructive/15" };
  if (entry.event === "verify_success") return { Icon: ShieldCheck, color: "text-success", bg: "bg-success/15" };
  return { Icon: Activity, color: "text-foreground/60", bg: "bg-foreground/5" };
}

function getLogLabel(entry: LogEntry): string {
  if (entry.suspicious) return "Verificação suspeita";
  if (!entry.success) return "Verificação falhou";
  return "Verificação concluída";
}

function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<SessionData | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const session = await getVerifiedSession();
        if (!session.valid) {
          navigate({ to: "/" });
          return;
        }
        setData(session as SessionData);

        try {
          const logsRes = await getUserActivityLogs();
          setLogs(logsRes.logs);
        } catch {
          /* logs are optional */
        }
      } catch {
        navigate({ to: "/" });
      } finally {
        setLoading(false);
      }
    })();
  }, [navigate]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await clearVerifiedSession();
    } catch { /* ignore */ }
    navigate({ to: "/" });
  };

  if (loading) {
    return (
      <main className="relative min-h-screen overflow-hidden">
        <InteractiveBg />
        <div className="pointer-events-none absolute inset-0 -z-10 grid-bg" />
        <div className="flex min-h-screen items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-16 w-16 animate-spin text-foreground" />
            <p className="text-sm font-medium text-foreground/60 animate-pulse">Carregando sessão...</p>
          </div>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const verifiedDate = new Date(data.meta.timestamp);

  const connectionLabel = data.meta.connectionType !== "Desconhecido"
    ? `${data.meta.connectionType.toUpperCase()} (${data.meta.effectiveType})${data.meta.downlink != null ? ` · ${data.meta.downlink} Mbps` : ""}`
    : data.meta.effectiveType !== "Desconhecido" ? data.meta.effectiveType : "Indisponível";

  const fields = [
    { icon: Wifi, label: "Conexão", value: connectionLabel },
    { icon: Globe, label: "IP", value: data.meta.ip },
    { icon: Smartphone, label: "Dispositivo", value: data.meta.device },
    { icon: Monitor, label: "Navegador", value: `${data.meta.browser} · ${data.meta.os}` },
    { icon: Clock, label: "Verificado em", value: verifiedDate.toLocaleString("pt-BR") },
  ];

  const steps = [
    { label: "Aceitar termos", desc: "Política de coleta de dados", done: true, current: false },
    { label: "Verificar identidade", desc: "Autenticação via Discord OAuth", done: true, current: false },
    {
      label: "Entrar no servidor",
      desc: data.inGuild ? "Você já é membro do servidor" : "Entre no servidor Discord para acesso completo",
      done: data.inGuild === true,
      current: data.inGuild === false,
    },
    {
      label: "Acesso completo",
      desc: data.inGuild ? "Todas as permissões liberadas" : "Disponível após entrar no servidor",
      done: data.inGuild === true,
      current: false,
    },
  ];

  const visibleLogs = showAllLogs ? logs : logs.slice(0, 5);
  const suspiciousCount = logs.filter((l) => l.suspicious).length;

  return (
    <main className="relative min-h-screen overflow-hidden">
      <InteractiveBg />
      <div className="pointer-events-none absolute inset-0 -z-10 grid-bg" />

      <div className="mx-auto max-w-lg px-6 py-16">
        {/* Header */}
        <div className="animate-fade-up flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-foreground" />
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-foreground">
              Verificado
            </span>
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-gradient sm:text-5xl">
            Vision Group
          </h1>
          <p className="mt-2 text-sm text-muted-foreground/70">
            Identidade confirmada e registrada com segurança.
          </p>
        </div>

        {/* Suspicious activity alert */}
        {data.suspicious && (
          <section className="animate-fade-in-left mt-6 overflow-hidden rounded-lg border border-red-500/30 bg-red-500/[0.08]">
            <div className="flex items-start gap-4 p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/20">
                <AlertTriangle className="h-5 w-5 text-red-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-red-400">Atividade suspeita detectada</p>
                <p className="mt-1 text-xs text-red-400/70">
                  {data.suspiciousReason ?? "Múltiplas verificações em curto período foram identificadas nesta sessão."}
                </p>
                <p className="mt-2 text-[10px] text-red-400/50">
                  A equipe de segurança foi notificada automaticamente.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* User card */}
        <section className="animate-fade-up mt-8 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />
          <div className="p-7">
            <div className="flex items-center gap-4">
              {data.user.avatar ? (
                <img src={data.user.avatar} alt={data.user.name} className="h-14 w-14 rounded-full border-2 border-foreground object-cover" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-foreground bg-foreground/[0.06] text-lg font-semibold">
                  {data.user.name[0]?.toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground/50">Discord</p>
                <h2 className="truncate text-xl font-semibold text-foreground">{data.user.name}</h2>
                <p className="font-mono text-xs text-muted-foreground/50">{data.user.id}</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                <Check className="h-5 w-5" />
              </div>
            </div>
          </div>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Quick stats */}
        <div className="animate-fade-up mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-border bg-card p-4 text-center shadow-card">
            <p className="text-2xl font-bold text-foreground">{logs.length}</p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-widest text-muted-foreground/50">Verificações</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4 text-center shadow-card">
            <p className={`text-2xl font-bold ${suspiciousCount > 0 ? "text-red-400" : "text-success"}`}>{suspiciousCount}</p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-widest text-muted-foreground/50">Alertas</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4 text-center shadow-card">
            <div className={`mx-auto h-3 w-3 rounded-full ${data.inGuild ? "bg-success animate-pulse" : "bg-amber-400"}`} />
            <p className="mt-2 font-mono text-[9px] uppercase tracking-widest text-muted-foreground/50">
              {data.inGuild ? "Online" : "Fora"}
            </p>
          </div>
        </div>

        {/* Status card */}
        <section className="animate-fade-up mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />
          <div className="p-7">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/60">Status da verificação</h3>
            <div className="mt-4 flex items-center justify-between rounded-lg border border-border bg-foreground/[0.02] px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-foreground/20">
                  <ShieldCheck className="h-4 w-4 text-foreground" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Verificado</p>
                  <p className="font-mono text-[10px] text-muted-foreground/60">
                    {verifiedDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}
                    {" · "}
                    {verifiedDate.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
              <div className="h-2 w-2 rounded-full bg-foreground animate-pulse" />
            </div>

            {data.inGuild !== undefined && (
              <div className={`mt-3 flex items-center gap-2 rounded-lg border px-5 py-3 text-xs font-medium ${
                data.inGuild
                  ? "border-success/20 bg-success/[0.04] text-success/80"
                  : "border-amber-500/20 bg-amber-500/[0.04] text-amber-400/80"
              }`}>
                <div className={`h-1.5 w-1.5 rounded-full ${data.inGuild ? "bg-success" : "bg-amber-400"}`} />
                {data.inGuild ? "Membro ativo no servidor Discord" : "Ainda não entrou no servidor Discord"}
              </div>
            )}
          </div>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Activity Logs */}
        <section className="animate-fade-up mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />
          <div className="p-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-foreground/50" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/60">Logs de atividade</h3>
              </div>
              {logs.length > 0 && (
                <span className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground/60">
                  {logs.length} {logs.length === 1 ? "registro" : "registros"}
                </span>
              )}
            </div>

            {logs.length === 0 ? (
              <div className="mt-6 flex flex-col items-center gap-2 py-6 text-center">
                <Shield className="h-8 w-8 text-muted-foreground/20" />
                <p className="text-sm text-muted-foreground/50">Nenhum log disponível</p>
                <p className="text-[11px] text-muted-foreground/30">Os logs aparecerão após futuras verificações.</p>
              </div>
            ) : (
              <div className="mt-5 flex flex-col">
                {visibleLogs.map((entry, i) => {
                  const { Icon, color, bg } = getLogIcon(entry);
                  const label = getLogLabel(entry);
                  const isLast = i === visibleLogs.length - 1;
                  const entryDate = new Date(entry.timestamp);

                  return (
                    <div key={`${entry.timestamp}-${i}`} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${bg}`}>
                          <Icon className={`h-3.5 w-3.5 ${color}`} />
                        </div>
                        {!isLast && (
                          <div className="my-1 w-px flex-1 min-h-4 bg-foreground/[0.06]" />
                        )}
                      </div>

                      <div className={`flex-1 pb-4 ${isLast ? "pb-0" : ""}`}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className={`text-sm font-medium ${color}`}>{label}</p>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground/40">
                            {formatRelativeTime(entry.timestamp)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground/50">
                          <span>{entry.device} · {entry.browser}</span>
                          <span>{entry.os}</span>
                          <span>{entry.ip}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {entry.inGuild && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/[0.06] px-2 py-0.5 text-[9px] font-medium text-success/70">
                              <div className="h-1 w-1 rounded-full bg-success" />
                              Servidor
                            </span>
                          )}
                          {entry.suspicious && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/20 bg-red-500/[0.06] px-2 py-0.5 text-[9px] font-medium text-red-400/70">
                              <div className="h-1 w-1 rounded-full bg-red-400" />
                              Suspeito
                            </span>
                          )}
                          {entry.connectionType !== "Desconhecido" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-border/30 bg-foreground/[0.03] px-2 py-0.5 text-[9px] font-medium text-muted-foreground/50">
                              {entry.connectionType.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-mono text-[9px] text-muted-foreground/30">
                          {entryDate.toLocaleString("pt-BR", {
                            day: "2-digit", month: "2-digit", year: "2-digit",
                            hour: "2-digit", minute: "2-digit", second: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}

                {logs.length > 5 && (
                  <button
                    onClick={() => setShowAllLogs(!showAllLogs)}
                    className="mt-3 w-full rounded-lg border border-border bg-foreground/[0.02] py-2 text-center text-xs text-muted-foreground/60 transition-colors hover:bg-foreground/[0.05] hover:text-muted-foreground"
                  >
                    {showAllLogs ? "Mostrar menos" : `Ver todos (${logs.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Steps / Timeline */}
        <section className="animate-fade-up mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />
          <div className="p-7">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/60">Próximos passos</h3>
            <div className="mt-5 flex flex-col gap-0">
              {steps.map((s, i) => {
                const isLast = i === steps.length - 1;
                return (
                  <div key={s.label} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                        s.done ? "bg-success/20 text-success"
                          : s.current ? "bg-foreground/10 text-foreground ring-2 ring-foreground/20"
                          : "bg-foreground/5 text-muted-foreground/40"
                      }`}>
                        {s.done ? <CheckCircle2 className="h-4 w-4" /> : s.current ? <CircleDot className="h-4 w-4" /> : <Circle className="h-3.5 w-3.5" />}
                      </div>
                      {!isLast && (
                        <div className={`my-1 w-px flex-1 min-h-5 ${s.done ? "bg-success/30" : "bg-foreground/10"}`} />
                      )}
                    </div>
                    <div className={`pb-5 ${isLast ? "pb-0" : ""}`}>
                      <p className={`text-sm font-medium ${s.done ? "text-foreground/80" : s.current ? "text-foreground" : "text-muted-foreground/50"}`}>
                        {s.label}
                        {s.done && <span className="ml-2 text-[10px] text-success">✓</span>}
                      </p>
                      <p className={`mt-0.5 text-[11px] ${s.current ? "text-muted-foreground" : "text-muted-foreground/50"}`}>
                        {s.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Device info */}
        <section className="animate-fade-up mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />
          <div className="p-7">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/60">Dados da sessão</h3>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {fields.map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-center gap-3 rounded-lg border border-border bg-foreground/[0.02] px-4 py-3 transition-all hover:border-foreground/30">
                  <Icon className="h-4 w-4 shrink-0 text-foreground/40" />
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground/40">{label}</p>
                    <p className="truncate text-sm text-foreground/80">{value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Actions */}
        <div className="animate-fade-up mt-4">
          <Button
            variant="secondary"
            className="w-full gap-2"
            disabled={loggingOut}
            onClick={handleLogout}
          >
            {loggingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
            Encerrar sessão
          </Button>
        </div>

        <p className="mt-8 text-center text-[10px] text-muted-foreground/30">
          Vision Group Security · Sessão validada via HMAC · Log enviado ao canal administrativo
        </p>
      </div>
    </main>
  );
}
