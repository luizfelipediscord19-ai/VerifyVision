import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { InteractiveBg } from "@/components/InteractiveBg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Check, Loader2, AlertTriangle, Clock, ShieldAlert, ShieldCheck, User, Server, ArrowRight, Shield, Lock, Globe, Activity, FileText, XCircle } from "lucide-react";
import { verifyByDiscordId } from "@/lib/discord.functions";
import { recordActivityLog, getActivityLogs } from "@/lib/session.functions";

export const Route = createFileRoute("/verify")({
  component: Verify,
  head: () => ({
    meta: [
      { title: "Vision Group — Verificação" },
      { name: "description", content: "Verificação via Discord ID." },
    ],
  }),
});

const STEPS = [
  { label: "Coletando dados", desc: "Capturando informações do dispositivo", icon: Activity },
  { label: "Buscando usuário", desc: "Consultando Discord API", icon: Globe },
  { label: "Validando membro", desc: "Verificando presença no servidor", icon: Shield },
  { label: "Finalizando", desc: "Registrando verificação", icon: Lock },
] as const;

type ErrorCode = "RATE_LIMIT" | "NOT_FOUND" | "DISCORD_API" | "CONFIG" | "INVALID_ID" | "UNKNOWN";

interface VerifyResult {
  user: { id: string; name: string; avatar: string | null };
  inGuild: boolean;
  suspicious: boolean;
  suspiciousReason: string | null;
  meta: {
    ip: string; device: string; browser: string; os: string; timestamp: string;
    connectionType: string; effectiveType: string; downlink: number | null;
  };
}

function Verify() {
  const navigate = useNavigate();
  const [discordId, setDiscordId] = useState("");
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [errCode, setErrCode] = useState<ErrorCode>("UNKNOWN");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const runningRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset form on mount
  useEffect(() => {
    setStatus("idle");
    setErrMsg(null);
    setDiscordId("");
  }, []);

  const getNetworkInfo = () => {
    try {
      const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      if (!conn) return { connectionType: "Desconhecido", effectiveType: "Desconhecido", downlink: null };
      return {
        connectionType: conn.type ?? "Desconhecido",
        effectiveType: conn.effectiveType ?? "Desconhecido",
        downlink: conn.downlink ?? null,
      };
    } catch {
      return { connectionType: "Desconhecido", effectiveType: "Desconhecido", downlink: null };
    }
  };

  const handleVerify = async () => {
    const id = discordId.trim();
    if (!id || !/^\d{17,20}$/.test(id)) {
      setErrMsg("Insira um Discord ID válido (17-20 dígitos).");
      setErrCode("INVALID_ID");
      setStatus("error");
      inputRef.current?.focus();
      return;
    }
    if (runningRef.current) return;
    runningRef.current = true;
    setStatus("running");
    setErrMsg(null);

    const networkInfo = getNetworkInfo();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      setStep(0);
      await wait(700);
      setStep(1);
      await wait(600);
      setStep(2);
      const res = await verifyByDiscordId({ data: { discordId: id, network: networkInfo } });
      if (!res.ok) {
        setErrMsg(res.error);
        setErrCode((res.errorCode as ErrorCode) ?? "UNKNOWN");
        setStatus("error");
        runningRef.current = false;
        return;
      }
      setStep(3);
      await wait(700);
      setResult({ user: res.user, inGuild: res.inGuild, suspicious: res.suspicious ?? false, suspiciousReason: res.suspiciousReason ?? null, meta: res.meta });
      setStatus("success");
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Falha inesperada.");
      setErrCode("UNKNOWN");
      setStatus("error");
      runningRef.current = false;
    }
  };

  const progress = status === "running" ? ((step + 1) / STEPS.length) * 100 : status === "success" ? 100 : 0;

  const errorConfig: Record<ErrorCode, { icon: typeof AlertTriangle; title: string; color: string }> = {
    RATE_LIMIT: { icon: Clock, title: "Limite de tentativas", color: "text-amber-400" },
    NOT_FOUND: { icon: AlertTriangle, title: "Usuário não encontrado", color: "text-destructive" },
    DISCORD_API: { icon: AlertTriangle, title: "Erro do Discord", color: "text-destructive" },
    CONFIG: { icon: ShieldAlert, title: "Erro de configuração", color: "text-destructive" },
    INVALID_ID: { icon: AlertTriangle, title: "ID inválido", color: "text-destructive" },
    UNKNOWN: { icon: AlertTriangle, title: "Erro inesperado", color: "text-destructive" },
  };

  const ec = errorConfig[errCode] ?? errorConfig.UNKNOWN;
  const ErrIcon = ec.icon;

  return (
    <main className="relative min-h-screen overflow-hidden">
      <InteractiveBg />
      <div className="pointer-events-none absolute inset-0 -z-10 grid-bg" />

      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 py-16">
        {/* Header */}
        <div className="mb-10 flex flex-col items-center text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5">
            <div className="h-1.5 w-1.5 rounded-full bg-foreground animate-pulse" />
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              Verificação Segura
            </span>
          </div>
          <h1 className="text-4xl font-semibold tracking-tight text-gradient sm:text-5xl">
            Vision Group
          </h1>
          <p className="mt-3 max-w-sm text-sm text-muted-foreground/80">
            {status === "idle" && "Insira seu Discord ID para verificar sua identidade."}
            {status === "running" && "Verificando sua identidade..."}
            {status === "success" && "Tudo certo! Você foi verificado."}
            {status === "error" && "Houve um problema na verificação."}
          </p>
        </div>

        {/* Card */}
        <section className={`w-full overflow-hidden rounded-xl border border-border bg-card shadow-card transition-all duration-500 ${status === "success" ? "border-success/50" : ""}`}>
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />

          <div className="p-8">
            {/* IDLE — input Discord ID */}
            {status === "idle" && (
              <div className="flex flex-col gap-6 animate-fade-up">
                <div className="flex flex-col gap-3">
                  <label htmlFor="discord-id" className="text-sm font-medium text-foreground/80">
                    Discord ID
                  </label>
                  <div className="relative">
                    <Input
                      ref={inputRef}
                      id="discord-id"
                      type="text"
                      inputMode="numeric"
                      placeholder="Ex: 123456789012345678"
                      value={discordId}
                      onChange={(e) => setDiscordId(e.target.value.replace(/\D/g, ""))}
                      onKeyDown={(e) => e.key === "Enter" && handleVerify()}
                      className="h-12 bg-foreground/[0.04] border-border text-center font-mono text-lg tracking-wider placeholder:text-muted-foreground/40 transition-all focus-visible:ring-2 focus-visible:ring-foreground/50"
                      maxLength={20}
                    />
                    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                      <Shield className="h-5 w-5 text-muted-foreground/40" />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground/60">
                    Ative o Modo Desenvolvedor no Discord → clique direito no seu perfil → Copiar ID
                  </p>
                </div>
                <Button
                  onClick={handleVerify}
                  disabled={!discordId}
                  className="h-12 w-full text-sm font-semibold transition-all hover:bg-foreground hover:text-background disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ShieldCheck className="mr-2 h-5 w-5" />
                  Verificar Identidade
                </Button>
              </div>
            )}

            {/* RUNNING */}
            {status === "running" && (
              <div className="flex flex-col gap-6 animate-fade-up">
                <div>
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className="absolute left-0 top-0 h-full rounded-full bg-foreground transition-all duration-500 ease-out"
                      style={{ width: `${progress}%` }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer" />
                  </div>
                  <div className="mt-3 flex justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground/60">
                    <span>{Math.round(progress)}%</span>
                    <span>{step + 1}/{STEPS.length}</span>
                  </div>
                </div>
                <ul className="flex flex-col gap-3">
                  {STEPS.map(({ label, desc, icon: Icon }, i) => {
                    const done = i < step;
                    const active = i === step;
                    return (
                      <li
                        key={label}
                        className={`flex items-center gap-4 rounded-lg border px-4 py-3.5 transition-all duration-300 ${
                          active
                            ? "border-foreground/30 bg-foreground/[0.06] shadow-sm"
                            : done
                              ? "border-success/20 bg-success/[0.04]"
                              : "border-border bg-foreground/[0.02] opacity-50"
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-all ${
                            done ? "bg-success text-success-foreground" : active ? "bg-foreground/10" : "bg-foreground/5"
                          }`}
                        >
                          {done ? (
                            <Check className="h-4 w-4" />
                          ) : active ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Icon className="h-4 w-4 text-muted-foreground" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`text-sm font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}>{label}</p>
                          {active && (
                            <p className="mt-0.5 text-[11px] text-muted-foreground/70">{desc}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* SUCCESS — result summary */}
            {status === "success" && result && (
              <div className="flex flex-col gap-6 py-2 animate-fade-up">
                {/* Success Header */}
                <div className="flex flex-col items-center gap-3">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-foreground text-background shadow-lg">
                    <Check className="h-10 w-10" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-xl font-semibold text-foreground">Verificação Concluída</h3>
                    <p className="text-sm text-muted-foreground/70">Identidade confirmada com sucesso</p>
                  </div>
                </div>

                {/* User card */}
                <div className="flex items-center gap-4 rounded-lg border border-border bg-foreground/[0.02] p-4">
                  {result.user.avatar ? (
                    <img
                      src={result.user.avatar}
                      alt={result.user.name}
                      className="h-14 w-14 rounded-full border-2 border-foreground object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-foreground bg-foreground/[0.06]">
                      <User className="h-6 w-6 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold text-foreground">{result.user.name}</p>
                    <p className="font-mono text-xs text-muted-foreground/60">{result.user.id}</p>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                </div>

                {/* Status badges */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-border bg-foreground/[0.02] px-4 py-4 transition-all hover:bg-foreground/[0.04]">
                    <ShieldCheck className="h-5 w-5 text-foreground" />
                    <div className="text-center">
                      <p className="text-xs font-semibold text-foreground">Verificado</p>
                      <p className="text-[10px] text-muted-foreground/60">Identidade confirmada</p>
                    </div>
                  </div>
                  <div className={`flex flex-col items-center justify-center gap-2 rounded-lg border px-4 py-4 transition-all hover:bg-foreground/[0.03] ${
                    result.inGuild
                      ? "border-success/30 bg-success/[0.06]"
                      : "border-amber-500/30 bg-amber-500/[0.06]"
                  }`}>
                    <Server className={`h-5 w-5 ${result.inGuild ? "text-success" : "text-amber-400"}`} />
                    <div className="text-center">
                      <p className={`text-xs font-semibold ${result.inGuild ? "text-success" : "text-amber-400"}`}>
                        {result.inGuild ? "No servidor" : "Fora do servidor"}
                      </p>
                      <p className="text-[10px] text-muted-foreground/60">
                        {result.inGuild ? "Membro ativo" : "Não encontrado"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Suspicious warning */}
                {result.suspicious && (
                  <div className="animate-fade-in-left rounded-lg border border-red-500/30 bg-red-500/[0.08] px-5 py-4">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                      <div>
                        <p className="text-sm font-semibold text-red-400">Atividade suspeita detectada</p>
                        <p className="mt-1 text-xs text-red-400/70">
                          {result.suspiciousReason ?? "Múltiplas verificações em curto período foram identificadas."}
                        </p>
                        <p className="mt-2 text-[11px] text-red-400/60">
                          Aguarde pelo menos 15 minutos antes de tentar novamente. A equipe de segurança foi notificada.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Meta info toggle */}
                <div className="rounded-lg border border-border bg-foreground/[0.02]">
                  <button
                    onClick={() => setShowDetails(!showDetails)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-muted-foreground/50" />
                      <span className="text-sm font-medium text-foreground/80">Detalhes da sessão</span>
                    </div>
                    <div className={`transition-transform duration-300 ${showDetails ? "rotate-180" : ""}`}>
                      <ArrowRight className="h-4 w-4 text-muted-foreground/50" />
                    </div>
                  </button>
                  {showDetails && (
                    <div className="border-t border-border px-4 py-3 animate-fade-in-down">
                      <div className="grid grid-cols-2 gap-y-3 text-[11px]">
                        <div>
                          <span className="text-muted-foreground/50">Dispositivo</span>
                          <p className="font-medium text-foreground/70">{result.meta.device}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground/50">Navegador</span>
                          <p className="font-medium text-foreground/70">{result.meta.browser}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground/50">Sistema</span>
                          <p className="font-medium text-foreground/70">{result.meta.os}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground/50">Conexão</span>
                          <p className="font-medium text-foreground/70">
                            {result.meta.connectionType !== "Desconhecido"
                              ? `${result.meta.connectionType.toUpperCase()}${result.meta.downlink != null ? ` · ${result.meta.downlink} Mbps` : ""}`
                              : result.meta.effectiveType !== "Desconhecido" ? result.meta.effectiveType : "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground/50">Hora</span>
                          <p className="font-medium text-foreground/70">
                            {new Date(result.meta.timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* CTA */}
                <Button
                  onClick={() => navigate({ to: "/dashboard" })}
                  className="h-12 w-full text-sm font-semibold transition-all hover:bg-foreground hover:text-background"
                >
                  Ir para o Painel
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            )}

            {/* ERROR */}
            {status === "error" && (
              <div className="flex flex-col items-center gap-5 py-4 animate-fade-up">
                <div className={`flex h-16 w-16 items-center justify-center rounded-xl border border-border ${
                  errCode === "RATE_LIMIT" ? "bg-amber-500/10" : "bg-destructive/10"
                }`}>
                  <ErrIcon className={`h-8 w-8 ${ec.color}`} />
                </div>
                <div className="text-center">
                  <h3 className="text-base font-semibold">{ec.title}</h3>
                  <p className="mt-2 max-w-xs text-sm text-muted-foreground">{errMsg}</p>
                </div>
                <div className="flex w-full gap-3">
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      setErrMsg(null);
                      runningRef.current = false;
                      setStatus("idle");
                      inputRef.current?.focus();
                    }}
                  >
                    Tentar novamente
                  </Button>
                  <Button variant="ghost" className="flex-1" onClick={() => navigate({ to: "/" })}>
                    Voltar
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Security badges */}
        <div className="mt-6 flex items-center gap-4 text-[10px] text-muted-foreground/40">
          <div className="flex items-center gap-1.5">
            <Lock className="h-3 w-3" />
            <span>Protegido por HTTPS</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Shield className="h-3 w-3" />
            <span>Rate Limited</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3" />
            <span>Vision Group Security</span>
          </div>
        </div>
      </div>
    </main>
  );
}
