import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { InteractiveBg } from "@/components/InteractiveBg";
import { Shield, Globe, Smartphone, Monitor, Clock, ArrowRight, Wifi, Lock, FileText, CheckCircle2, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Vision Group — Verificação" },
      { name: "description", content: "Sistema de verificação segura Vision Group." },
    ],
  }),
});

function Index() {
  const [accepted, setAccepted] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const navigate = useNavigate();

  const dataItems = [
    { icon: Globe, label: "Endereço IP", desc: "Para identificação de rede", detail: "Apenas os dois primeiros octetos são registrados" },
    { icon: Smartphone, label: "Dispositivo", desc: "Tipo e modelo do aparelho", detail: "Mobile ou Desktop" },
    { icon: Monitor, label: "Navegador & OS", desc: "Software utilizado", detail: "Chrome, Firefox, Edge, Safari, etc." },
    { icon: Wifi, label: "Conexão / Wi-Fi", desc: "Tipo de rede e velocidade", detail: "WiFi, Cellular, Ethernet" },
    { icon: Clock, label: "Timestamp", desc: "Data e hora exata", detail: "Para auditoria e logs" },
  ];

  // Check if user is already verified
  useEffect(() => {
    const checkSession = async () => {
      try {
        const response = await fetch("/api/session", { credentials: "include" });
        if (response.ok) {
          navigate({ to: "/dashboard" });
        }
      } catch {
        // Ignore - user not authenticated
      }
    };
    checkSession();
  }, [navigate]);

  return (
    <main className="relative min-h-screen overflow-hidden">
      <InteractiveBg />
      <div className="pointer-events-none absolute inset-0 -z-10 grid-bg" />

      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 py-16">
        {/* Header */}
        <div className="animate-fade-up mb-10 flex flex-col items-center text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5">
            <Shield className="h-3 w-3 text-foreground" />
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              Aviso Legal
            </span>
          </div>
          <h1 className="text-5xl font-semibold tracking-tight text-gradient sm:text-6xl">
            Vision Group
          </h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground/80">
            Antes de prosseguir, revise os dados que serão coletados
            durante o processo de verificação.
          </p>
        </div>

        {/* Card */}
        <section
          className="animate-fade-up w-full overflow-hidden rounded-xl border border-border bg-card shadow-card"
          style={{ animationDelay: "100ms" }}
        >
          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/20 to-transparent" />

          <div className="p-8">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-foreground/70">
              <Shield className="h-4 w-4" />
              <h2>Dados coletados</h2>
            </div>

            <div className="mt-5 grid gap-2">
              {dataItems.map(({ icon: Icon, label, desc, detail }) => (
                <div
                  key={label}
                  className="group relative flex items-start gap-4 rounded-lg border border-border bg-card/50 px-4 py-3.5 transition-all hover:border-foreground/30 hover:bg-foreground/[0.03]"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-foreground/[0.05] group-hover:bg-foreground/[0.08] transition-colors">
                    <Icon className="h-4 w-4 text-foreground/60 group-hover:text-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{label}</p>
                    <p className="text-[11px] text-muted-foreground/60">{desc}</p>
                    <button
                      onClick={() => setShowDetails(!showDetails)}
                      className="mt-1 text-[10px] text-muted-foreground/40 hover:text-foreground/60 transition-colors"
                    >
                      {showDetails ? "Ocultar detalhes" : "Ver detalhes"}
                    </button>
                    {showDetails && (
                      <p className="mt-1.5 text-[10px] text-muted-foreground/50 animate-fade-in-down">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-2.5 w-2.5" />
                          {detail}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Privacy notice */}
            <div className="mt-5 rounded-lg border border-border bg-foreground/[0.02] p-4">
              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-foreground/50" />
                <div>
                  <p className="text-xs font-medium text-foreground/80">Política de Privacidade</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground/70">
                    Dados coletados exclusivamente para{" "}
                    <span className="font-medium text-foreground">segurança</span> e{" "}
                    <span className="font-medium text-foreground">prevenção de abuso</span>.
                    Nunca vendidos ou compartilhados com terceiros. Todos os dados
                    são criptografados em trânsito e em repouso.
                  </p>
                </div>
              </div>
            </div>

            {/* Terms checkbox */}
            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-foreground/[0.02] px-4 py-3.5 transition-all hover:border-foreground/30 hover:bg-foreground/[0.03]">
              <div className="mt-0.5">
                <Checkbox
                  checked={accepted}
                  onCheckedChange={(v) => setAccepted(v === true)}
                />
              </div>
              <div className="text-sm leading-relaxed">
                <p className="text-foreground">
                  Li e <strong className="text-foreground/90">aceito</strong> a coleta de dados
                </p>
                <p className="text-[10px] text-muted-foreground/50 mt-0.5">
                  Ao aceitar, você concorda com nossos termos de verificação e privacidade.
                </p>
              </div>
            </label>

            <Button
              disabled={!accepted}
              onClick={() => navigate({ to: "/verify" })}
              size="lg"
              className="mt-6 h-12 w-full gap-2 text-base font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="h-4 w-4" />
              Continuar para Verificação
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="h-px w-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </section>

        {/* Footer */}
        <div className="mt-8 flex flex-col items-center gap-2 text-[10px] text-muted-foreground/40">
          <div className="flex items-center gap-3">
            <Shield className="h-3 w-3" />
            <span>HTTPS Protegido</span>
            <Lock className="h-3 w-3" />
            <span>Rate Limited</span>
          </div>
          <p>© {new Date().getFullYear()} Vision Group · Todos os direitos reservados</p>
        </div>
      </div>
    </main>
  );
}
