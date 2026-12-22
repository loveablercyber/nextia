import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Download,
  Globe2,
  History,
  Loader2,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

// Ciclo de vida do site do cliente: subdomínio Nextia, domínio próprio
// (consulta WHOIS/RDAP + registro manual pela Nextia em nome do cliente,
// DNS, SSL, renovação), backup/restauração de versões, exportação dos dados
// e guia rápido de uso.

interface ClientDomain {
  id: string;
  subdomain: string;
  subdomainUrl: string;
  customDomain: string | null;
  domainStatus: string;
  sslStatus: string;
  priceCents: number;
  expiresAt: string | null;
  daysToExpire: number | null;
  renewalDue: boolean;
  dnsInstructions: { type: string; name: string; value: string }[];
}

interface DomainCheck {
  domain: string;
  priceCents: number;
  available: boolean;
  availability: "disponivel" | "registrado" | "indefinido";
  whoisSource?: string;
  etaBusinessDays?: number;
  note: string;
}

interface SiteVersion {
  id: string;
  sourceType: string;
  createdAt: string;
}

const DOMAIN_STATUS_LABELS: Record<string, string> = {
  subdominio_ativo: "Subdomínio Nextia ativo",
  aguardando_registro: "Na fila de registro da Nextia",
  registrando: "Registrando seu domínio",
  dns_propagando: "DNS propagando",
  ativo: "Domínio ativo",
  erro: "Precisa de atenção",
};

const DOMAIN_STEPS = ["subdominio_ativo", "aguardando_registro", "registrando", "dns_propagando", "ativo"];

function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function SiteLifecyclePanel({ onRestored }: { onRestored?: () => void }) {
  const [domain, setDomain] = useState<ClientDomain | null>(null);
  const [domainLoading, setDomainLoading] = useState(true);
  const [domainInput, setDomainInput] = useState("");
  const [check, setCheck] = useState<DomainCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [buying, setBuying] = useState(false);
  const [domainError, setDomainError] = useState("");
  const [versions, setVersions] = useState<SiteVersion[]>([]);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  const loadDomain = useCallback(async () => {
    try {
      const data = await requestJson<{ domain: ClientDomain | null }>("/api/store/my-domain");
      setDomain(data.domain);
    } catch {
      setDomain(null);
    } finally {
      setDomainLoading(false);
    }
  }, []);

  const loadVersions = useCallback(async () => {
    try {
      const data = await requestJson<{ versions: SiteVersion[] }>("/api/store/my-site/versions");
      setVersions(data.versions || []);
    } catch {
      setVersions([]);
    }
  }, []);

  useEffect(() => { void loadDomain(); void loadVersions(); }, [loadDomain, loadVersions]);

  async function checkDomain() {
    setChecking(true);
    setDomainError("");
    setCheck(null);
    try {
      const data = await requestJson<DomainCheck>("/api/store/my-domain/check", {
        method: "POST",
        body: JSON.stringify({ domain: domainInput.trim() }),
      });
      setCheck(data);
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : "Não foi possível consultar o domínio.");
    } finally {
      setChecking(false);
    }
  }

  async function buyDomain(domainName: string) {
    setBuying(true);
    setDomainError("");
    try {
      const data = await requestJson<{ checkoutUrl: string }>("/api/store/my-domain/order", {
        method: "POST",
        body: JSON.stringify({ domain: domainName }),
      });
      window.location.href = data.checkoutUrl;
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : "Não foi possível iniciar o registro do domínio.");
      setBuying(false);
    }
  }

  async function restoreVersion(versionId: string) {
    setRestoring(versionId);
    setFeedback("");
    try {
      await requestJson(`/api/store/my-site/versions/${versionId}/restore`, { method: "POST" });
      setFeedback("Versão restaurada. A versão atual também foi guardada no histórico.");
      await loadVersions();
      onRestored?.();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível restaurar esta versão.");
    } finally {
      setRestoring(null);
    }
  }

  async function createBackup() {
    try {
      const data = await requestJson<{ message?: string }>("/api/store/my-site/backup", { method: "POST" });
      setFeedback(data.message || "Backup gerado.");
      await loadVersions();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível gerar o backup agora.");
    }
  }

  async function exportData() {
    try {
      const data = await requestJson<{ export: unknown }>("/api/store/my-site/export");
      const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "meus-dados-nextia.json";
      link.click();
      URL.revokeObjectURL(url);
      setFeedback("Arquivo com seus dados gerado: site, contatos, agendamentos, add-ons, contrato, pedidos e domínio.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível exportar agora.");
    }
  }

  const stepIndex = domain ? DOMAIN_STEPS.indexOf(domain.domainStatus) : -1;

  return (
    <div className="space-y-6">
      {feedback && (
        <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-base font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /> {feedback}
        </p>
      )}

      <section className="rounded-3xl border bg-white p-5" aria-label="Domínio do site">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <Globe2 className="h-7 w-7 text-violet-700" aria-hidden="true" /> Domínio do seu site
        </h2>
        {domainLoading ? (
          <p className="mt-3 flex items-center gap-2 text-base text-slate-600"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Carregando…</p>
        ) : (
          <>
            {domain ? (
              <div className="mt-4 space-y-4">
                <p className="text-lg leading-7 text-slate-700">
                  Seu site já está no ar em{" "}
                  <a href={domain.subdomainUrl} target="_blank" rel="noopener noreferrer" className="font-black text-violet-700 hover:underline">{domain.subdomain}.nextia.dev.br</a>
                  {domain.customDomain && <> e o domínio <strong>{domain.customDomain}</strong> está em andamento.</>}
                </p>
                <ol className="flex flex-wrap gap-2" aria-label="Etapas do domínio">
                  {DOMAIN_STEPS.map((step, index) => (
                    <li key={step} className={`rounded-full px-4 py-2 text-base font-black ${index <= stepIndex ? "bg-violet-700 text-white" : "bg-slate-100 text-slate-500"}`}>
                      {DOMAIN_STATUS_LABELS[step]}
                    </li>
                  ))}
                </ol>
                <p className="flex items-center gap-2 text-base font-semibold text-slate-600">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  SSL (cadeado de segurança): {domain.sslStatus === "automatico" ? "automático, incluso" : domain.sslStatus}
                </p>
                {domain.expiresAt && (
                  <p className={`text-base font-semibold ${domain.renewalDue ? "text-amber-800" : "text-slate-600"}`}>
                    Vencimento do domínio: {new Date(domain.expiresAt).toLocaleDateString("pt-BR")}
                    {domain.daysToExpire !== null && ` (faltam ${domain.daysToExpire} dias)`}
                  </p>
                )}
                {domain.renewalDue && domain.customDomain && (
                  <button type="button" disabled={buying} onClick={() => void buyDomain(domain.customDomain as string)} className="inline-flex min-h-12 items-center rounded-full bg-amber-600 px-5 text-lg font-black text-white transition hover:bg-amber-700 disabled:opacity-60">
                    Renovar domínio por {formatMoney(domain.priceCents || 5990)}/ano
                  </button>
                )}
                {domain.dnsInstructions.length > 0 && domain.domainStatus !== "ativo" && (
                  <div className="rounded-2xl bg-slate-50 p-4">
                    <p className="text-base font-bold text-slate-800">Registros DNS (a equipe Nextia configura para você no registro):</p>
                    <ul className="mt-2 space-y-1 text-base text-slate-600">
                      {domain.dnsInstructions.map((record) => (
                        <li key={`${record.type}-${record.name}`}><strong>{record.type}</strong> {record.name} → {record.value}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-lg leading-7 text-slate-700">
                Quando seu site for instalado, ele nasce em um subdomínio Nextia
                (seunegocio.nextia.dev.br). Você pode registrar seu domínio próprio aqui.
              </p>
            )}

            <div className="mt-6 border-t pt-5">
              <h3 className="text-xl font-black text-slate-900">{domain?.customDomain ? "Trocar ou registrar outro domínio" : "Registrar meu domínio próprio"}</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  value={domainInput}
                  onChange={(event) => setDomainInput(event.target.value)}
                  placeholder="seunegocio.com.br"
                  className="min-h-12 flex-1 rounded-2xl border border-slate-300 px-4 text-lg outline-none focus:border-violet-600"
                  aria-label="Nome do domínio desejado"
                />
                <button type="button" disabled={checking || !domainInput.trim()} onClick={() => void checkDomain()} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                  <Search className="h-5 w-5" aria-hidden="true" /> Verificar
                </button>
              </div>
              {domainError && (
                <p className="mt-3 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-base font-semibold text-red-800">
                  <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> {domainError}
                </p>
              )}
              {check && (
                <div className={`mt-4 rounded-2xl border p-4 ${check.availability === "registrado" ? "border-red-200 bg-red-50" : check.availability === "indefinido" ? "border-amber-200 bg-amber-50" : "border-violet-200 bg-violet-50"}`}>
                  <p className="text-lg font-bold text-slate-900">
                    {check.domain} — {check.availability === "disponivel" ? "disponível" : check.availability === "registrado" ? "já está registrado" : "não foi possível verificar agora"}
                  </p>
                  {check.availability !== "registrado" && (
                    <p className="mt-1 text-3xl font-black text-violet-700">{formatMoney(check.priceCents)}<span className="text-base font-bold text-slate-500">/ano</span></p>
                  )}
                  <p className="mt-2 text-base leading-6 text-slate-600">{check.note}</p>
                  {check.availability !== "registrado" && (
                    <button type="button" disabled={buying} onClick={() => void buyDomain(check.domain)} className="mt-4 inline-flex min-h-12 items-center rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                      {buying ? "Abrindo pagamento…" : "Solicitar registro deste domínio"}
                    </button>
                  )}
                </div>
              )}
              <p className="mt-3 text-base text-slate-500">Quer e-mail profissional (contato@seunegocio.com.br)? Ative o add-on "E-mail profissional" em Meus Serviços.</p>
            </div>
          </>
        )}
      </section>

      <section className="rounded-3xl border bg-white p-5" aria-label="Versões e backup do site">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <History className="h-7 w-7 text-violet-700" aria-hidden="true" /> Backup e versões anteriores
        </h2>
        <p className="mt-2 text-base leading-7 text-slate-600">
          A cada salvamento, guardamos a versão anterior do conteúdo. Se algo sair errado, restaure com um toque.
        </p>
        {versions.length === 0 ? (
          <p className="mt-3 text-base text-slate-600">Nenhuma versão anterior ainda — ela aparece após o primeiro salvamento.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3">
                <span className="text-base font-semibold text-slate-700">
                  Versão de {new Date(version.createdAt).toLocaleString("pt-BR")}
                </span>
                <button type="button" disabled={restoring === version.id} onClick={() => void restoreVersion(version.id)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-violet-200 px-4 text-base font-black text-violet-700 transition hover:bg-violet-50 disabled:opacity-60">
                  <RotateCcw className="h-5 w-5" aria-hidden="true" /> Restaurar
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => void createBackup()} className="mt-5 mr-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800">
          <History className="h-5 w-5" aria-hidden="true" /> Gerar backup agora
        </button>
        <button type="button" onClick={() => void exportData()} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-slate-300 px-5 text-lg font-black text-slate-700 transition hover:bg-slate-50">
          <Download className="h-5 w-5" aria-hidden="true" /> Exportar meus dados
        </button>
        <p className="mt-2 text-base text-slate-500">Baixa um arquivo com site, contatos, agendamentos, add-ons, contrato, pedidos e domínio — sua cópia em caso de cancelamento.</p>
      </section>

      <section className="rounded-3xl border bg-white p-5" aria-label="Guia rápido do painel">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <BookOpenCheck className="h-7 w-7 text-violet-700" aria-hidden="true" /> Guia rápido: usando seu painel
        </h2>
        <ol className="mt-4 space-y-3 text-lg leading-7 text-slate-700">
          <li><strong>1. Editar o site:</strong> altere textos, serviços, fotos e horários no editor acima e toque em salvar — a prévia mostra como fica.</li>
          <li><strong>2. Trocar o modelo:</strong> escolha outro modelo do seu segmento; seus textos e fotos são mantidos.</li>
          <li><strong>3. Ver resultados:</strong> em Relatórios você acompanha visitas, agendamentos, pedidos e contatos recebidos.</li>
          <li><strong>4. Add-ons:</strong> ative, pause ou cancele recursos como bot de WhatsApp, loja virtual e e-mail profissional em Meus Serviços.</li>
          <li><strong>5. Domínio:</strong> seu site nasce no subdomínio Nextia; registre seu domínio próprio na seção acima quando quiser.</li>
          <li><strong>6. Suporte:</strong> nos primeiros 30 dias após a entrega, o suporte de instalação está incluso; depois, abra um ticket em Suporte a qualquer momento.</li>
        </ol>
      </section>
    </div>
  );
}
