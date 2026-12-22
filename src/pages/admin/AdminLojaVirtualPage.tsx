import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  LayoutTemplate,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Store,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import StoreTemplatePreview from '../../components/loja-virtual/StoreTemplatePreview';
import {
  ConfirmInline,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  SuccessBanner,
  Tabs,
  Toggle,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../../components/loja-virtual/ui';
import {
  FALLBACK_TEMPLATES,
  FALLBACK_TYPES,
  adminReconcile,
  adminRefundOrder,
  adminWithdrawalAction,
  fetchAdminOrders,
  fetchAdminStores,
  orderStatusLabel,
  paymentStatusLabel,
  updateAdminStore,
  centsToInput,
  deleteAdminTemplate,
  deleteAdminType,
  deleteFeeRule,
  fetchAdminReport,
  fetchAdminSettings,
  fetchAdminTemplates,
  fetchAdminTypes,
  fetchAdminWithdrawals,
  fetchFeeRules,
  formatDateTime,
  formatMoney,
  lvErrorMessage,
  parseBRLToCents,
  saveAdminTemplate,
  saveAdminType,
  saveFeeRule,
  slugify,
  updateAdminSettings,
  withdrawalStatusLabel,
  type LvAdminReport,
  type LvAdminStore,
  type LvOrder,
  type LvBusinessType,
  type LvFeeRule,
  type LvPalette,
  type LvTemplate,
  type LvWithdrawal,
} from '../../hooks/useVirtualStore';

// /admin/loja-virtual — administração da Loja Virtual: taxa/piso/prazo,
// regras de taxa, fila de saques Pix, relatórios GMV e tipos/modelos.

const PLAN_OPTIONS = [
  { value: '', label: 'Todos os planos' },
  { value: 'start', label: 'Start' },
  { value: 'pro', label: 'Pro' },
  { value: 'business', label: 'Business' },
  { value: 'salao', label: 'Salão (oferta R$ 49)' },
];

function parsePercent(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : null;
}

// ---------------------------------------------------------------------------
// Configurações de taxa + regras
// ---------------------------------------------------------------------------

function SettingsTab() {
  const [feePercent, setFeePercent] = useState('');
  const [minFee, setMinFee] = useState('');
  const [releaseDays, setReleaseDays] = useState('');
  const [mpFeePercent, setMpFeePercent] = useState('');
  const [minMargin, setMinMargin] = useState('');
  const [withdrawalFee, setWithdrawalFee] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const [rules, setRules] = useState<LvFeeRule[]>([]);
  const [types, setTypes] = useState<LvBusinessType[]>(FALLBACK_TYPES);
  const [ruleForm, setRuleForm] = useState<{ id?: string; plan: string; businessType: string; feePercent: string; minFee: string; releaseDays: string; active: boolean; priority: string } | null>(null);
  const [ruleErrors, setRuleErrors] = useState<string[]>([]);
  const [savingRule, setSavingRule] = useState(false);
  const [deleteRuleId, setDeleteRuleId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settings, ruleList, typeList] = await Promise.all([
        fetchAdminSettings(),
        fetchFeeRules(),
        fetchAdminTypes().catch(() => FALLBACK_TYPES),
      ]);
      setFeePercent(String(settings.defaultFeePercent).replace('.', ','));
      setMinFee(centsToInput(settings.minFeeCents));
      setReleaseDays(String(settings.releaseDays));
      setMpFeePercent(String(settings.mpFeePercent).replace('.', ','));
      setMinMargin(centsToInput(settings.minMarginCents));
      setWithdrawalFee(centsToInput(settings.withdrawalFeeCents));
      setRules(ruleList);
      setTypes(typeList.length > 0 ? typeList : FALLBACK_TYPES);
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar as configurações da loja virtual.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    const percent = parsePercent(feePercent);
    const minFeeCents = parseBRLToCents(minFee);
    const days = Number(releaseDays);
    if (percent === null) {
      setError('A taxa padrão deve ser um percentual de 0 a 100 (ex.: 10 ou 7,5).');
      return;
    }
    if (minFeeCents === null) {
      setError('Informe a taxa mínima (piso) em reais (ex.: 1,99).');
      return;
    }
    if (!Number.isInteger(days) || days < 0 || days > 180) {
      setError('O prazo de liberação deve ser de 0 a 180 dias.');
      return;
    }
    const mpPercent = parsePercent(mpFeePercent);
    const minMarginCents = parseBRLToCents(minMargin);
    const withdrawalFeeCents = parseBRLToCents(withdrawalFee);
    if (mpPercent === null || mpPercent > 30) {
      setError('A taxa estimada do Mercado Pago deve ser de 0 a 30% (ex.: 4,99).');
      return;
    }
    if (minMarginCents === null) {
      setError('Informe a margem mínima da Nextia em reais (ex.: 0,50).');
      return;
    }
    if (withdrawalFeeCents === null) {
      setError('Informe a taxa de saque em reais (0,00 para não cobrar).');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateAdminSettings({
        defaultFeePercent: percent,
        minFeeCents,
        releaseDays: days,
        mpFeePercent: mpPercent,
        minMarginCents,
        withdrawalFeeCents,
      });
      setSuccess('Configurações salvas. Valem para as próximas vendas das lojas.');
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível salvar as configurações.'));
    } finally {
      setSaving(false);
    }
  };

  const saveRule = async () => {
    if (!ruleForm) return;
    const errors: string[] = [];
    const percent = parsePercent(ruleForm.feePercent);
    if (percent === null) errors.push('A taxa da regra deve ser um percentual de 0 a 100.');
    const minFeeCents = ruleForm.minFee.trim() ? parseBRLToCents(ruleForm.minFee) : null;
    if (ruleForm.minFee.trim() && minFeeCents === null) errors.push('A taxa mínima da regra deve ser em reais.');
    const days = ruleForm.releaseDays.trim() ? Number(ruleForm.releaseDays) : null;
    if (days !== null && (!Number.isInteger(days) || days < 0 || days > 180)) errors.push('O prazo da regra deve ser de 0 a 180 dias.');
    setRuleErrors(errors);
    if (errors.length > 0) return;
    setSavingRule(true);
    try {
      await saveFeeRule({
        id: ruleForm.id,
        planId: ruleForm.plan || undefined,
        plan: ruleForm.plan || undefined,
        businessType: ruleForm.businessType || undefined,
        feePercent: percent || 0,
        minFeeCents: minFeeCents ?? undefined,
        releaseDays: days,
        active: ruleForm.active,
      });
      setRuleForm(null);
      setSuccess('Regra de taxa salva.');
      await load();
    } catch (err) {
      setRuleErrors([lvErrorMessage(err, 'Não foi possível salvar a regra.')]);
    } finally {
      setSavingRule(false);
    }
  };

  const typeLabel = (slug?: string) => types.find((type) => type.slug === slug)?.label || slug || 'Todos os tipos';
  const planLabel = (plan?: string) => PLAN_OPTIONS.find((option) => option.value === (plan || ''))?.label || plan || 'Todos os planos';

  if (loading) return <LoadingBlock label="Carregando configurações…" />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="Taxa padrão">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <Percent className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Taxa padrão da plataforma
        </h3>
        <p className="mt-1 text-base font-semibold text-slate-600">
          A Nextia fica com este percentual de cada venda, respeitando o piso mínimo. O saldo do lojista é liberado após o prazo — é o que alimenta a carteira e os saques.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Taxa padrão (%)">
            <input value={feePercent} onChange={(event) => setFeePercent(event.target.value)} inputMode="decimal" placeholder="Ex.: 10" className={inputCls} />
          </Field>
          <Field label="Taxa mínima / piso (R$)">
            <input value={minFee} onChange={(event) => setMinFee(event.target.value)} inputMode="decimal" placeholder="Ex.: 1,99" className={inputCls} />
          </Field>
          <Field label="Prazo de liberação (dias)">
            <input value={releaseDays} onChange={(event) => setReleaseDays(event.target.value)} inputMode="numeric" placeholder="Ex.: 7" className={inputCls} />
          </Field>
          <Field label="Taxa estimada do Mercado Pago (%)" hint="Usada na prévia; o extrato usa a taxa real do MP.">
            <input value={mpFeePercent} onChange={(event) => setMpFeePercent(event.target.value)} inputMode="decimal" placeholder="Ex.: 4,99" className={inputCls} />
          </Field>
          <Field label="Margem mínima da Nextia (R$)" hint="Margin Guard: a venda não nasce abaixo disto.">
            <input value={minMargin} onChange={(event) => setMinMargin(event.target.value)} inputMode="decimal" placeholder="Ex.: 0,50" className={inputCls} />
          </Field>
          <Field label="Taxa de saque Pix (R$)" hint="0,00 = saque gratuito.">
            <input value={withdrawalFee} onChange={(event) => setWithdrawalFee(event.target.value)} inputMode="decimal" placeholder="Ex.: 0,00" className={inputCls} />
          </Field>
        </div>
        <div className="mt-4 rounded-2xl bg-violet-50 px-4 py-3 text-base font-semibold text-[#2A1454]">
          Exemplo: numa venda de {formatMoney(30000)}, a Nextia fica com{' '}
          <strong className="font-black">
            {formatMoney(Math.max(parseBRLToCents(minFee) || 0, Math.round(30000 * ((parsePercent(feePercent) || 0) / 100))))}
          </strong>
          , o Mercado Pago com cerca de{' '}
          <strong className="font-black">{formatMoney(Math.round(30000 * ((parsePercent(mpFeePercent) || 0) / 100)))}</strong> e o
          lojista recebe o restante após {releaseDays || '0'} dia(s). Recebimento centralizado no Mercado Pago da Nextia; saque
          Pix manual autorizado aqui, com registro do comprovante.
        </div>
        <button type="button" onClick={() => void saveSettings()} disabled={saving} className={`${btnPrimary} mt-4`}>
          <Save className="h-5 w-5" aria-hidden="true" /> {saving ? 'Salvando…' : 'Salvar configurações'}
        </button>
      </section>

      <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="Regras de taxa">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-2xl font-black text-[#1D0B3D]">Regras de taxa por plano/tipo</h3>
          <button type="button" onClick={() => { setRuleForm({ plan: '', businessType: '', feePercent: '', minFee: '', releaseDays: '', active: true, priority: '0' }); setRuleErrors([]); }} className={btnPrimary}>
            <Plus className="h-5 w-5" aria-hidden="true" /> Nova regra
          </button>
        </div>
        <p className="mt-1 text-base font-semibold text-slate-600">Padrão da Nextia: 8% + D+7 para todos. Regras mais específicas (plano + tipo) valem antes da taxa padrão; sem regra ativa, vale o padrão acima.</p>

        {ruleForm && (
          <div className="mt-4 rounded-2xl border-2 border-violet-100 p-4">
            {ruleErrors.length > 0 && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                <ul className="list-disc pl-5 text-base font-bold">
                  {ruleErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Plano">
                <select value={ruleForm.plan} onChange={(event) => setRuleForm({ ...ruleForm, plan: event.target.value })} className={selectCls}>
                  {PLAN_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tipo de loja">
                <select value={ruleForm.businessType} onChange={(event) => setRuleForm({ ...ruleForm, businessType: event.target.value })} className={selectCls}>
                  <option value="">Todos os tipos</option>
                  {types.map((type) => (
                    <option key={type.slug} value={type.slug}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Taxa (%) *">
                <input value={ruleForm.feePercent} onChange={(event) => setRuleForm({ ...ruleForm, feePercent: event.target.value })} inputMode="decimal" placeholder="Ex.: 7,5" className={inputCls} />
              </Field>
              <Field label="Taxa mínima (R$)">
                <input value={ruleForm.minFee} onChange={(event) => setRuleForm({ ...ruleForm, minFee: event.target.value })} inputMode="decimal" placeholder="Usa o piso padrão se vazio" className={inputCls} />
              </Field>
              <Field label="Prazo de liberação (dias)">
                <input value={ruleForm.releaseDays} onChange={(event) => setRuleForm({ ...ruleForm, releaseDays: event.target.value })} inputMode="numeric" placeholder="Usa o padrão se vazio" className={inputCls} />
              </Field>
              <div className="flex items-center gap-3">
                <Toggle checked={ruleForm.active} onChange={(next) => setRuleForm({ ...ruleForm, active: next })} label="Regra ativa" />
                <span className="text-base font-black text-[#2A1454]">{ruleForm.active ? 'Regra ativa' : 'Regra pausada'}</span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void saveRule()} disabled={savingRule} className={btnPrimary}>
                <Save className="h-5 w-5" aria-hidden="true" /> {savingRule ? 'Salvando…' : 'Salvar regra'}
              </button>
              <button type="button" onClick={() => setRuleForm(null)} className={btnSecondary}>
                Voltar
              </button>
            </div>
          </div>
        )}

        {rules.length === 0 ? (
          <p className="mt-4 text-base font-semibold text-slate-500">Nenhuma regra específica: todas as lojas usam a taxa padrão acima.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-base">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-3">Plano</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Taxa</th>
                  <th className="p-3">Piso</th>
                  <th className="p-3">Prazo</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="p-3 font-bold">{planLabel(rule.planId || rule.plan || rule.planCode)}</td>
                    <td className="p-3">{typeLabel(rule.businessType)}</td>
                    <td className="p-3 font-black text-[#7b2ff7]">{String(rule.feePercent).replace('.', ',')}%</td>
                    <td className="p-3">{typeof rule.minFeeCents === 'number' ? formatMoney(rule.minFeeCents) : 'Padrão'}</td>
                    <td className="p-3">{typeof rule.releaseDays === 'number' ? `${rule.releaseDays} dias` : 'Padrão'}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-3 py-1 text-sm font-black ${rule.active === false ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'}`}>{rule.active === false ? 'Pausada' : 'Ativa'}</span>
                    </td>
                    <td className="p-3">
                      {deleteRuleId === rule.id ? (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void deleteFeeRule(rule.id)
                                .then(() => {
                                  setDeleteRuleId(null);
                                  setSuccess('Regra excluída.');
                                  return load();
                                })
                                .catch((err: unknown) => setError(lvErrorMessage(err, 'Não foi possível excluir a regra.')));
                            }}
                            className="min-h-11 rounded-full bg-red-600 px-3 text-sm font-black text-white"
                          >
                            Excluir?
                          </button>
                          <button type="button" onClick={() => setDeleteRuleId(null)} className="min-h-11 rounded-full px-3 text-sm font-black text-slate-600">
                            Voltar
                          </button>
                        </span>
                      ) : (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setRuleForm({
                                id: rule.id,
                                plan: rule.planId || rule.plan || rule.planCode || '',
                                businessType: rule.businessType || '',
                                feePercent: String(rule.feePercent).replace('.', ','),
                                minFee: typeof rule.minFeeCents === 'number' ? centsToInput(rule.minFeeCents) : '',
                                releaseDays: typeof rule.releaseDays === 'number' ? String(rule.releaseDays) : '',
                                active: rule.active !== false,
                                priority: String(rule.priority ?? 0),
                              })
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-black hover:bg-slate-50"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                          </button>
                          <button type="button" onClick={() => setDeleteRuleId(rule.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-red-100 px-3 text-sm font-black text-red-800 hover:bg-red-200">
                            <Trash2 className="h-4 w-4" aria-hidden="true" /> Excluir
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fila de saques
// ---------------------------------------------------------------------------

const WITHDRAWAL_FILTERS = [
  { key: '', label: 'Todos' },
  { key: 'solicitado', label: 'Em análise' },
  { key: 'aprovado', label: 'Aprovados' },
  { key: 'pago', label: 'Pagos' },
  { key: 'recusado', label: 'Recusados' },
];

function WithdrawalsTab() {
  const [filter, setFilter] = useState('');
  const [withdrawals, setWithdrawals] = useState<LvWithdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ id: string; action: 'approve' | 'pay' | 'refuse' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setWithdrawals(await fetchAdminWithdrawals(filter || undefined));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar a fila de saques.'));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (withdrawal: LvWithdrawal, action: 'approve' | 'pay' | 'refuse') => {
    const note = notes[withdrawal.id]?.trim() || '';
    const proofReference = proofs[withdrawal.id]?.trim() || '';
    if (action === 'refuse' && !note) {
      setError('Informe o motivo da recusa — o lojista vê essa mensagem na carteira dele.');
      return;
    }
    if (action === 'pay' && !proofReference) {
      setError('Registre a identificação do comprovante Pix (ID da transferência) antes de marcar como pago.');
      return;
    }
    setBusyId(withdrawal.id);
    setError('');
    setSuccess('');
    try {
      await adminWithdrawalAction(
        withdrawal.id,
        action,
        note || undefined,
        action === 'pay' ? { proofReference } : undefined,
      );
      setSuccess(
        action === 'approve'
          ? `Saque de ${formatMoney(withdrawal.amountCents)} aprovado. Agora é só pagar o Pix e marcar como pago.`
          : action === 'pay'
            ? `Saque de ${formatMoney(withdrawal.amountCents)} marcado como pago.`
            : `Saque de ${formatMoney(withdrawal.amountCents)} recusado com o motivo registrado.`,
      );
      setConfirmAction(null);
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível concluir a ação no saque.'));
    } finally {
      setBusyId(null);
    }
  };

  const pendingTotal = useMemo(
    () => withdrawals.filter((entry) => withdrawalStatusLabel(entry.status) === 'Em análise').reduce((sum, entry) => sum + entry.amountCents, 0),
    [withdrawals],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <Wallet className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Fila de saques Pix
        </h3>
        <span className="rounded-full bg-amber-100 px-4 py-1.5 text-base font-black text-amber-900">Em análise nesta lista: {formatMoney(pendingTotal)}</span>
      </div>
      <div className="flex w-full gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filtrar saques por status">
        {WITHDRAWAL_FILTERS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={filter === entry.key}
            onClick={() => setFilter(entry.key)}
            className={`min-h-12 shrink-0 rounded-full px-5 text-base font-black transition ${filter === entry.key ? 'bg-[#7b2ff7] text-white' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'}`}
          >
            {entry.label}
          </button>
        ))}
        <button type="button" onClick={() => void load()} className={btnSecondary}>
          <RefreshCw className="h-5 w-5" aria-hidden="true" /> Atualizar
        </button>
      </div>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {loading ? (
        <LoadingBlock label="Carregando saques…" />
      ) : withdrawals.length === 0 ? (
        <EmptyState title="Nenhum saque nesta lista" text="Quando um lojista solicitar saque na carteira, ele aparece aqui para aprovação e pagamento." />
      ) : (
        <div className="space-y-4">
          {withdrawals.map((withdrawal) => {
            const statusLabel = withdrawalStatusLabel(withdrawal.status);
            const isPending = statusLabel === 'Em análise';
            const isApproved = statusLabel === 'Aprovado';
            return (
              <article key={withdrawal.id} className="rounded-3xl border border-violet-100 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="text-xl font-black text-[#1D0B3D]">
                      {formatMoney(withdrawal.amountCents)}
                      {withdrawal.storeName && <span className="ml-2 text-base font-bold text-slate-500">· {withdrawal.storeName}</span>}
                    </h4>
                    <p className="mt-1 text-base font-semibold text-slate-500">
                      Solicitado em {formatDateTime(withdrawal.requestedAt || withdrawal.createdAt)}
                      {withdrawal.pixKey ? ` · Pix: ${withdrawal.pixKey}` : ' · sem chave Pix registrada'}
                    </p>
                    {withdrawal.adminNote && <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-base font-bold text-slate-700">Observação: {withdrawal.adminNote}</p>}
                    {withdrawal.proofReference && (
                      <p className="mt-1 rounded-xl bg-emerald-50 px-3 py-2 text-base font-bold text-emerald-800">
                        Comprovante Pix: {withdrawal.proofReference}
                        {withdrawal.paidAt ? ` · pago em ${formatDateTime(withdrawal.paidAt)}` : ''}
                      </p>
                    )}
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-black ${statusLabel === 'Pago' ? 'bg-emerald-100 text-emerald-800' : statusLabel === 'Recusado' ? 'bg-red-100 text-red-800' : statusLabel === 'Aprovado' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900'}`}>
                    {statusLabel}
                  </span>
                </div>

                {(isPending || isApproved) && (
                  <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
                    <div className="grid gap-3">
                      <Field label={isPending ? 'Observação / motivo (obrigatório para recusar)' : 'Observação do pagamento'}>
                        <input
                          value={notes[withdrawal.id] || ''}
                          onChange={(event) => setNotes({ ...notes, [withdrawal.id]: event.target.value })}
                          placeholder="Ex.: Pix enviado em 20/12 às 14h32"
                          className={inputCls}
                        />
                      </Field>
                      {isApproved && (
                        <Field label="Comprovante Pix — ID da transferência (obrigatório para pagar)" hint="Fica registrado no saque e visível para o lojista.">
                          <input
                            value={proofs[withdrawal.id] || ''}
                            onChange={(event) => setProofs({ ...proofs, [withdrawal.id]: event.target.value })}
                            placeholder="Ex.: E18236120202612201432ABC123"
                            className={inputCls}
                          />
                        </Field>
                      )}
                    </div>
                    {confirmAction?.id === withdrawal.id ? (
                      <ConfirmInline
                        question={
                          confirmAction.action === 'approve'
                            ? `Aprovar o saque de ${formatMoney(withdrawal.amountCents)}?`
                            : confirmAction.action === 'pay'
                              ? `Confirmar que o Pix de ${formatMoney(withdrawal.amountCents)} foi pago?`
                              : `Recusar o saque de ${formatMoney(withdrawal.amountCents)}?`
                        }
                        confirmLabel="Sim, confirmar"
                        danger={confirmAction.action === 'refuse'}
                        busy={busyId === withdrawal.id}
                        onConfirm={() => void runAction(withdrawal, confirmAction.action)}
                        onCancel={() => setConfirmAction(null)}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {isPending && (
                          <button type="button" onClick={() => setConfirmAction({ id: withdrawal.id, action: 'approve' })} className={btnPrimary}>
                            <Check className="h-5 w-5" aria-hidden="true" /> Aprovar
                          </button>
                        )}
                        {isApproved && (
                          <button type="button" onClick={() => setConfirmAction({ id: withdrawal.id, action: 'pay' })} className={btnPrimary}>
                            <Wallet className="h-5 w-5" aria-hidden="true" /> Marcar como pago
                          </button>
                        )}
                        {(isPending || isApproved) && (
                          <button type="button" onClick={() => setConfirmAction({ id: withdrawal.id, action: 'refuse' })} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-6 text-base font-black text-red-700 hover:bg-red-50">
                            <X className="h-5 w-5" aria-hidden="true" /> Recusar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Relatórios GMV
// ---------------------------------------------------------------------------

function ReportsTab() {
  const [days, setDays] = useState(30);
  const [type, setType] = useState('');
  const [types, setTypes] = useState<LvBusinessType[]>(FALLBACK_TYPES);
  const [report, setReport] = useState<LvAdminReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState('');

  const runReconcile = async () => {
    setReconciling(true);
    setError('');
    setReconcileResult('');
    try {
      const result = await adminReconcile();
      setReconcileResult(
        `Reconciliação: ${result.checked} pedido(s) conferido(s), ${result.confirmed} confirmado(s)` +
        `${typeof result.mirrored === 'number' ? `, ${result.mirrored} espelhado(s) na carteira` : ''}` +
        `${typeof result.pending === 'number' ? `, ${result.pending} ainda pendente(s)` : ''}.` +
        `${result.note ? ` ${result.note}` : ''}`,
      );
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível reconciliar agora.'));
    } finally {
      setReconciling(false);
    }
  };

  useEffect(() => {
    fetchAdminTypes()
      .then((list) => {
        if (list.length > 0) setTypes(list);
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReport(await fetchAdminReport(days, type || undefined));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os relatórios.'));
    } finally {
      setLoading(false);
    }
  }, [days, type]);

  useEffect(() => {
    void load();
  }, [load]);

  const typeLabel = (slug: string) => types.find((entry) => entry.slug === slug)?.label || slug;
  const maxStoreGmv = Math.max(1, ...(report?.byStore || []).map((entry) => entry.gmvCents));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <BarChart3 className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Relatórios da Loja Virtual
        </h3>
        <div className="flex flex-wrap gap-2">
          {[7, 30, 90].map((option) => (
            <button key={option} type="button" onClick={() => setDays(option)} aria-pressed={days === option} className={`min-h-12 rounded-full px-5 text-base font-black ${days === option ? 'bg-[#7b2ff7] text-white' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'}`}>
              {option} dias
            </button>
          ))}
          <select value={type} onChange={(event) => setType(event.target.value)} className={`${selectCls} w-auto`} aria-label="Filtrar por tipo de loja">
            <option value="">Todos os tipos</option>
            {types.map((entry) => (
              <option key={entry.slug} value={entry.slug}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void runReconcile()} disabled={reconciling} className={btnPrimary}>
          <RefreshCw className="h-5 w-5" aria-hidden="true" />
          {reconciling ? 'Reconciliando…' : 'Reconciliar pagamentos (Mercado Pago)'}
        </button>
        {reconcileResult && <p className="text-base font-bold text-emerald-800" role="status">{reconcileResult}</p>}
      </div>
      <ErrorBanner message={error} />
      {loading ? (
        <LoadingBlock label="Calculando GMV e taxas…" />
      ) : report ? (
        <>
          <div className="grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'GMV (vendas das lojas)', value: formatMoney(report.gmvCents) },
              { label: 'Taxas da Nextia', value: formatMoney(report.feesCents) },
              { label: 'Pedidos', value: String(report.ordersCount) },
              { label: 'Lojas com venda', value: String(report.storesCount ?? report.byStore.length) },
            ].map((card) => (
              <div key={card.label} className="rounded-3xl border border-violet-100 bg-white p-5">
                <p className="text-base font-black text-slate-500">{card.label}</p>
                <p className="mt-2 text-3xl font-black text-[#1D0B3D]">{card.value}</p>
              </div>
            ))}
          </div>

          {report.metrics && (
            <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="Custódia e operação">
              <h4 className="text-xl font-black text-[#1D0B3D]">Custódia e operação</h4>
              <div className="mt-4 grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: 'Custódia total (passivo com lojistas)', value: formatMoney(report.metrics.custodyCents) },
                  { label: 'A liberar (D+7)', value: formatMoney(report.metrics.custodyPendingCents) },
                  { label: 'Disponível p/ saque', value: formatMoney(report.metrics.custodyAvailableCents) },
                  { label: 'Saques pendentes', value: `${report.metrics.pendingWithdrawalsCount} · ${formatMoney(report.metrics.pendingWithdrawalsCents)}` },
                  { label: 'Lojas (ativas/pausadas/exemplo)', value: `${report.metrics.storesActive}/${report.metrics.storesPaused}/${report.metrics.storesDemo}` },
                  { label: 'Conversão carrinho → pedido', value: report.metrics.cartConversionPercent === null ? 'sem carrinhos no período' : `${String(report.metrics.cartConversionPercent).replace('.', ',')}% (${report.metrics.cartsConverted}/${report.metrics.cartsCount})` },
                  { label: 'Estornos / chargebacks no período', value: `${report.metrics.refundsCount} / ${report.metrics.chargebacksCount}` },
                  { label: 'Estornos manuais aguardando', value: String(report.metrics.refundManualPending) },
                ].map((card) => (
                  <div key={card.label} className="rounded-2xl bg-violet-50 p-4">
                    <p className="text-base font-black text-slate-500">{card.label}</p>
                    <p className="mt-1 text-2xl font-black text-[#1D0B3D]">{card.value}</p>
                  </div>
                ))}
              </div>
              {Object.keys(report.metrics.activeStoreAddons).length > 0 && (
                <p className="mt-3 text-base font-bold text-slate-600">
                  Add-ons de loja ativos: {Object.entries(report.metrics.activeStoreAddons).map(([code, total]) => `${code} (${total})`).join(' · ')}
                </p>
              )}
            </section>
          )}

          <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="GMV por loja">
            <h4 className="text-xl font-black text-[#1D0B3D]">Por loja</h4>
            {report.byStore.length === 0 ? (
              <p className="mt-3 text-base font-semibold text-slate-500">Nenhuma venda neste período.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {[...report.byStore]
                  .sort((a, b) => b.gmvCents - a.gmvCents)
                  .map((entry) => (
                    <li key={`${entry.storeSlug || entry.storeName}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-lg font-black text-[#2A1454]">
                          {entry.storeSlug ? (
                            <Link to={`/loja-virtual/${entry.storeSlug}`} className="hover:text-[#7b2ff7] hover:underline">
                              {entry.storeName}
                            </Link>
                          ) : (
                            entry.storeName
                          )}
                          {entry.businessType && <span className="ml-2 text-base font-bold text-slate-400">{typeLabel(entry.businessType)}</span>}
                        </span>
                        <span className="text-base font-bold text-slate-500">
                          GMV <span className="font-black text-[#7b2ff7]">{formatMoney(entry.gmvCents)}</span> · taxas {formatMoney(entry.feesCents)} · {entry.orders} pedidos
                        </span>
                      </div>
                      <div className="mt-1.5 h-3.5 w-full overflow-hidden rounded-full bg-violet-100" aria-hidden="true">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#7b2ff7] to-[#b5179e]" style={{ width: `${Math.max(2, (entry.gmvCents / maxStoreGmv) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="GMV por tipo">
            <h4 className="text-xl font-black text-[#1D0B3D]">Por tipo de loja</h4>
            {report.byType.length === 0 ? (
              <p className="mt-3 text-base font-semibold text-slate-500">Nenhuma venda neste período.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-base">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-3">Tipo</th>
                      <th className="p-3">GMV</th>
                      <th className="p-3">Taxas</th>
                      <th className="p-3">Pedidos</th>
                      <th className="p-3">Taxa efetiva</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.byType.map((entry) => (
                      <tr key={entry.businessType}>
                        <td className="p-3 font-black">{entry.label || typeLabel(entry.businessType)}</td>
                        <td className="p-3 font-black text-[#7b2ff7]">{formatMoney(entry.gmvCents)}</td>
                        <td className="p-3">{formatMoney(entry.feesCents)}</td>
                        <td className="p-3">{entry.orders}</td>
                        <td className="p-3">{entry.gmvCents > 0 ? `${((entry.feesCents / entry.gmvCents) * 100).toFixed(1).replace('.', ',')}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tipos e modelos
// ---------------------------------------------------------------------------

const ICON_OPTIONS = ['shirt', 'sparkles', 'coffee', 'smartphone', 'lamp', 'gift', 'store', 'package'];
const CARD_LAYOUTS = [
  { value: 'grade', label: 'Grade de cards' },
  { value: 'lista', label: 'Lista' },
  { value: 'destaque', label: 'Destaque + grade' },
];
const HERO_STYLES = [
  { value: 'banner', label: 'Banner colorido' },
  { value: 'split', label: 'Dividido (texto + imagem)' },
  { value: 'minimal', label: 'Minimalista' },
];
const ICON_SETS = [
  { value: 'rounded', label: 'Arredondado' },
  { value: 'outline', label: 'Contorno' },
  { value: 'bold', label: 'Forte' },
];
const COLOR_FIELDS: { key: keyof LvPalette; label: string }[] = [
  { key: 'primary', label: 'Principal' },
  { key: 'secondary', label: 'Secundária' },
  { key: 'accent', label: 'Destaque' },
  { key: 'background', label: 'Fundo' },
  { key: 'surface', label: 'Cards' },
  { key: 'text', label: 'Texto' },
];

interface TemplateFormState {
  id?: string;
  slug: string;
  businessType: string;
  name: string;
  description: string;
  palette: LvPalette;
  cardLayout: string;
  heroStyle: string;
  iconSet: string;
  coverPhotoUrl: string;
  active: boolean;
  sortOrder: string;
}

function CatalogTab() {
  const [types, setTypes] = useState<LvBusinessType[]>([]);
  const [templates, setTemplates] = useState<LvTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [usingFallback, setUsingFallback] = useState(false);

  const [typeForm, setTypeForm] = useState<{ id?: string; slug: string; label: string; iconName: string; sortOrder: string; active: boolean } | null>(null);
  const [typeErrors, setTypeErrors] = useState<string[]>([]);
  const [savingType, setSavingType] = useState(false);
  const [deleteTypeKey, setDeleteTypeKey] = useState<string | null>(null);

  const [templateForm, setTemplateForm] = useState<TemplateFormState | null>(null);
  const [templateErrors, setTemplateErrors] = useState<string[]>([]);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deleteTemplateKey, setDeleteTemplateKey] = useState<string | null>(null);
  const [templateTypeFilter, setTemplateTypeFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [typeList, templateList] = await Promise.all([fetchAdminTypes(), fetchAdminTemplates()]);
      setTypes(typeList);
      setTemplates(templateList);
      setUsingFallback(false);
    } catch (err) {
      setError(`${lvErrorMessage(err, 'Não foi possível carregar tipos e modelos do servidor.')} Mostrando o catálogo local de exemplo — salvamentos exigem o servidor.`);
      setTypes(FALLBACK_TYPES);
      setTemplates(FALLBACK_TEMPLATES);
      setUsingFallback(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveType = async () => {
    if (!typeForm) return;
    const errors: string[] = [];
    if (!typeForm.label.trim()) errors.push('Informe o nome do tipo (ex.: Moda e vestuário).');
    const slug = typeForm.slug.trim() || slugify(typeForm.label);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('O slug deve ser kebab-case (ex.: moda-feminina).');
    const sortOrder = Number(typeForm.sortOrder || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) errors.push('A ordem deve ser um número inteiro (0 ou mais).');
    setTypeErrors(errors);
    if (errors.length > 0) return;
    setSavingType(true);
    try {
      await saveAdminType({ id: typeForm.id, slug, label: typeForm.label.trim(), iconName: typeForm.iconName, sortOrder, active: typeForm.active });
      setSuccess(`Tipo "${typeForm.label.trim()}" salvo.`);
      setTypeForm(null);
      await load();
    } catch (err) {
      setTypeErrors([lvErrorMessage(err, 'Não foi possível salvar o tipo.')]);
    } finally {
      setSavingType(false);
    }
  };

  const saveTemplate = async () => {
    if (!templateForm) return;
    const errors: string[] = [];
    if (!templateForm.name.trim()) errors.push('Informe o nome do modelo.');
    if (!templateForm.businessType) errors.push('Escolha o tipo de loja do modelo.');
    const slug = templateForm.slug.trim() || slugify(templateForm.name);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('O slug deve ser kebab-case (ex.: moda-boutique).');
    for (const field of COLOR_FIELDS) {
      if (!/^#[0-9a-fA-F]{6}$/.test(templateForm.palette[field.key])) errors.push(`A cor "${field.label}" deve ser um hexadecimal válido (ex.: #7B2FF7).`);
    }
    const sortOrder = Number(templateForm.sortOrder || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) errors.push('A ordem deve ser um número inteiro (0 ou mais).');
    setTemplateErrors(errors);
    if (errors.length > 0) return;
    setSavingTemplate(true);
    try {
      await saveAdminTemplate({
        id: templateForm.id,
        slug,
        businessType: templateForm.businessType,
        name: templateForm.name.trim(),
        description: templateForm.description.trim(),
        palette: templateForm.palette,
        cardLayout: templateForm.cardLayout,
        heroStyle: templateForm.heroStyle,
        iconSet: templateForm.iconSet,
        coverPhotoUrl: templateForm.coverPhotoUrl.trim() || undefined,
        active: templateForm.active,
        sortOrder,
      });
      setSuccess(`Modelo "${templateForm.name.trim()}" salvo.`);
      setTemplateForm(null);
      await load();
    } catch (err) {
      setTemplateErrors([lvErrorMessage(err, 'Não foi possível salvar o modelo.')]);
    } finally {
      setSavingTemplate(false);
    }
  };

  const shownTemplates = useMemo(
    () => (templateTypeFilter ? templates.filter((template) => template.businessType === templateTypeFilter) : templates),
    [templates, templateTypeFilter],
  );

  if (loading) return <LoadingBlock label="Carregando tipos e modelos…" />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />
      {usingFallback && (
        <p className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-bold text-amber-900" role="status">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> Catálogo local de exemplo (servidor indisponível).
        </p>
      )}

      {/* Tipos */}
      <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="Tipos de loja">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <Store className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Tipos de loja
          </h3>
          <button type="button" onClick={() => { setTypeForm({ slug: '', label: '', iconName: 'store', sortOrder: String(types.length + 1), active: true }); setTypeErrors([]); }} className={btnPrimary}>
            <Plus className="h-5 w-5" aria-hidden="true" /> Novo tipo
          </button>
        </div>
        {typeForm && (
          <div className="mt-4 rounded-2xl border-2 border-violet-100 p-4">
            {typeErrors.length > 0 && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                <ul className="list-disc pl-5 text-base font-bold">
                  {typeErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Nome do tipo *">
                <input value={typeForm.label} onChange={(event) => setTypeForm({ ...typeForm, label: event.target.value, slug: typeForm.id ? typeForm.slug : slugify(event.target.value) })} placeholder="Ex.: Pet shop" className={inputCls} />
              </Field>
              <Field label="Slug">
                <input value={typeForm.slug} onChange={(event) => setTypeForm({ ...typeForm, slug: event.target.value })} className={inputCls} />
              </Field>
              <Field label="Ícone">
                <select value={typeForm.iconName} onChange={(event) => setTypeForm({ ...typeForm, iconName: event.target.value })} className={selectCls}>
                  {ICON_OPTIONS.map((icon) => (
                    <option key={icon} value={icon}>
                      {icon}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ordem">
                <input value={typeForm.sortOrder} onChange={(event) => setTypeForm({ ...typeForm, sortOrder: event.target.value })} inputMode="numeric" className={inputCls} />
              </Field>
              <div className="flex items-center gap-3">
                <Toggle checked={typeForm.active} onChange={(next) => setTypeForm({ ...typeForm, active: next })} label="Tipo ativo" />
                <span className="text-base font-black text-[#2A1454]">{typeForm.active ? 'Ativo' : 'Pausado'}</span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void saveType()} disabled={savingType} className={btnPrimary}>
                <Save className="h-5 w-5" aria-hidden="true" /> {savingType ? 'Salvando…' : 'Salvar tipo'}
              </button>
              <button type="button" onClick={() => setTypeForm(null)} className={btnSecondary}>
                Voltar
              </button>
            </div>
          </div>
        )}
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[...types]
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map((type) => (
              <li key={type.slug} className="rounded-2xl border border-violet-100 p-4">
                <p className="text-lg font-black text-[#1D0B3D]">{type.label}</p>
                <p className="text-base font-semibold text-slate-500">
                  /{type.slug} · ícone {type.iconName || 'store'} · ordem {type.sortOrder ?? 0} · {templates.filter((template) => template.businessType === type.slug).length} modelo(s)
                </p>
                <span className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-black ${type.active === false ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'}`}>{type.active === false ? 'Pausado' : 'Ativo'}</span>
                {deleteTypeKey === type.slug ? (
                  <div className="mt-3">
                    <ConfirmInline
                      question={`Excluir o tipo "${type.label}"?`}
                      confirmLabel="Sim, excluir"
                      onConfirm={() => {
                        void deleteAdminType(type.slug)
                          .then(() => {
                            setDeleteTypeKey(null);
                            setSuccess(`Tipo "${type.label}" excluído.`);
                            return load();
                          })
                          .catch((err: unknown) => setError(lvErrorMessage(err, 'Não foi possível excluir o tipo.')));
                      }}
                      onCancel={() => setDeleteTypeKey(null)}
                    />
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setTypeForm({ id: (type as LvBusinessType & { id?: string }).id, slug: type.slug, label: type.label, iconName: type.iconName || 'store', sortOrder: String(type.sortOrder ?? 0), active: type.active !== false })} className={btnSecondary}>
                      <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                    </button>
                    <button type="button" onClick={() => setDeleteTypeKey(type.slug)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-5 text-base font-black text-red-700 hover:bg-red-50">
                      <Trash2 className="h-5 w-5" aria-hidden="true" /> Excluir
                    </button>
                  </div>
                )}
              </li>
            ))}
        </ul>
      </section>

      {/* Modelos */}
      <section className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label="Modelos de loja">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <LayoutTemplate className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Modelos de loja
          </h3>
          <div className="flex flex-wrap gap-2">
            <select value={templateTypeFilter} onChange={(event) => setTemplateTypeFilter(event.target.value)} className={`${selectCls} w-auto`} aria-label="Filtrar modelos por tipo">
              <option value="">Todos os tipos</option>
              {types.map((type) => (
                <option key={type.slug} value={type.slug}>
                  {type.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                setTemplateForm({
                  slug: '',
                  businessType: templateTypeFilter || types[0]?.slug || '',
                  name: '',
                  description: '',
                  palette: { primary: '#7B2FF7', secondary: '#9D4EDD', accent: '#EC4899', background: '#FBF9FF', surface: '#FFFFFF', text: '#1D0B3D' },
                  cardLayout: 'grade',
                  heroStyle: 'banner',
                  iconSet: 'rounded',
                  coverPhotoUrl: '',
                  active: true,
                  sortOrder: '1',
                })
              }
              className={btnPrimary}
            >
              <Plus className="h-5 w-5" aria-hidden="true" /> Novo modelo
            </button>
          </div>
        </div>

        {templateForm && (
          <div className="mt-4 rounded-2xl border-2 border-violet-100 p-4">
            {templateErrors.length > 0 && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                <ul className="list-disc pl-5 text-base font-bold">
                  {templateErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_360px]">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome do modelo *">
                  <input value={templateForm.name} onChange={(event) => setTemplateForm({ ...templateForm, name: event.target.value, slug: templateForm.id ? templateForm.slug : slugify(event.target.value) })} placeholder="Ex.: Boutique Elegante" className={inputCls} />
                </Field>
                <Field label="Slug">
                  <input value={templateForm.slug} onChange={(event) => setTemplateForm({ ...templateForm, slug: event.target.value })} className={inputCls} />
                </Field>
                <Field label="Tipo de loja *">
                  <select value={templateForm.businessType} onChange={(event) => setTemplateForm({ ...templateForm, businessType: event.target.value })} className={selectCls}>
                    <option value="">Escolha…</option>
                    {types.map((type) => (
                      <option key={type.slug} value={type.slug}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Ordem">
                  <input value={templateForm.sortOrder} onChange={(event) => setTemplateForm({ ...templateForm, sortOrder: event.target.value })} inputMode="numeric" className={inputCls} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Descrição">
                    <input value={templateForm.description} onChange={(event) => setTemplateForm({ ...templateForm, description: event.target.value })} placeholder="Uma frase que vende o modelo" className={inputCls} />
                  </Field>
                </div>
                <Field label="Layout dos produtos">
                  <select value={templateForm.cardLayout} onChange={(event) => setTemplateForm({ ...templateForm, cardLayout: event.target.value })} className={selectCls}>
                    {CARD_LAYOUTS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Estilo do topo (hero)">
                  <select value={templateForm.heroStyle} onChange={(event) => setTemplateForm({ ...templateForm, heroStyle: event.target.value })} className={selectCls}>
                    {HERO_STYLES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Conjunto de ícones">
                  <select value={templateForm.iconSet} onChange={(event) => setTemplateForm({ ...templateForm, iconSet: event.target.value })} className={selectCls}>
                    {ICON_SETS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Foto de capa (URL)">
                  <input value={templateForm.coverPhotoUrl} onChange={(event) => setTemplateForm({ ...templateForm, coverPhotoUrl: event.target.value })} placeholder="https://…" className={inputCls} />
                </Field>
                <div className="sm:col-span-2">
                  <span className="block text-base font-black text-[#2A1454]">Paleta de cores</span>
                  <div className="mt-2 grid gap-3 sm:grid-cols-3">
                    {COLOR_FIELDS.map((field) => (
                      <div key={field.key}>
                        <span className="block text-sm font-black text-slate-500">{field.label}</span>
                        <span className="mt-1 flex items-center gap-2">
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(templateForm.palette[field.key]) ? templateForm.palette[field.key] : '#7B2FF7'}
                            onChange={(event) => setTemplateForm({ ...templateForm, palette: { ...templateForm.palette, [field.key]: event.target.value } })}
                            className="h-12 w-12 shrink-0 cursor-pointer rounded-xl border-2 border-violet-100 bg-white p-1"
                            aria-label={`Cor ${field.label}`}
                          />
                          <input
                            value={templateForm.palette[field.key]}
                            onChange={(event) => setTemplateForm({ ...templateForm, palette: { ...templateForm.palette, [field.key]: event.target.value } })}
                            className={inputCls}
                            aria-label={`Código da cor ${field.label}`}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={templateForm.active} onChange={(next) => setTemplateForm({ ...templateForm, active: next })} label="Modelo ativo" />
                  <span className="text-base font-black text-[#2A1454]">{templateForm.active ? 'Modelo ativo' : 'Modelo pausado'}</span>
                </div>
              </div>
              <div>
                <p className="mb-2 text-base font-black text-[#2A1454]">Prévia ao vivo</p>
                <StoreTemplatePreview
                  template={{
                    slug: templateForm.slug || 'novo-modelo',
                    businessType: templateForm.businessType || 'moda',
                    name: templateForm.name || 'Novo modelo',
                    palette: templateForm.palette,
                    cardLayout: templateForm.cardLayout,
                    heroStyle: templateForm.heroStyle,
                    iconSet: templateForm.iconSet,
                  }}
                  compact
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void saveTemplate()} disabled={savingTemplate} className={btnPrimary}>
                <Save className="h-5 w-5" aria-hidden="true" /> {savingTemplate ? 'Salvando…' : 'Salvar modelo'}
              </button>
              <button type="button" onClick={() => setTemplateForm(null)} className={btnSecondary}>
                Voltar
              </button>
            </div>
          </div>
        )}

        {shownTemplates.length === 0 ? (
          <p className="mt-4 text-base font-semibold text-slate-500">Nenhum modelo neste filtro. Crie o primeiro modelo para este tipo de loja.</p>
        ) : (
          <div className="mt-4 grid w-full gap-5 md:grid-cols-2 xl:grid-cols-3">
            {shownTemplates.map((template) => (
              <article key={template.slug} className="rounded-3xl border border-violet-100 p-4">
                <StoreTemplatePreview template={template} compact />
                <h4 className="mt-3 text-xl font-black text-[#1D0B3D]">{template.name}</h4>
                <p className="text-base font-semibold text-slate-500">
                  {types.find((type) => type.slug === template.businessType)?.label || template.businessType} · ordem {template.sortOrder ?? 0}
                </p>
                <span className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-black ${template.active === false ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'}`}>{template.active === false ? 'Pausado' : 'Ativo'}</span>
                {deleteTemplateKey === template.slug ? (
                  <div className="mt-3">
                    <ConfirmInline
                      question={`Excluir o modelo "${template.name}"?`}
                      confirmLabel="Sim, excluir"
                      onConfirm={() => {
                        void deleteAdminTemplate(template.slug)
                          .then(() => {
                            setDeleteTemplateKey(null);
                            setSuccess(`Modelo "${template.name}" excluído.`);
                            return load();
                          })
                          .catch((err: unknown) => setError(lvErrorMessage(err, 'Não foi possível excluir o modelo.')));
                      }}
                      onCancel={() => setDeleteTemplateKey(null)}
                    />
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTemplateForm({
                          id: (template as LvTemplate & { id?: string }).id,
                          slug: template.slug,
                          businessType: template.businessType,
                          name: template.name,
                          description: template.description || '',
                          palette: template.palette,
                          cardLayout: template.cardLayout || 'grade',
                          heroStyle: template.heroStyle || 'banner',
                          iconSet: template.iconSet || 'rounded',
                          coverPhotoUrl: template.coverPhotoUrl || '',
                          active: template.active !== false,
                          sortOrder: String(template.sortOrder ?? 0),
                        })
                      }
                      className={btnSecondary}
                    >
                      <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                    </button>
                    <button type="button" onClick={() => setDeleteTemplateKey(template.slug)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-5 text-base font-black text-red-700 hover:bg-red-50">
                      <Trash2 className="h-5 w-5" aria-hidden="true" /> Excluir
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lojistas (gate, freeze/hold, saldos)
// ---------------------------------------------------------------------------

function StoresTab() {
  const [search, setSearch] = useState('');
  const [stores, setStores] = useState<LvAdminStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [holdDraft, setHoldDraft] = useState<Record<string, string>>({});
  const [reasonDraft, setReasonDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStores(await fetchAdminStores(search.trim() || undefined));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os lojistas.'));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (store: LvAdminStore, payload: Parameters<typeof updateAdminStore>[1], done: string) => {
    setBusyId(store.id);
    setError('');
    setSuccess('');
    try {
      await updateAdminStore(store.id, payload);
      setSuccess(done);
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível atualizar a loja.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <Store className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Lojistas
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar loja, dono ou e-mail…"
            className={`${inputCls} w-72`}
            aria-label="Buscar lojista"
          />
          <button type="button" onClick={() => void load()} className={btnSecondary}>
            <RefreshCw className="h-5 w-5" aria-hidden="true" /> Buscar
          </button>
        </div>
      </div>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />
      {loading ? (
        <LoadingBlock label="Carregando lojistas…" />
      ) : stores.length === 0 ? (
        <EmptyState title="Nenhuma loja encontrada" text="Quando um cliente criar a loja virtual, ela aparece aqui com saldos e controles." />
      ) : (
        <div className="space-y-4">
          {stores.map((store) => (
            <article key={store.id} className="rounded-3xl border border-violet-100 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-xl font-black text-[#1D0B3D]">
                    {store.name}
                    {store.isDemo && <span className="ml-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-black text-amber-900">exemplo</span>}
                    {store.suspended && <span className="ml-2 rounded-full bg-red-100 px-3 py-1 text-sm font-black text-red-800">suspensa (sem add-on/plano)</span>}
                    {store.withdrawalsFrozen && <span className="ml-2 rounded-full bg-red-100 px-3 py-1 text-sm font-black text-red-800">saque congelado</span>}
                  </h4>
                  <p className="mt-1 text-base font-semibold text-slate-500">
                    /loja-virtual/{store.slug} · {store.ownerName || '—'} · {store.ownerEmail || '—'} · situação: {store.status || 'active'}
                    {store.entitlement ? ` · acesso: ${store.entitlement.entitled ? `ativo (${store.entitlement.via || 'add-on'})` : `inativo${store.entitlement.addonStatus ? ` (${store.entitlement.addonStatus})` : ''}`}` : ''}
                  </p>
                  <p className="mt-1 text-base font-bold text-slate-600">
                    {store.productsCount ?? 0} produto(s) · {store.paidOrdersCount ?? 0} pedido(s) pago(s) · GMV {formatMoney(store.gmvCents || 0)}
                    {store.balances ? ` · carteira: disponível ${formatMoney(store.balances.availableCents)}, a liberar ${formatMoney(store.balances.pendingCents)}` : ''}
                    {typeof store.payoutHoldDays === 'number' ? ` · hold D+${store.payoutHoldDays}` : ''}
                  </p>
                  {store.frozenReason && <p className="mt-1 text-base font-bold text-red-700">Motivo do congelamento: {store.frozenReason}</p>}
                </div>
                <Link to={`/loja-virtual/${store.slug}`} className={btnSecondary}>Ver vitrine</Link>
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <div className="min-w-56 flex-1">
                  <Field label="Motivo (congelar saque)">
                    <input
                      value={reasonDraft[store.id] || ''}
                      onChange={(event) => setReasonDraft({ ...reasonDraft, [store.id]: event.target.value })}
                      placeholder="Ex.: chargeback em análise"
                      className={inputCls}
                    />
                  </Field>
                </div>
                {store.withdrawalsFrozen ? (
                  <button type="button" disabled={busyId === store.id} className={btnPrimary}
                    onClick={() => void act(store, { withdrawalsFrozen: false }, `Saque de ${store.name} descongelado.`)}>
                    Descongelar saque
                  </button>
                ) : (
                  <button type="button" disabled={busyId === store.id} className={btnSecondary}
                    onClick={() => void act(store, { withdrawalsFrozen: true, frozenReason: reasonDraft[store.id] || 'Congelado pelo Admin' }, `Saque de ${store.name} congelado.`)}>
                    Congelar saque
                  </button>
                )}
                <div className="w-36">
                  <Field label="Hold (dias)">
                    <input
                      value={holdDraft[store.id] ?? (typeof store.payoutHoldDays === 'number' ? String(store.payoutHoldDays) : '')}
                      onChange={(event) => setHoldDraft({ ...holdDraft, [store.id]: event.target.value })}
                      inputMode="numeric"
                      placeholder="Padrão"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <button type="button" disabled={busyId === store.id} className={btnSecondary}
                  onClick={() => {
                    const raw = (holdDraft[store.id] ?? '').trim();
                    const days = raw ? Number(raw) : null;
                    if (days !== null && (!Number.isInteger(days) || days < 0 || days > 90)) {
                      setError('O hold deve ser de 0 a 90 dias (vazio = padrão).');
                      return;
                    }
                    void act(store, { payoutHoldDays: days }, `Hold de ${store.name} atualizado.`);
                  }}>
                  Salvar hold
                </button>
                {store.status === 'paused' ? (
                  <button type="button" disabled={busyId === store.id} className={btnSecondary}
                    onClick={() => void act(store, { status: 'active' }, `${store.name} reaberta.`)}>
                    Reabrir loja
                  </button>
                ) : (
                  <button type="button" disabled={busyId === store.id} className={btnSecondary}
                    onClick={() => void act(store, { status: 'paused' }, `${store.name} pausada.`)}>
                    Pausar loja
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pedidos LV (refund manual, estornos aguardando)
// ---------------------------------------------------------------------------

function OrdersAdminTab() {
  const [search, setSearch] = useState('');
  const [onlyRefundManual, setOnlyRefundManual] = useState(false);
  const [orders, setOrders] = useState<LvOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRefund, setConfirmRefund] = useState<{ id: string; mode: 'mp' | 'manual' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrders(await fetchAdminOrders({ search: search.trim() || undefined, refundManual: onlyRefundManual }));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os pedidos.'));
    } finally {
      setLoading(false);
    }
  }, [search, onlyRefundManual]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyRefundManual]);

  const refund = async (order: LvOrder, mode: 'mp' | 'manual') => {
    setBusyId(order.id);
    setError('');
    setSuccess('');
    try {
      const result = await adminRefundOrder(order.id, { mode });
      setSuccess(`Pedido ${order.publicCode} estornado${result.mpRefunded ? ' no Mercado Pago' : ' (manual)'} e carteira revertida.`);
      setConfirmRefund(null);
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível estornar o pedido.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <Wallet className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Pedidos da Loja Virtual
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Código, loja, comprador…"
            className={`${inputCls} w-64`}
            aria-label="Buscar pedido"
          />
          <button type="button" onClick={() => void load()} className={btnSecondary}>
            <RefreshCw className="h-5 w-5" aria-hidden="true" /> Buscar
          </button>
          <Toggle checked={onlyRefundManual} onChange={setOnlyRefundManual} label="Só estornos aguardando" />
          <span className="text-base font-black text-[#2A1454]">Só estornos aguardando</span>
        </div>
      </div>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />
      {loading ? (
        <LoadingBlock label="Carregando pedidos…" />
      ) : orders.length === 0 ? (
        <EmptyState title="Nenhum pedido aqui" text="Pedidos das lojas virtuais aparecem nesta lista, com estorno manual quando precisar." />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article key={order.id} className="rounded-3xl border border-violet-100 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-xl font-black text-[#1D0B3D]">
                    Pedido {order.publicCode}
                    {order.storeName && <span className="ml-2 text-base font-bold text-slate-500">· {order.storeName}</span>}
                    {order.refundManual && <span className="ml-2 rounded-full bg-red-100 px-3 py-1 text-sm font-black text-red-800">estorno aguardando</span>}
                  </h4>
                  <p className="mt-1 text-base font-semibold text-slate-500">
                    {formatDateTime(order.createdAt)} · {orderStatusLabel(order.status)} · Pagamento: {paymentStatusLabel(order.paymentStatus)}
                    {(order.buyerName || order.customerName) ? ` · comprador: ${order.buyerName || order.customerName}` : ''}
                  </p>
                  <p className="mt-1 text-base font-semibold text-slate-600">
                    {(order.items || []).map((item) => `${item.qty}× ${item.name || 'Produto'}${item.variationLabel ? ` (${item.variationLabel})` : ''}`).join(' · ')}
                  </p>
                </div>
                <p className="text-2xl font-black text-[#7b2ff7]">{formatMoney(order.totalCents)}</p>
              </div>
              {order.paymentStatus === 'pago' && order.status !== 'cancelado' && (
                confirmRefund?.id === order.id ? (
                  <div className="mt-4">
                    <ConfirmInline
                      question={confirmRefund.mode === 'mp'
                        ? `Estornar ${formatMoney(order.totalCents)} no Mercado Pago e reverter a carteira do lojista?`
                        : `Registrar estorno manual de ${formatMoney(order.totalCents)} e reverter a carteira? (use quando já devolveu por fora)`}
                      confirmLabel="Sim, estornar"
                      danger
                      busy={busyId === order.id}
                      onConfirm={() => void refund(order, confirmRefund.mode)}
                      onCancel={() => setConfirmRefund(null)}
                    />
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className={btnSecondary} onClick={() => setConfirmRefund({ id: order.id, mode: 'mp' })}>
                      Estornar no Mercado Pago
                    </button>
                    <button type="button" className={btnSecondary} onClick={() => setConfirmRefund({ id: order.id, mode: 'manual' })}>
                      Estorno manual (já devolvido)
                    </button>
                  </div>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página principal do Admin
// ---------------------------------------------------------------------------

export default function AdminLojaVirtualPage() {
  const [tab, setTab] = useState('configuracoes');

  useEffect(() => {
    document.title = 'Admin — Loja Virtual | Nextia';
  }, []);

  return (
    <main className="mx-auto w-full max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-black">
            <Store className="h-8 w-8 text-[#7b2ff7]" aria-hidden="true" /> Loja Virtual
          </h1>
          <p className="mt-1 max-w-2xl text-base font-semibold text-slate-500">
            Taxas da plataforma, saques Pix dos lojistas, GMV e o catálogo de tipos e modelos que os clientes usam para criar suas lojas.
          </p>
        </div>
        <Link to="/loja-virtual" className={btnSecondary}>
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Ver a vitrine de criação
        </Link>
      </div>

      <div className="mt-6">
        <Tabs
          tabs={[
            { key: 'configuracoes', label: 'Taxas e regras' },
            { key: 'lojistas', label: 'Lojistas' },
            { key: 'pedidos', label: 'Pedidos LV' },
            { key: 'saques', label: 'Saques Pix' },
            { key: 'relatorios', label: 'Relatórios GMV' },
            { key: 'catalogo', label: 'Tipos e modelos' },
          ]}
          active={tab}
          onChange={setTab}
          ariaLabel="Administração da loja virtual"
        />
      </div>

      <div className="mt-6">
        {tab === 'configuracoes' && <SettingsTab />}
        {tab === 'lojistas' && <StoresTab />}
        {tab === 'pedidos' && <OrdersAdminTab />}
        {tab === 'saques' && <WithdrawalsTab />}
        {tab === 'relatorios' && <ReportsTab />}
        {tab === 'catalogo' && <CatalogTab />}
      </div>

      <p className="mt-6 flex items-center gap-2 text-base font-semibold text-slate-500">
        <Settings className="h-5 w-5" aria-hidden="true" />
        Mudanças de taxa e prazo valem para as próximas vendas; saques aprovados devem ser pagos via Pix e marcados como pagos aqui.
      </p>
    </main>
  );
}
