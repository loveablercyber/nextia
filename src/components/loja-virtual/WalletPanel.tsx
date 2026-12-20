import { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, Clock, Lock, Wallet } from 'lucide-react';
import {
  fetchWallet,
  formatDateTime,
  formatMoney,
  lvErrorMessage,
  parseBRLToCents,
  requestWithdrawal,
  walletEntryLabel,
  withdrawalStatusLabel,
  type LvWallet,
} from '../../hooks/useVirtualStore';
import { ErrorBanner, Field, LoadingBlock, SuccessBanner, btnPrimary, cardCls, inputCls } from './ui';

// Carteira do dono da loja: saldos espelhados do Mercado Pago (bruto,
// taxa Nextia, taxa MP e líquido separados no extrato), retenção antes
// do saque e solicitação de saque Pix (autorizado no Admin).

interface WalletPanelProps {
  pixKey?: string;
  onGoSettings: () => void;
}

export default function WalletPanel({ pixKey, onGoSettings }: WalletPanelProps) {
  const [wallet, setWallet] = useState<LvWallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setWallet(await fetchWallet());
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar sua carteira agora.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const withdrawable = wallet?.balances.withdrawableCents || 0;

  const submitWithdrawal = async () => {
    setAmountError('');
    setSuccess('');
    const cents = parseBRLToCents(amount);
    if (cents === null || cents <= 0) {
      setAmountError('Informe um valor de saque maior que zero (ex.: 150,00).');
      return;
    }
    if (cents > withdrawable) {
      setAmountError(`O valor passa do seu saldo disponível para saque (${formatMoney(withdrawable)}).`);
      return;
    }
    if (!pixKey) {
      setAmountError('Cadastre sua chave Pix em Configurações antes de solicitar o saque.');
      return;
    }
    setWithdrawing(true);
    try {
      await requestWithdrawal(cents);
      setAmount('');
      setSuccess(`Saque de ${formatMoney(cents)} solicitado! Ele entra na fila de análise e você acompanha o status aqui.`);
      await load();
    } catch (err) {
      setAmountError(lvErrorMessage(err, 'Não foi possível solicitar o saque agora.'));
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) return <LoadingBlock label="Carregando sua carteira…" />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />
      {error && (
        <button type="button" onClick={() => void load()} className={btnPrimary}>
          Tentar de novo
        </button>
      )}

      {wallet && (
        <>
          {(wallet.withdrawalsFrozen || (wallet.balances.debtCents || 0) > 0) && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3" role="alert">
              <p className="text-base font-bold text-red-900">
                Saques temporariamente bloqueados{wallet.frozenReason ? `: ${wallet.frozenReason}` : '.'}
                {(wallet.balances.debtCents || 0) > 0
                  ? ` Há um saldo devedor de ${formatMoney(wallet.balances.debtCents || 0)} (ex.: contestação) que será abatido das próximas vendas.`
                  : ''}
              </p>
            </div>
          )}

          <div className="grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`${cardCls} p-5`}>
              <p className="flex items-center gap-2 text-base font-black text-slate-500">
                <Wallet className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" /> Disponível
              </p>
              <p className="mt-2 text-3xl font-black text-[#1D0B3D]">{formatMoney(wallet.balances.availableCents)}</p>
              <p className="mt-1 text-sm font-semibold text-slate-500">Saldo já liberado na sua carteira.</p>
            </div>
            <div className={`${cardCls} p-5`}>
              <p className="flex items-center gap-2 text-base font-black text-slate-500">
                <Clock className="h-5 w-5 text-amber-600" aria-hidden="true" /> A liberar
              </p>
              <p className="mt-2 text-3xl font-black text-[#1D0B3D]">{formatMoney(wallet.balances.pendingCents)}</p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                Vendas aguardando a liberação{wallet.fee ? ` (prazo de ${wallet.fee.releaseDays} dias)` : ''}.
              </p>
            </div>
            <div className={`${cardCls} p-5`}>
              <p className="flex items-center gap-2 text-base font-black text-slate-500">
                <Lock className="h-5 w-5 text-slate-500" aria-hidden="true" /> Reservado
              </p>
              <p className="mt-2 text-3xl font-black text-[#1D0B3D]">{formatMoney(wallet.balances.reservedCents)}</p>
              <p className="mt-1 text-sm font-semibold text-slate-500">Valores em saques em análise ou retenções.</p>
            </div>
            <div className="rounded-3xl bg-gradient-to-br from-[#3b0a8f] to-[#7b2ff7] p-5 text-white shadow-md shadow-violet-600/25">
              <p className="flex items-center gap-2 text-base font-black text-white/85">
                <ArrowDownToLine className="h-5 w-5" aria-hidden="true" /> Pode sacar agora
              </p>
              <p className="mt-2 text-3xl font-black">{formatMoney(wallet.balances.withdrawableCents)}</p>
              <p className="mt-1 text-sm font-semibold text-white/80">Via Pix, após autorização da Nextia.</p>
            </div>
          </div>

          {wallet.fee && (
            <p className="text-base font-semibold text-slate-600">
              Como funciona: em cada venda, a Nextia retém {wallet.fee.feePercent}% e o Mercado Pago cobra a taxa dele
              {wallet.fee.mpFeePercent ? ` (estimativa de ${wallet.fee.mpFeePercent}% — o valor real aparece no extrato)` : ''}.
              O seu líquido é o valor da venda menos essas duas taxas, liberado para saque em {wallet.fee.releaseDays} dias.
            </p>
          )}

          <div className={`${cardCls} p-5 sm:p-6`}>
            <h3 className="text-2xl font-black text-[#1D0B3D]">Solicitar saque via Pix</h3>
            {pixKey ? (
              <p className="mt-2 text-base font-semibold text-slate-600">
                O saque vai para sua chave Pix cadastrada: <strong className="font-black text-[#2A1454]">{pixKey}</strong>
              </p>
            ) : (
              <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <p className="text-base font-bold text-amber-900">Você ainda não cadastrou sua chave Pix. Sem ela, o saque não pode ser enviado.</p>
                <button type="button" onClick={onGoSettings} className={`${btnPrimary} mt-3`}>
                  Cadastrar chave Pix
                </button>
              </div>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Valor do saque (R$)" hint={`Máximo agora: ${formatMoney(withdrawable)}`}>
                <input
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="Ex.: 150,00"
                  className={inputCls}
                  aria-label="Valor do saque em reais"
                />
              </Field>
              <button type="button" onClick={() => void submitWithdrawal()} disabled={withdrawing || withdrawable <= 0} className={btnPrimary}>
                <ArrowDownToLine className="h-5 w-5" aria-hidden="true" />
                {withdrawing ? 'Solicitando…' : 'Solicitar saque'}
              </button>
            </div>
            {(wallet.withdrawalFeeCents || 0) > 0 && (
              <p className="mt-3 text-base font-semibold text-slate-600">
                Taxa de saque: {formatMoney(wallet.withdrawalFeeCents || 0)} por saque (descontada do valor enviado).
              </p>
            )}
            {amountError && <p className="mt-3 text-base font-bold text-red-700" role="alert">{amountError}</p>}
            {withdrawable <= 0 && (
              <p className="mt-3 text-base font-semibold text-slate-500">
                Assim que uma venda for liberada, o valor aparece aqui para saque.
              </p>
            )}
          </div>

          <div className="grid w-full gap-5 xl:grid-cols-2">
            <div className={`${cardCls} p-5 sm:p-6`}>
              <h3 className="text-2xl font-black text-[#1D0B3D]">Extrato</h3>
              {wallet.entries.length === 0 ? (
                <p className="mt-3 text-base font-semibold text-slate-500">Nenhuma movimentação ainda. Suas vendas e taxas aparecem aqui.</p>
              ) : (
                <ul className="mt-4 divide-y divide-violet-50">
                  {wallet.entries.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="text-base font-black text-[#2A1454]">{walletEntryLabel(entry.type)}</p>
                        {entry.description && <p className="text-sm font-semibold text-slate-500">{entry.description}</p>}
                        <p className="text-sm font-semibold text-slate-400">
                          {formatDateTime(entry.createdAt)}
                          {entry.releaseAt ? ` · libera em ${formatDateTime(entry.releaseAt)}` : ''}
                          {entry.status ? ` · ${withdrawalStatusLabel(entry.status) === entry.status ? entry.status : withdrawalStatusLabel(entry.status)}` : ''}
                        </p>
                      </div>
                      <span className={`text-lg font-black ${entry.amountCents < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                        {entry.amountCents < 0 ? '−' : '+'} {formatMoney(Math.abs(entry.amountCents))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className={`${cardCls} p-5 sm:p-6`}>
              <h3 className="text-2xl font-black text-[#1D0B3D]">Meus saques</h3>
              {wallet.withdrawals.length === 0 ? (
                <p className="mt-3 text-base font-semibold text-slate-500">Você ainda não solicitou nenhum saque.</p>
              ) : (
                <ul className="mt-4 divide-y divide-violet-50">
                  {wallet.withdrawals.map((withdrawal) => (
                    <li key={withdrawal.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-lg font-black text-[#2A1454]">{formatMoney(withdrawal.amountCents)}</span>
                        <span
                          className={`rounded-full px-3 py-1 text-sm font-black ${
                            withdrawalStatusLabel(withdrawal.status) === 'Pago'
                              ? 'bg-emerald-100 text-emerald-800'
                              : withdrawalStatusLabel(withdrawal.status) === 'Recusado'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {withdrawalStatusLabel(withdrawal.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-500">
                        Solicitado em {formatDateTime(withdrawal.requestedAt || withdrawal.createdAt)}
                        {withdrawal.pixKey ? ` · Pix: ${withdrawal.pixKey}` : ''}
                      </p>
                      {withdrawal.adminNote && (
                        <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">Motivo/observação: {withdrawal.adminNote}</p>
                      )}
                      {withdrawal.proofReference && (
                        <p className="mt-1 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
                          Comprovante Pix: {withdrawal.proofReference}
                          {withdrawal.proofNote ? ` · ${withdrawal.proofNote}` : ''}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
