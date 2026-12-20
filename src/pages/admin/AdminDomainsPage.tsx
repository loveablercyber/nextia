import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Globe2, Loader2, Save } from "lucide-react";
import { requestJson } from "../../lib/appData";

// Domínios dos clientes: subdomínio Nextia nasce com a instalação; o domínio
// próprio é registrado MANUALMENTE pelo Antonio em nome do cliente (sem
// registrador automático). A Nextia só consulta a disponibilidade pública
// (WHOIS/RDAP). Pedido pago vira tarefa manual: registrar → DNS → SSL → ativo.

interface AdminDomain {
  id: string;
  subdomain: string;
  subdomainUrl: string;
  customDomain: string | null;
  domainStatus: string;
  sslStatus: string;
  registrarRef: string | null;
  priceCents: number;
  expiresAt: string | null;
  daysToExpire: number | null;
  renewalDue: boolean;
  renewalNoticeSentAt: string | null;
  whoisStatus: string | null;
  whoisCheckedAt: string | null;
  whoisSource: string | null;
  requestedAt: string | null;
  manualNotes: string | null;
  manualTask: boolean;
  userName: string | null;
  userEmail: string | null;
}

interface DomainSettings {
  pricesCents: Record<string, number>;
  etaBusinessDays: number;
}

const STATUS_OPTIONS = [
  { value: "subdominio_ativo", label: "Subdomínio ativo" },
  { value: "aguardando_registro", label: "Aguardando registro (tarefa manual)" },
  { value: "registrando", label: "Registrando" },
  { value: "dns_propagando", label: "DNS propagando" },
  { value: "ativo", label: "Ativo" },
  { value: "erro", label: "Erro / atenção" },
];

const WHOIS_LABELS: Record<string, string> = {
  disponivel: "Disponível na consulta",
  registrado: "Já registrado",
  indefinido: "Não foi possível verificar",
};

const TLD_LABELS = ["com.br", "com", "net.br", "net", "org", "loja", "site"];

function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function AdminDomainsPage() {
  const [domains, setDomains] = useState<AdminDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { status: string; registrarRef: string; sslStatus: string; expiresAt: string; manualNotes: string }>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [settings, setSettings] = useState<DomainSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, settingsData] = await Promise.all([
        requestJson<{ domains: AdminDomain[] }>("/api/admin/store/domains"),
        requestJson<{ settings: DomainSettings }>("/api/admin/store/domain-settings").catch(() => ({ settings: null })),
      ]);
      setDomains(data.domains || []);
      if (settingsData.settings) setSettings(settingsData.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os domínios.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function draftFor(domain: AdminDomain) {
    return drafts[domain.id] || {
      status: domain.domainStatus,
      registrarRef: domain.registrarRef || "",
      sslStatus: domain.sslStatus,
      expiresAt: domain.expiresAt ? domain.expiresAt.slice(0, 10) : "",
      manualNotes: domain.manualNotes || "",
    };
  }

  async function saveSettings() {
    if (!settings) return;
    setSavingSettings(true);
    setFeedback("");
    try {
      const data = await requestJson<{ settings: DomainSettings }>("/api/admin/store/domain-settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      setSettings(data.settings);
      setFeedback("Configuração de domínios salva (preços e prazo do registro manual).");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível salvar a configuração.");
    } finally {
      setSavingSettings(false);
    }
  }

  async function save(domain: AdminDomain) {
    const draft = draftFor(domain);
    setSaving(domain.id);
    setFeedback("");
    try {
      await requestJson(`/api/admin/store/domains/${domain.id}`, {
        method: "PUT",
        body: JSON.stringify({
          domainStatus: draft.status,
          registrarRef: draft.registrarRef,
          sslStatus: draft.sslStatus,
          expiresAt: draft.expiresAt || undefined,
          manualNotes: draft.manualNotes || undefined,
        }),
      });
      setFeedback(`Domínio ${domain.customDomain || domain.subdomain} atualizado.`);
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível salvar o domínio.");
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 p-6 text-lg font-semibold text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> Carregando domínios…
      </div>
    );
  }

  const expiringSoon = domains.filter((domain) => domain.renewalDue);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="flex items-center gap-2 text-3xl font-black text-slate-900">
          <Globe2 className="h-8 w-8 text-violet-700" aria-hidden="true" /> Domínios dos clientes
        </h1>
        <p className="mt-2 max-w-3xl text-lg leading-7 text-slate-600">
          Cada instalação nasce no subdomínio Nextia. O domínio próprio é registrado manualmente por você,
          em nome do cliente (sem registrador automático): registre, aponte o DNS para o site, confirme o
          SSL automático e registre o vencimento — o painel do cliente mostra o status e o aviso de renovação.
        </p>
      </header>

      {domains.some((domain) => domain.manualTask) && (
        <p className="rounded-2xl border border-violet-300 bg-violet-50 p-4 text-lg font-black text-violet-900">
          {domains.filter((domain) => domain.manualTask).length} domínio(s) aguardando registro manual — pagos e na fila: registrar em nome do cliente → apontar DNS → confirmar SSL → marcar como ativo.
        </p>
      )}

      {settings && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-black text-slate-900">Preços de referência e prazo do registro manual</h2>
          <p className="mt-1 text-base text-slate-500">Valores exibidos ao cliente na consulta de disponibilidade. O registro é feito por você após o pagamento.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TLD_LABELS.map((tld) => (
              <label key={tld} className="block"><span className="text-base font-bold text-slate-700">.{tld} (R$/ano)</span>
                <input
                  type="number" min="1" step="0.01"
                  value={((settings.pricesCents[tld] || 0) / 100).toFixed(2)}
                  onChange={(event) => setSettings((current) => current ? { ...current, pricesCents: { ...current.pricesCents, [tld]: Math.round(Number(event.target.value || 0) * 100) } } : current)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
            ))}
            <label className="block"><span className="text-base font-bold text-slate-700">Prazo estimado (dias úteis)</span>
              <input
                type="number" min="0" max="60" step="1"
                value={settings.etaBusinessDays}
                onChange={(event) => setSettings((current) => current ? { ...current, etaBusinessDays: Math.round(Number(event.target.value || 0)) } : current)}
                className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
          </div>
          <button type="button" disabled={savingSettings} onClick={() => void saveSettings()} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
            <Save className="h-5 w-5" aria-hidden="true" /> Salvar configuração
          </button>
        </section>
      )}

      {error && (
        <p className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-lg font-semibold text-red-800">
          <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
      {feedback && (
        <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-lg font-semibold text-emerald-900">
          <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" /> {feedback}
        </p>
      )}
      {expiringSoon.length > 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-lg font-semibold text-amber-900">
          {expiringSoon.length} domínio(s) vencem em até 30 dias — os clientes já veem o aviso de renovação no painel.
        </p>
      )}

      {domains.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-lg text-slate-600">Nenhum domínio ainda. Eles aparecem quando um cliente instala um site ou registra um domínio.</p>
      ) : (
        <div className="space-y-4">
          {domains.map((domain) => {
            const draft = draftFor(domain);
            return (
              <article key={domain.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">{domain.customDomain || `${domain.subdomain}.nextia.dev.br`}</h2>
                    <p className="mt-1 text-base font-semibold text-slate-500">
                      {domain.userName || "Cliente"}{domain.userEmail ? ` · ${domain.userEmail}` : ""} · subdomínio {domain.subdomain}.nextia.dev.br
                    </p>
                    <p className="mt-1 text-base text-slate-500">
                      Preço: {formatMoney(domain.priceCents)}/ano
                      {domain.expiresAt && <> · vence em {new Date(domain.expiresAt).toLocaleDateString("pt-BR")}{domain.daysToExpire !== null && ` (${domain.daysToExpire} dias)`}</>}
                    </p>
                    {domain.whoisStatus && (
                      <p className="mt-1 text-base text-slate-500">
                        Consulta WHOIS/RDAP: <strong>{WHOIS_LABELS[domain.whoisStatus] || domain.whoisStatus}</strong>
                        {domain.whoisSource && <> via {domain.whoisSource}</>}
                        {domain.whoisCheckedAt && <> em {new Date(domain.whoisCheckedAt).toLocaleString("pt-BR")}</>}
                        {domain.requestedAt && <> · solicitado em {new Date(domain.requestedAt).toLocaleString("pt-BR")}</>}
                      </p>
                    )}
                  </div>
                  <span className={`rounded-full px-4 py-2 text-base font-black ${domain.domainStatus === "ativo" ? "bg-emerald-100 text-emerald-800" : domain.domainStatus === "erro" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                    {STATUS_OPTIONS.find((option) => option.value === domain.domainStatus)?.label || domain.domainStatus}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block"><span className="text-base font-bold text-slate-700">Status</span>
                    <select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [domain.id]: { ...draft, status: event.target.value } }))} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg">
                      {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select></label>
                  <label className="block"><span className="text-base font-bold text-slate-700">Ref. no registrador</span>
                    <input value={draft.registrarRef} onChange={(event) => setDrafts((current) => ({ ...current, [domain.id]: { ...draft, registrarRef: event.target.value } }))} placeholder="Nº do pedido/registro" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
                  <label className="block"><span className="text-base font-bold text-slate-700">SSL</span>
                    <select value={draft.sslStatus} onChange={(event) => setDrafts((current) => ({ ...current, [domain.id]: { ...draft, sslStatus: event.target.value } }))} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg">
                      <option value="automatico">Automático ativo</option>
                      <option value="pendente">Pendente</option>
                      <option value="erro">Erro</option>
                    </select></label>
                  <label className="block"><span className="text-base font-bold text-slate-700">Vencimento</span>
                    <input type="date" value={draft.expiresAt} onChange={(event) => setDrafts((current) => ({ ...current, [domain.id]: { ...draft, expiresAt: event.target.value } }))} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
                </div>
                <label className="mt-3 block"><span className="text-base font-bold text-slate-700">Notas do registro manual</span>
                  <input value={draft.manualNotes} onChange={(event) => setDrafts((current) => ({ ...current, [domain.id]: { ...draft, manualNotes: event.target.value } }))} placeholder="Ex.: registrado no Registro.br em nome do cliente, DNS apontado" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
                <button type="button" disabled={saving === domain.id} onClick={() => void save(domain)} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                  <Save className="h-5 w-5" aria-hidden="true" /> Salvar status
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
