import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarCheck,
  Eye,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

interface ReportTotals {
  visitas?: number;
  agendamentos?: number;
  pedidos?: number;
  contatos?: number;
  whatsappClicks?: number;
  revenueCents?: number;
  paidCents?: number;
}

interface SegmentReport {
  segmentSlug: string;
  segmentLabel?: string;
  label?: string;
  clients: number;
  visitas: number;
  agendamentos: number;
  pedidos: number;
  contatos: number;
  revenueCents: number;
}

interface ClientReport {
  userId: string;
  name: string;
  email: string;
  segmentSlug: string;
  visitas: number;
  agendamentos: number;
  pedidos: number;
  contatos: number;
  addonsActive: number;
  monthlyCents: number;
  revenueCents?: number;
}

interface StoreReport {
  orders: number;
  paidOrders: number;
  revenueCents: number;
  cancellations: number;
  refunds: number;
  refundsPendingManual: number;
  premiumOrders: number;
  premiumPaidOrders: number;
  premiumRevenueCents: number;
  avgRating: number | null;
  ratings: number;
  favorites: number;
  byStatus: Record<string, { total: number; totalCents: number }>;
  licensesByStatus: Record<string, number>;
  byCategory: Array<{ category: string; total: number; revenueCents: number }>;
}

interface AdminReportsResponse {
  totals?: ReportTotals;
  store?: StoreReport;
  bySegment?: SegmentReport[];
  byClient?: ClientReport[];
  periodDays?: number;
}

const STORE_STATUS_LABELS: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  repassado: "Repassado",
  producao: "Em produção",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const LICENSE_LABELS: Record<string, string> = {
  pendente: "Licença pendente",
  conta_criada: "Conta criada",
  comprada: "Licença comprada",
  entregue: "Licença entregue",
};

const CATEGORY_LABELS: Record<string, string> = {
  grafica: "Gráfica",
  personalizados: "Personalizados",
  modelos: "Modelos Premium",
};

const PERIOD_OPTIONS = [
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
];

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numberFormat = new Intl.NumberFormat("pt-BR");

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function formatNumber(value?: number | null) {
  return numberFormat.format(Number(value || 0));
}

export default function AdminStoreReportsPage() {
  const [days, setDays] = useState(30);
  const [segmentFilter, setSegmentFilter] = useState("");
  const [segments, setSegments] = useState<Array<{ slug: string; label: string }>>([]);
  const [data, setData] = useState<AdminReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (segmentFilter) params.set("segment", segmentFilter);
      const [reportsData, segmentsData] = await Promise.all([
        requestJson<AdminReportsResponse>(`/api/admin/store/reports?${params.toString()}`),
        requestJson<{ segments: Array<{ slug: string; label: string }> }>("/api/admin/store/segments").catch(
          () => ({ segments: [] as Array<{ slug: string; label: string }> }),
        ),
      ]);
      setData(reportsData);
      if (segmentsData.segments?.length) {
        setSegments(
          segmentsData.segments.map((segment) => ({ slug: segment.slug, label: segment.label || segment.slug })),
        );
      } else if (reportsData.bySegment?.length) {
        setSegments(
          reportsData.bySegment.map((segment) => ({
            slug: segment.segmentSlug,
            label: segment.segmentLabel || segment.label || segment.segmentSlug,
          })),
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os relatórios da loja.");
    } finally {
      setLoading(false);
    }
  }, [days, segmentFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const segmentLabel = useCallback(
    (slug: string, fallback?: string) =>
      fallback || segments.find((segment) => segment.slug === slug)?.label || slug,
    [segments],
  );

  const bySegment = useMemo(() => data?.bySegment || [], [data]);
  const byClient = useMemo(
    () =>
      [...(data?.byClient || [])].sort(
        (a, b) => Number(b.revenueCents ?? b.monthlyCents ?? 0) - Number(a.revenueCents ?? a.monthlyCents ?? 0),
      ),
    [data],
  );

  const totals = useMemo(() => {
    const fromApi = data?.totals || {};
    const sumSegments = (key: keyof SegmentReport) =>
      bySegment.reduce((sum, segment) => sum + Number(segment[key] || 0), 0);
    return {
      visitas: Number(fromApi.visitas ?? sumSegments("visitas")),
      agendamentos: Number(fromApi.agendamentos ?? sumSegments("agendamentos")),
      pedidos: Number(fromApi.pedidos ?? sumSegments("pedidos")),
      contatos: Number(fromApi.contatos ?? sumSegments("contatos")),
      whatsappClicks: Number(fromApi.whatsappClicks || 0),
      revenueCents: Number(fromApi.revenueCents ?? fromApi.paidCents ?? sumSegments("revenueCents")),
    };
  }, [data, bySegment]);

  const maxSegmentVisitas = useMemo(
    () => Math.max(1, ...bySegment.map((segment) => Number(segment.visitas || 0))),
    [bySegment],
  );
  const maxSegmentContatos = useMemo(
    () => Math.max(1, ...bySegment.map((segment) => Number(segment.contatos || 0))),
    [bySegment],
  );

  const store = data?.store;
  const hasAnyData =
    totals.visitas > 0 || totals.agendamentos > 0 || totals.pedidos > 0 || totals.contatos > 0 || byClient.length > 0 || (store?.orders || 0) > 0;

  const cards = [
    { label: "Visitas aos sites", value: formatNumber(totals.visitas), icon: Eye, className: "bg-blue-50 text-blue-700" },
    { label: "Agendamentos", value: formatNumber(totals.agendamentos), icon: CalendarCheck, className: "bg-violet-50 text-violet-700" },
    { label: "Pedidos da loja", value: formatNumber(totals.pedidos), icon: ShoppingBag, className: "bg-amber-50 text-amber-700" },
    { label: "Contatos recebidos", value: formatNumber(totals.contatos), icon: MessageCircle, className: "bg-emerald-50 text-emerald-700" },
    { label: "Receita da loja no período", value: formatMoney(totals.revenueCents), icon: Wallet, className: "bg-pink-50 text-pink-700" },
  ];

  const storeCards = store
    ? [
        { label: "Pedidos pagos", value: formatNumber(store.paidOrders) },
        { label: "Pedidos premium (pagos)", value: `${formatNumber(store.premiumOrders)} (${formatNumber(store.premiumPaidOrders)})` },
        { label: "Receita premium", value: formatMoney(store.premiumRevenueCents) },
        { label: "Cancelamentos", value: formatNumber(store.cancellations) },
        { label: "Estornos / pendente manual", value: `${formatNumber(store.refunds)} / ${formatNumber(store.refundsPendingManual)}` },
        {
          label: "Avaliação média",
          value: store.avgRating
            ? `${store.avgRating.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (${formatNumber(store.ratings)})`
            : "—",
        },
        { label: "Favoritos salvos", value: formatNumber(store.favorites) },
      ]
    : [];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Relatórios da Loja</h1>
          <p className="mt-1 text-slate-500">
            Como os sites dos clientes estão performando: visitas, agendamentos, pedidos, contatos e receita.
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border bg-white px-5 font-bold hover:bg-slate-50"
        >
          <RefreshCw className="h-5 w-5" /> Atualizar
        </button>
      </div>

      <div className="mt-6 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-[auto_280px]">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Período do relatório">
          {PERIOD_OPTIONS.map((option) => (
            <button
              key={option.value}
              onClick={() => setDays(option.value)}
              className={`min-h-12 rounded-xl px-5 font-bold ${
                days === option.value ? "bg-[#1677FF] text-white" : "border bg-white hover:bg-slate-50"
              }`}
              aria-pressed={days === option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
        <select
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value)}
          className="min-h-12 rounded-xl border bg-white px-3 font-bold"
          aria-label="Filtrar por segmento"
        >
          <option value="">Todos os segmentos</option>
          {segments.map((segment) => (
            <option key={segment.slug} value={segment.slug}>
              {segment.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {error}
        </p>
      )}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center gap-3 text-slate-500">
          <Loader2 className="animate-spin" /> Carregando relatórios…
        </div>
      ) : !hasAnyData && !bySegment.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <BarChart3 className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Ainda não há movimento neste período.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Quando os sites dos clientes receberem visitas, agendamentos e pedidos, os números aparecem aqui.
            Experimente um período maior ou outro segmento.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {cards.map((card) => (
              <div key={card.label} className="rounded-2xl border bg-white p-5">
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.className}`}>
                  <card.icon className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-bold text-slate-500">{card.label}</p>
                <p className="mt-1 text-2xl font-black">{card.value}</p>
                <p className="mt-1 text-xs text-slate-500">últimos {days} dias</p>
              </div>
            ))}
          </div>

          {store && (
            <section className="mt-6 rounded-2xl border bg-white p-5" aria-label="Pedidos da loja e premium">
              <h2 className="text-lg font-black">Loja e modelos premium no período</h2>
              <p className="mt-1 text-sm text-slate-500">
                Pedidos reais da loja (fornecedor e premium), cancelamentos, estornos e avaliações — últimos {days} dias.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {storeCards.map((card) => (
                  <div key={card.label} className="rounded-xl bg-violet-50 p-4">
                    <p className="text-sm font-bold text-slate-500">{card.label}</p>
                    <p className="mt-1 text-2xl font-black text-[#2A1454]">{card.value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div>
                  <h3 className="font-black">Pedidos por status</h3>
                  <ul className="mt-2 space-y-1 text-base">
                    {Object.entries(store.byStatus).map(([status, entry]) => (
                      <li key={status} className="flex justify-between gap-3">
                        <span>{STORE_STATUS_LABELS[status] || status}</span>
                        <strong>{formatNumber(entry.total)} · {formatMoney(entry.totalCents)}</strong>
                      </li>
                    ))}
                    {Object.keys(store.byStatus).length === 0 && <li className="text-slate-500">Sem pedidos no período.</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="font-black">Licenças premium</h3>
                  <ul className="mt-2 space-y-1 text-base">
                    {Object.entries(store.licensesByStatus).map(([status, total]) => (
                      <li key={status} className="flex justify-between gap-3">
                        <span>{LICENSE_LABELS[status] || status}</span>
                        <strong>{formatNumber(total)}</strong>
                      </li>
                    ))}
                    {Object.keys(store.licensesByStatus).length === 0 && <li className="text-slate-500">Sem licenças no período.</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="font-black">Por categoria</h3>
                  <ul className="mt-2 space-y-1 text-base">
                    {store.byCategory.map((entry) => (
                      <li key={entry.category} className="flex justify-between gap-3">
                        <span>{CATEGORY_LABELS[entry.category] || entry.category}</span>
                        <strong>{formatNumber(entry.total)} · {formatMoney(entry.revenueCents)}</strong>
                      </li>
                    ))}
                    {store.byCategory.length === 0 && <li className="text-slate-500">Sem pedidos no período.</li>}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {/* Gráfico de barras por segmento */}
          <section className="mt-6 rounded-2xl border bg-white p-5" aria-label="Visitas e contatos por segmento">
            <h2 className="text-lg font-black">Visitas × contatos por segmento</h2>
            <p className="mt-1 text-sm text-slate-500">
              Barras proporcionais ao maior valor de cada métrica no período.
            </p>
            <div className="mt-3 flex flex-wrap gap-4 text-sm font-bold">
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-[#1677FF]" /> Visitas
              </span>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-emerald-500" /> Contatos
              </span>
            </div>
            {!bySegment.length ? (
              <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-slate-600">
                Sem dados por segmento neste período.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {bySegment.map((segment) => (
                  <div key={segment.segmentSlug}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-bold">{segmentLabel(segment.segmentSlug, segment.segmentLabel || segment.label)}</p>
                      <p className="text-sm text-slate-500">
                        {formatNumber(segment.visitas)} visitas · {formatNumber(segment.contatos)} contatos
                      </p>
                    </div>
                    <div className="mt-1 space-y-1" aria-hidden="true">
                      <div className="h-3.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#1677FF]"
                          style={{ width: `${Math.max(1, (Number(segment.visitas || 0) / maxSegmentVisitas) * 100)}%` }}
                        />
                      </div>
                      <div className="h-3.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.max(1, (Number(segment.contatos || 0) / maxSegmentContatos) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tabela por segmento */}
          <section className="mt-6 overflow-hidden rounded-2xl border bg-white" aria-label="Resultados por segmento">
            <h2 className="p-5 pb-0 text-lg font-black">Por segmento</h2>
            {!bySegment.length ? (
              <p className="p-5 text-sm text-slate-600">Nenhum segmento com movimento neste período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-4">Segmento</th>
                      <th className="p-4">Clientes</th>
                      <th className="p-4">Visitas</th>
                      <th className="p-4">Agendamentos</th>
                      <th className="p-4">Pedidos</th>
                      <th className="p-4">Contatos</th>
                      <th className="p-4">Receita</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {bySegment.map((segment) => (
                      <tr key={segment.segmentSlug}>
                        <td className="p-4 font-bold text-slate-900">
                          {segmentLabel(segment.segmentSlug, segment.segmentLabel || segment.label)}
                        </td>
                        <td className="p-4">{formatNumber(segment.clients)}</td>
                        <td className="p-4">{formatNumber(segment.visitas)}</td>
                        <td className="p-4">{formatNumber(segment.agendamentos)}</td>
                        <td className="p-4">{formatNumber(segment.pedidos)}</td>
                        <td className="p-4">{formatNumber(segment.contatos)}</td>
                        <td className="p-4 font-bold">{formatMoney(segment.revenueCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Tabela por cliente */}
          <section className="mt-6 overflow-hidden rounded-2xl border bg-white" aria-label="Resultados por cliente">
            <h2 className="p-5 pb-0 text-lg font-black">Clientes em destaque</h2>
            <p className="px-5 pt-1 text-sm text-slate-500">Ordenados pela maior receita/mensalidade no período.</p>
            {!byClient.length ? (
              <p className="p-5 text-sm text-slate-600">
                Nenhum cliente com movimento neste período. Assim que os sites receberem visitas, os clientes aparecem aqui.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-4">Cliente</th>
                      <th className="p-4">Segmento</th>
                      <th className="p-4">Visitas</th>
                      <th className="p-4">Agendamentos</th>
                      <th className="p-4">Pedidos</th>
                      <th className="p-4">Contatos</th>
                      <th className="p-4">Add-ons ativos</th>
                      <th className="p-4">Mensalidade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {byClient.map((client) => (
                      <tr key={client.userId}>
                        <td className="p-4">
                          <p className="font-bold text-slate-900">{client.name}</p>
                          <p className="text-xs text-slate-500">{client.email}</p>
                        </td>
                        <td className="p-4">{segmentLabel(client.segmentSlug)}</td>
                        <td className="p-4">{formatNumber(client.visitas)}</td>
                        <td className="p-4">{formatNumber(client.agendamentos)}</td>
                        <td className="p-4">{formatNumber(client.pedidos)}</td>
                        <td className="p-4">{formatNumber(client.contatos)}</td>
                        <td className="p-4">{formatNumber(client.addonsActive)}</td>
                        <td className="p-4 font-bold">{formatMoney(client.monthlyCents)}/mês</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
