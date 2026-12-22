// Loja Virtual Nextia (multi-loja) + Carteira Digital com ledger e split.
//
// Módulo no padrão de acquisition-api.js: exports isLojaVirtualApiPath,
// ensureLojaVirtualSchema, handleLojaVirtualApi(req, res, url, deps).
// A integração em server.js (outra frente) deve:
//   1. importar este módulo e rotear isLojaVirtualApiPath(url.pathname) para
//      handleLojaVirtualApi com deps { dbClient, getSessionProfile, json,
//      readJson, mercadoPagoConfig, fetchWithTimeout, appBaseUrl,
//      pickCheckoutUrl };
//   2. em processOrderPayment, quando order.item_id começar com
//      'loja-virtual:', chamar confirmVirtualStoreOrderPayment(client,
//      { commercialOrderId: order.id, paymentId: resourceId }) em vez do
//      caminho de engagement — o desvio deve ficar ANTES do bloco
//      `else if (approved)` que cria engagement (sem o desvio, o pedido
//      cairia em WORKFLOW_NOT_CONFIGURED). Sugestão de ramo, logo após o
//      ramo `if (order.item_type === 'partner_product')`:
//        else if (String(order.item_id).startsWith('loja-virtual:')) {
//          if (approved) await confirmVirtualStoreOrderPayment(client,
//            { commercialOrderId: order.id, paymentId: resourceId });
//        }
//      A função é idempotente e NÃO abre transação: roda dentro da
//      transação do webhook; fora dela, quem chama envolve em BEGIN/COMMIT
//      (o endpoint de reconciliação já faz isso).
//
// Pagamento (migração 0048): recebimento centralizado na conta Mercado
// Pago que a Nextia já usa em produção (mesma integração
// commerce/preview/orders/webhook já publicada — nenhuma variável nova
// é exigida; reutiliza MERCADO_PAGO_ACCESS_TOKEN/PUBLIC_KEY/
// WEBHOOK_SECRET). Taxa Nextia de 8% configurável com Margin Guard; a
// taxa do Mercado Pago é do lojista e aparece separada no extrato
// (líquido = bruto − taxa Nextia − taxa MP). Retenção D+7 configurável
// antes do saque. O ledger (store_wallet_entries) é espelho/auditoria
// do MP (origem 'mercadopago'). Saque: Pix manual autorizado no Admin,
// com registro do comprovante.
//
// Confirmação: o webhook MP existente (/api/commerce/webhook) chama
// handleVirtualStoreMpPaymentUpdate com o providerData já validado por
// assinatura (aprovado credita o espelho com a taxa MP real do
// fee_details; estornado/contestado revertem o espelho).
//
// Ressalva conhecida (documentada, não bloqueia o lançamento): entre o
// recebimento e o saque há custódia transitória do saldo do lojista na
// conta da Nextia. Evolução futura opcional: split nativo do PSP
// (MP Marketplace 1:1 ou Pix com split) para custódia zero — fora do
// escopo desta fase por decisão do Antonio (20/12/2026).
//
// Estoque: validado na criação do pedido, mas a baixa só acontece na
// confirmação do pagamento (revalidada lá). Se faltar estoque na
// confirmação, o pedido é cancelado com payment_status 'falhou' e o
// histórico marca refundManual=true para estorno manual no Admin/MP.
//
// Funções puras (resolveStoreFee, computeStoreOrderTotals, walletBalances,
// buildPaymentEntries, buildReversalEntries, validateWithdrawal,
// validateStoreOrderTransition) são exportadas e testadas em
// test-carteira.mjs; importar este módulo não tem efeitos colaterais.
import { mpApiBaseUrl } from './mp-payments.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSlidingWindowLimiter, requestIp } from './operational-guards.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
let schemaPromise;
const publicLimiter = createSlidingWindowLimiter({ windowMs: 60_000, maxEntries: 10_000 });

export const STORE_ADDON_CODES = ['cupons', 'frete-gratis', 'recuperacao-carrinho', 'bot-whatsapp'];
export const STORE_ADDON_COMMERCIAL_CODES = {
  cupons: 'addon-loja-cupons',
  'recuperacao-carrinho': 'addon-loja-recuperacao',
  'bot-whatsapp': 'addon-loja-bot-whatsapp',
};
export const MIN_WITHDRAWAL_CENTS = 1000; // R$ 10,00

export const STORE_ORDER_TRANSITIONS = {
  // Pedido não pago NUNCA avança: só cancela/expira. 'recebido' nasce
  // exclusivamente da confirmação de pagamento (webhook/reconciliação).
  aguardando_pagamento: ['cancelado'],
  recebido: ['separando', 'cancelado'],
  separando: ['enviado', 'cancelado'],
  enviado: ['entregue'],
  entregue: [],
  cancelado: [],
};

export function isLojaVirtualApiPath(pathname) {
  return pathname === '/api/loja-virtual' || pathname.startsWith('/api/loja-virtual/')
    || pathname === '/api/admin/loja-virtual' || pathname.startsWith('/api/admin/loja-virtual/');
}

export async function ensureLojaVirtualSchema(client) {
  if (!schemaPromise) {
    schemaPromise = client.query("SELECT to_regclass('public.virtual_stores') ready").then(async (result) => {
      if (!result.rows[0]?.ready) await client.query(await readFile(join(__dirname, 'database/migrations/0039_loja_virtual.sql'), 'utf8'));
      // 0048 (Carteira Segura PSP) é idempotente e roda sempre, no mesmo
      // padrão das migrações da loja de parceiros.
      await client.query(await readFile(join(__dirname, 'database/migrations/0048_carteira_segura_psp.sql'), 'utf8'));
      // 0067 (Frente D) é idempotente (marcador protege mudanças únicas).
      await client.query(await readFile(join(__dirname, 'database/migrations/0067_frente_d_loja_virtual.sql'), 'utf8')).catch((err) => {
        console.error('[LojaVirtual 0067]', err.message || err);
      });
    });
  }
  try { await schemaPromise; } catch (error) { schemaPromise = undefined; throw error; }
}

// ===== Funções puras (sem DB/rede) =====

function intCents(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : NaN;
}

// Taxa da plataforma (split). Regra mais específica vence:
// plano+tipo > tipo > plano > padrão (settings). fee = max(round(gross *
// percent/100), minFee) limitado ao gross; invariante fee + net = gross.
export function resolveStoreFee({ grossCents, settings, rules, planId, businessType } = {}) {
  const gross = Math.max(0, intCents(grossCents) || 0);
  const base = settings || {};
  const defaultPercent = Number(base.default_fee_percent ?? base.defaultFeePercent ?? 10);
  const defaultMinFee = intCents(base.min_fee_cents ?? base.minFeeCents ?? 199);
  const defaultReleaseDays = intCents(base.release_days ?? base.releaseDays ?? 7);

  const activeRules = (Array.isArray(rules) ? rules : []).filter((rule) => rule && rule.active !== false);
  const rulePlan = (rule) => rule.plan_id ?? rule.planId ?? null;
  const ruleType = (rule) => rule.business_type ?? rule.businessType ?? null;
  const specificity = (rule) => (rulePlan(rule) && ruleType(rule) ? 3 : ruleType(rule) ? 2 : rulePlan(rule) ? 1 : 0);
  const matched = activeRules
    .filter((rule) => (!rulePlan(rule) || rulePlan(rule) === planId) && (!ruleType(rule) || ruleType(rule) === businessType))
    .sort((a, b) => specificity(b) - specificity(a))[0] || null;

  const feePercent = matched ? Number(matched.fee_percent ?? matched.feePercent) : defaultPercent;
  const minFeeRaw = matched ? (matched.min_fee_cents ?? matched.minFeeCents) : null;
  const minFeeCents = minFeeRaw === null || minFeeRaw === undefined ? defaultMinFee : intCents(minFeeRaw);
  const releaseRaw = matched ? (matched.release_days ?? matched.releaseDays) : null;
  const releaseDays = releaseRaw === null || releaseRaw === undefined ? defaultReleaseDays : intCents(releaseRaw);

  const percentFee = Math.round((gross * (Number.isFinite(feePercent) ? feePercent : 0)) / 100);
  const feeCents = Math.min(gross, Math.max(percentFee, Number.isFinite(minFeeCents) ? minFeeCents : 0));
  return {
    feePercent: Number.isFinite(feePercent) ? feePercent : 0,
    feeCents,
    netCents: gross - feeCents,
    releaseDays: Number.isFinite(releaseDays) ? releaseDays : 7,
    ruleId: matched?.id || null,
  };
}

// ===== Carteira MP: split espelhado (funções puras) =====

// Taxa estimada do Mercado Pago para o split na criação do pedido
// (percentual configurável no Admin; padrão 4,99% — referência do
// cartão "na hora"). O extrato final usa sempre a taxa real do
// fee_details retornado pelo MP no webhook.
export function mpFeeEstimateCents(grossCents, mpFeePercent = 4.99) {
  const gross = Math.max(0, intCents(grossCents) || 0);
  const percent = Number(mpFeePercent);
  return Math.round((gross * (Number.isFinite(percent) ? percent : 4.99)) / 100);
}

// Divide a venda entre Nextia, Mercado Pago e lojista com Margin Guard:
// líquido do lojista = bruto − taxa Nextia − taxa MP. A Nextia retém
// sua taxa integral (o piso de R$ 1,99 protege vendas pequenas) e a
// venda só nasce se o líquido do lojista for positivo e a margem da
// Nextia atingir o mínimo configurado — prejuízo impossível.
export function computeSplit({ grossCents, fee, mpFeeCents, minMarginCents = 50 } = {}) {
  const gross = Math.max(0, intCents(grossCents) || 0);
  const nextiaFeeCents = Math.min(gross, Math.max(0, intCents(fee?.feeCents) || 0));
  const mpFee = Math.max(0, intCents(mpFeeCents) || 0);
  const minMargin = Math.max(0, intCents(minMarginCents) || 0);
  const merchantNetCents = gross - nextiaFeeCents - mpFee;

  let guardOk = true;
  let guardReason = null;
  if (gross <= 0) { guardOk = false; guardReason = 'valor_invalido'; }
  else if (merchantNetCents <= 0) { guardOk = false; guardReason = 'liquido_lojista_nao_positivo'; }
  else if (nextiaFeeCents < minMargin) { guardOk = false; guardReason = 'margem_minima'; }

  return {
    grossCents: gross,
    nextiaFeeCents,
    mpFeeCents: mpFee,
    pspFeeCents: mpFee,
    merchantNetCents,
    nextiaMarginCents: nextiaFeeCents,
    guardOk,
    guardReason,
  };
}

// Extrai do pagamento MP os números reais: taxa MP (fee_details),
// líquido recebido (net_received_amount) e data de liberação do MP.
export function parseMpPaymentFees(providerData) {
  const data = providerData || {};
  const grossCents = Math.round(Number(data.transaction_amount) * 100) || 0;
  const details = Array.isArray(data.fee_details) ? data.fee_details : [];
  let mpFeeCents = 0;
  for (const detail of details) {
    mpFeeCents += Math.round(Number(detail?.amount) * 100) || 0;
  }
  const netCents = data.transaction_details?.net_received_amount !== undefined
    ? Math.round(Number(data.transaction_details.net_received_amount) * 100)
    : Math.max(0, grossCents - mpFeeCents);
  return {
    status: String(data.status || ''),
    grossCents,
    mpFeeCents,
    netCents,
    moneyReleaseDate: data.money_release_date || null,
    paymentMethodId: data.payment_method_id || null,
    installments: Number(data.installments) || 1,
  };
}

// Lançamentos-espelho do pagamento MP confirmado: venda (+bruto),
// taxa Nextia (−) e taxa do Mercado Pago (−). A soma é o líquido do
// lojista. release_at = pago + retenção configurada (D+7 padrão),
// nunca antes da liberação do MP.
export function buildMpPaymentEntries({ order, split, paidAt, releaseAt, externalRef } = {}) {
  const provider = 'mercadopago';
  const gross = Math.max(0, intCents(split?.grossCents ?? order?.total_cents ?? order?.totalCents) || 0);
  const paid = paidAt ? new Date(paidAt) : new Date();
  const release = releaseAt ? new Date(releaseAt).toISOString() : paid.toISOString();
  const base = {
    store_id: order?.store_id ?? order?.storeId ?? null,
    owner_user_id: order?.owner_user_id ?? order?.ownerUserId ?? null,
    order_id: order?.id ?? order?.orderId ?? null,
    status: 'pendente',
    release_at: release,
    provider: provider || null,
    external_ref: externalRef || null,
  };
  const code = order?.public_code || order?.publicCode || '';
  const entries = [
    {
      ...base, type: 'venda', amount_cents: gross,
      description: `Venda ${code}`.trim(),
      metadata: {
        provider, nextiaFeeCents: split?.nextiaFeeCents ?? null,
        pspFeeCents: split?.pspFeeCents ?? null, merchantNetCents: split?.merchantNetCents ?? null,
        paymentId: order?.paymentId || null,
      },
    },
    {
      ...base, type: 'taxa', amount_cents: -Math.max(0, intCents(split?.nextiaFeeCents) || 0),
      description: `Taxa Nextia ${code}`.trim(),
      metadata: { grossCents: gross },
    },
  ];
  const pspFee = Math.max(0, intCents(split?.mpFeeCents ?? split?.pspFeeCents) || 0);
  if (pspFee > 0) {
    entries.push({
      ...base, type: 'taxa_psp', amount_cents: -pspFee, psp_fee_cents: pspFee,
      description: `Taxa do Mercado Pago ${code}`.trim(),
      metadata: { grossCents: gross },
    });
  }
  return entries;
}

// Chargeback/MED confirmado pelo PSP: a venda é desfeita no espelho
// (chargeback −bruto, estorno_taxa +, estorno_taxa_psp +). Se o lojista
// já sacou, o saldo fica negativo = dívida abatida das próximas vendas.
export function buildChargebackEntries(orderEntries, { reversedAt, provider, externalRef } = {}) {
  const list = Array.isArray(orderEntries) ? orderEntries : [];
  const venda = list.find((entry) => entry?.type === 'venda');
  const taxa = list.find((entry) => entry?.type === 'taxa');
  const taxaPsp = list.find((entry) => entry?.type === 'taxa_psp');
  const gross = Math.abs(intCents(venda?.amount_cents ?? venda?.amountCents) || 0);
  const feeCents = Math.abs(intCents(taxa?.amount_cents ?? taxa?.amountCents) || 0);
  const pspFeeCents = Math.abs(intCents(taxaPsp?.amount_cents ?? taxaPsp?.amountCents) || 0);
  const at = reversedAt ? new Date(reversedAt).toISOString() : new Date().toISOString();
  const base = {
    store_id: venda?.store_id ?? taxa?.store_id ?? null,
    owner_user_id: venda?.owner_user_id ?? taxa?.owner_user_id ?? null,
    order_id: venda?.order_id ?? taxa?.order_id ?? null,
    status: 'liberado',
    release_at: at,
    provider: provider || venda?.provider || null,
    external_ref: externalRef || null,
  };
  const entries = [
    { ...base, type: 'chargeback', amount_cents: -gross, description: 'Contestação (chargeback/MED) da venda', metadata: { reversedAt: at } },
    { ...base, type: 'estorno_taxa', amount_cents: feeCents, description: 'Estorno da taxa Nextia (contestação)', metadata: { reversedAt: at } },
  ];
  if (pspFeeCents > 0) {
    entries.push({ ...base, type: 'estorno_taxa_psp', amount_cents: pspFeeCents, psp_fee_cents: pspFeeCents, description: 'Estorno da taxa do PSP (contestação)', metadata: { reversedAt: at } });
  }
  return entries;
}

// Disputa vencida pelo lojista: desfaz o chargeback no espelho.
export function buildChargebackReversalEntries(orderEntries, { reversedAt, provider, externalRef } = {}) {
  const list = Array.isArray(orderEntries) ? orderEntries : [];
  const chargeback = list.find((entry) => entry?.type === 'chargeback');
  const estornoTaxa = list.filter((entry) => entry?.type === 'estorno_taxa').at(-1);
  const estornoTaxaPsp = list.filter((entry) => entry?.type === 'estorno_taxa_psp').at(-1);
  const gross = Math.abs(intCents(chargeback?.amount_cents ?? chargeback?.amountCents) || 0);
  const feeCents = Math.abs(intCents(estornoTaxa?.amount_cents ?? estornoTaxa?.amountCents) || 0);
  const pspFeeCents = Math.abs(intCents(estornoTaxaPsp?.amount_cents ?? estornoTaxaPsp?.amountCents) || 0);
  const at = reversedAt ? new Date(reversedAt).toISOString() : new Date().toISOString();
  const base = {
    store_id: chargeback?.store_id ?? null,
    owner_user_id: chargeback?.owner_user_id ?? null,
    order_id: chargeback?.order_id ?? null,
    status: 'liberado',
    release_at: at,
    provider: provider || chargeback?.provider || null,
    external_ref: externalRef || null,
  };
  const entries = [
    { ...base, type: 'chargeback_reversao', amount_cents: gross, description: 'Contestação vencida: venda restaurada', metadata: { reversedAt: at } },
    { ...base, type: 'taxa', amount_cents: -feeCents, description: 'Taxa Nextia restaurada (contestação vencida)', metadata: { reversedAt: at } },
  ];
  if (pspFeeCents > 0) {
    entries.push({ ...base, type: 'taxa_psp', amount_cents: -pspFeeCents, psp_fee_cents: pspFeeCents, description: 'Taxa do PSP restaurada (contestação vencida)', metadata: { reversedAt: at } });
  }
  return entries;
}

// Saldo espelhado do MP (tudo que o MP confirmou, sem a retenção de
// política da Nextia): soma dos lançamentos de origem Mercado Pago,
// ignorando o status de liberação. Usado na conciliação do Admin.
export function mpMirrorBalanceCents(entries) {
  let total = 0;
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (entry?.status === 'estornado') continue;
    if (entry?.provider && entry.provider !== 'mercadopago') continue;
    total += intCents(entry?.amount_cents ?? entry?.amountCents) || 0;
  }
  return total;
}

// Totais do pedido calculados no servidor. Cupom percent/fixed respeita o
// pedido mínimo; frete grátis quando (subtotal - desconto) >= freeAboveCents
// (quem chama só passa freeAboveCents com o add-on 'frete-gratis' ativo);
// retirada => frete 0. Estoque é validado fora (DB); aqui qty/preço.
export function computeStoreOrderTotals({ items, deliveryFeeCents, coupon, freeAboveCents, deliveryMode, now } = {}) {
  const errors = [];
  const list = Array.isArray(items) ? items : [];
  if (!list.length) errors.push('O pedido precisa de pelo menos um item.');
  let subtotalCents = 0;
  for (const item of list) {
    const unit = intCents(item?.unitPriceCents ?? item?.unit_price_cents);
    const qty = intCents(item?.qty ?? item?.quantity);
    if (!Number.isInteger(qty) || qty < 1) { errors.push('Quantidade inválida em um dos itens.'); continue; }
    if (!Number.isInteger(unit) || unit <= 0) { errors.push('Preço inválido em um dos itens.'); continue; }
    subtotalCents += unit * qty;
  }

  let discountCents = 0;
  if (coupon) {
    const type = coupon.discount_type ?? coupon.discountType;
    const value = intCents(coupon.value);
    const minOrder = intCents(coupon.min_order_cents ?? coupon.minOrderCents ?? 0) || 0;
    const expiresAt = coupon.expires_at ?? coupon.expiresAt ?? null;
    const reference = now ? new Date(now).getTime() : Date.now();
    const maxUses = coupon.max_uses ?? coupon.maxUses ?? null;
    const usedCount = intCents(coupon.used_count ?? coupon.usedCount ?? 0) || 0;
    if (coupon.active === false) errors.push('Este cupom não está mais ativo.');
    else if (maxUses !== null && maxUses !== undefined && usedCount >= Number(maxUses)) errors.push('Este cupom atingiu o limite de usos.');
    else if (expiresAt && new Date(expiresAt).getTime() <= reference) errors.push('Este cupom expirou.');
    else if (subtotalCents < minOrder) errors.push('O pedido não atingiu o valor mínimo deste cupom.');
    else if (type === 'percent') {
      if (!Number.isInteger(value) || value < 1 || value > 100) errors.push('Cupom percentual inválido.');
      else discountCents = Math.min(subtotalCents, Math.round((subtotalCents * value) / 100));
    } else if (type === 'fixed') {
      if (!Number.isInteger(value) || value <= 0) errors.push('Cupom de valor fixo inválido.');
      else discountCents = Math.min(subtotalCents, value);
    } else errors.push('Tipo de cupom inválido.');
  }

  let fee = Math.max(0, intCents(deliveryFeeCents) || 0);
  if (deliveryMode === 'retirada') fee = 0;
  else if (freeAboveCents !== null && freeAboveCents !== undefined && Number.isFinite(Number(freeAboveCents))
    && subtotalCents - discountCents >= Number(freeAboveCents)) fee = 0;

  const totalCents = Math.max(0, subtotalCents - discountCents + fee);
  return { subtotalCents, discountCents, deliveryFeeCents: fee, totalCents, errors };
}

// Saldos da carteira a partir do ledger.
// available = Σ liberado + Σ pendente com release_at <= now
// pending   = Σ pendente com release_at > now
// reserved  = Σ saques solicitado/aprovado (ainda não pagos)
// withdrawable = max(0, available - reserved)
export function walletBalances(entries, withdrawals, now) {
  const reference = now ? new Date(now).getTime() : Date.now();
  let availableCents = 0;
  let pendingCents = 0;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const amount = intCents(entry?.amount_cents ?? entry?.amountCents) || 0;
    const status = entry?.status;
    if (status === 'estornado') continue;
    if (status === 'liberado') { availableCents += amount; continue; }
    const releaseAt = entry?.release_at ?? entry?.releaseAt ?? null;
    const releaseTime = releaseAt ? new Date(releaseAt).getTime() : null;
    if (releaseTime !== null && releaseTime <= reference) availableCents += amount;
    else pendingCents += amount;
  }
  let reservedCents = 0;
  for (const withdrawal of Array.isArray(withdrawals) ? withdrawals : []) {
    if (['solicitado', 'aprovado', 'processando'].includes(withdrawal?.status)) {
      reservedCents += Math.max(0, intCents(withdrawal.amount_cents ?? withdrawal.amountCents) || 0);
    }
  }
  return {
    availableCents,
    pendingCents,
    reservedCents,
    // Saldo disponível negativo = dívida do lojista (chargeback/MED após
    // saque): nada é sacável até as próximas vendas cobrirem.
    debtCents: availableCents < 0 ? -availableCents : 0,
    withdrawableCents: Math.max(0, availableCents - reservedCents),
  };
}

// Lançamentos do pagamento confirmado: venda (+bruto) e taxa (-fee), ambos
// pendentes até release_at = paidAt + releaseDays.
export function buildPaymentEntries({ order, fee, paidAt } = {}) {
  const gross = Math.max(0, intCents(order?.total_cents ?? order?.totalCents) || 0);
  const feeCents = Math.min(gross, Math.max(0, intCents(fee?.feeCents) || 0));
  const paid = paidAt ? new Date(paidAt) : new Date();
  const releaseDays = Number.isFinite(Number(fee?.releaseDays)) ? Number(fee.releaseDays) : 7;
  const releaseAt = new Date(paid.getTime() + releaseDays * 24 * 60 * 60 * 1000).toISOString();
  const base = {
    store_id: order?.store_id ?? order?.storeId ?? null,
    owner_user_id: order?.owner_user_id ?? order?.ownerUserId ?? null,
    order_id: order?.id ?? order?.orderId ?? null,
    status: 'pendente',
    release_at: releaseAt,
  };
  return [
    {
      ...base,
      type: 'venda',
      amount_cents: gross,
      description: `Venda ${order?.public_code || order?.publicCode || ''}`.trim(),
      metadata: { feePercent: fee?.feePercent ?? null, feeCents, netCents: gross - feeCents, paymentId: order?.paymentId || null },
    },
    {
      ...base,
      type: 'taxa',
      amount_cents: -feeCents,
      description: `Taxa Nextia ${order?.public_code || order?.publicCode || ''}`.trim(),
      metadata: { feePercent: fee?.feePercent ?? null, grossCents: gross },
    },
  ];
}

// Reverso de um pedido pago: estorno (-bruto) + estorno_taxa (+fee), ambos
// 'liberado'. Efeito líquido zero sobre o pedido: a soma de todos os
// lançamentos do pedido volta a 0. No DB, o estorno também antecipa o
// release_at dos lançamentos originais pendentes para o instante do
// estorno, para o par venda/estorno se anular já no saldo disponível
// (sem esperar a data de liberação original).
export function buildReversalEntries(orderEntries, { reversedAt, provider, externalRef } = {}) {
  const list = Array.isArray(orderEntries) ? orderEntries : [];
  const venda = list.find((entry) => entry?.type === 'venda');
  const taxa = list.find((entry) => entry?.type === 'taxa');
  const taxaPsp = list.find((entry) => entry?.type === 'taxa_psp');
  const gross = Math.abs(intCents(venda?.amount_cents ?? venda?.amountCents) || 0);
  const feeCents = Math.abs(intCents(taxa?.amount_cents ?? taxa?.amountCents) || 0);
  const pspFeeCents = Math.abs(intCents(taxaPsp?.amount_cents ?? taxaPsp?.amountCents) || 0);
  const at = reversedAt ? new Date(reversedAt).toISOString() : new Date().toISOString();
  const base = {
    store_id: venda?.store_id ?? taxa?.store_id ?? null,
    owner_user_id: venda?.owner_user_id ?? taxa?.owner_user_id ?? null,
    order_id: venda?.order_id ?? taxa?.order_id ?? null,
    status: 'liberado',
    release_at: at,
    provider: provider || venda?.provider || null,
    external_ref: externalRef || null,
  };
  const entries = [
    { ...base, type: 'estorno', amount_cents: -gross, description: 'Estorno de venda', metadata: { reversedAt: at } },
    { ...base, type: 'estorno_taxa', amount_cents: feeCents, description: 'Estorno da taxa Nextia', metadata: { reversedAt: at } },
  ];
  if (pspFeeCents > 0) {
    entries.push({ ...base, type: 'estorno_taxa_psp', amount_cents: pspFeeCents, psp_fee_cents: pspFeeCents, description: 'Estorno da taxa do PSP', metadata: { reversedAt: at } });
  }
  return entries;
}

export function validateWithdrawal({ amountCents, withdrawableCents, pixKey, frozen = false, debtCents = 0 } = {}) {
  const errors = [];
  const amount = intCents(amountCents);
  if (frozen) errors.push('Os saques desta loja estão temporariamente congelados. Fale com o suporte da Nextia.');
  if ((intCents(debtCents) || 0) > 0) errors.push('Há um saldo negativo (contestação) a abater das próximas vendas antes de sacar.');
  if (!Number.isInteger(amount) || amount <= 0) errors.push('Informe um valor de saque válido.');
  else if (amount < MIN_WITHDRAWAL_CENTS) errors.push('O saque mínimo é de R$ 10,00.');
  else if (amount > Math.max(0, intCents(withdrawableCents) || 0)) errors.push('O valor solicitado excede o saldo disponível para saque.');
  if (!String(pixKey || '').trim()) errors.push('Cadastre a chave Pix da loja antes de solicitar o saque.');
  return errors;
}

export function validateStoreOrderTransition(from, to) {
  const allowed = STORE_ORDER_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

// ===== Helpers internos =====

function error(statusCode, message, code = 'INVALID_REQUEST') {
  const value = new Error(message);
  value.statusCode = statusCode;
  value.code = code;
  return value;
}

function clean(value, max = 200) {
  return String(value || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function historyEntry(status, by, extra = {}) {
  return { status, at: new Date().toISOString(), by, ...extra };
}

function serializeStore(row, { includePrivate = false } = {}) {
  if (!row) return null;
  const store = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    businessType: row.business_type,
    templateSlug: row.template_slug,
    logoUrl: row.logo_url || '',
    colors: row.colors || {},
    description: row.description || '',
    deliveryConfig: row.delivery_config || {},
    status: row.status,
    isDemo: row.is_demo === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includePrivate) {
    store.ownerUserId = row.owner_user_id;
    store.pixKey = row.pix_key || '';
    store.payoutHoldDays = row.payout_hold_days === null || row.payout_hold_days === undefined ? null : Number(row.payout_hold_days);
    store.withdrawalsFrozen = row.withdrawals_frozen === true;
    store.frozenReason = row.frozen_reason || null;
  }
  return store;
}

function serializeCategory(row) {
  return { id: row.id, storeId: row.store_id, name: row.name, slug: row.slug, sortOrder: row.sort_order, active: row.active };
}

function serializeProduct(row, { includeCost = false } = {}) {
  const product = {
    id: row.id,
    storeId: row.store_id,
    categoryId: row.category_id,
    name: row.name,
    slug: row.slug,
    description: row.description || '',
    priceCents: Number(row.price_cents),
    stock: Number(row.stock),
    photoUrl: row.photo_url || '',
    photos: Array.isArray(row.photos) ? row.photos : [],
    variations: Array.isArray(row.variations) ? row.variations : [],
    variationCombinations: Array.isArray(row.variation_combinations) ? row.variation_combinations : [],
    active: row.active,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeCost) product.costCents = Number(row.cost_cents || 0);
  return product;
}

function serializeOrder(row) {
  return {
    id: row.id,
    publicCode: row.public_code,
    storeId: row.store_id,
    storeSlug: row.store_slug || null,
    storeName: row.store_name || null,
    buyerUserId: row.buyer_user_id,
    commercialOrderId: row.commercial_order_id,
    items: Array.isArray(row.items) ? row.items : [],
    subtotalCents: Number(row.subtotal_cents),
    deliveryFeeCents: Number(row.delivery_fee_cents),
    discountCents: Number(row.discount_cents),
    totalCents: Number(row.total_cents),
    couponCode: row.coupon_code || null,
    delivery: row.delivery || {},
    status: row.status,
    paymentStatus: row.payment_status,
    trackingCode: row.tracking_code || null,
    refundManual: row.refund_manual === true,
    statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
    feePercent: row.fee_percent === null || row.fee_percent === undefined ? null : Number(row.fee_percent),
    feeCents: Number(row.fee_cents || 0),
    netCents: Number(row.net_cents || 0),
    paymentMethod: row.payment_method || null,
    pspProvider: row.psp_provider || null,
    pspFeeCents: Number(row.psp_fee_cents || 0),
    pspNetCents: Number(row.psp_net_cents || 0),
    pspStatus: row.psp_status || null,
    moneyReleaseDate: row.money_release_date || null,
    paidAt: row.paid_at,
    releasedAt: row.released_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeCoupon(row) {
  const value = Number(row.value);
  return {
    id: row.id, storeId: row.store_id, code: row.code,
    discountType: row.discount_type, value,
    valuePercent: row.discount_type === 'percent' ? value : null,
    valueCents: row.discount_type === 'fixed' ? value : null,
    minOrderCents: Number(row.min_order_cents || 0),
    minSubtotalCents: Number(row.min_order_cents || 0),
    maxUses: row.max_uses === null || row.max_uses === undefined ? null : Number(row.max_uses),
    usedCount: Number(row.used_count || 0),
    active: row.active,
    expiresAt: row.expires_at, createdAt: row.created_at,
  };
}

function serializeAddress(row) {
  const address = row.address || {};
  return {
    id: row.id, label: row.label, isDefault: row.is_default, createdAt: row.created_at,
    // Flat (tela) + nested (compat) no mesmo payload.
    street: address.street || '', number: address.number || '',
    complement: address.complement || '', district: address.district || '',
    city: address.city || '', state: address.state || '',
    cep: address.zip || address.cep || '', zip: address.zip || address.cep || '',
    address,
  };
}

function serializeCart(row, storeSlug) {
  return {
    id: row.id, storeId: row.store_id, storeSlug: storeSlug || row.store_slug || null,
    items: Array.isArray(row.items) ? row.items : [],
    subtotalCents: Number(row.subtotal_cents || 0), status: row.status,
    remindedAt: row.reminded_at, updatedAt: row.updated_at,
  };
}

function serializeWithdrawal(row) {
  return {
    id: row.id, storeId: row.store_id, storeSlug: row.store_slug || null, storeName: row.store_name || null,
    ownerUserId: row.owner_user_id, amountCents: Number(row.amount_cents), pixKey: row.pix_key,
    status: row.status, adminNote: row.admin_note || null,
    provider: row.provider || null,
    proofReference: row.proof_reference || null,
    proofNote: row.proof_note || null,
    failureReason: row.failure_reason || null,
    requestedAt: row.requested_at, decidedAt: row.decided_at, paidAt: row.paid_at,
  };
}

function serializeEntry(row) {
  return {
    id: row.id, storeId: row.store_id, orderId: row.order_id, withdrawalId: row.withdrawal_id,
    type: row.type, amountCents: Number(row.amount_cents), status: row.status,
    releaseAt: row.release_at, description: row.description || '',
    provider: row.provider || null,
    externalRef: row.external_ref || null,
    pspFeeCents: Number(row.psp_fee_cents || 0),
    metadata: row.metadata || {}, createdAt: row.created_at,
  };
}



// Valida/normaliza variações: [{name, options:[{label, priceDeltaCents, stock}]}]
function normalizeVariations(value, priceCents) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw error(400, 'Variações inválidas: envie uma lista de grupos de variação.');
  if (value.length > 6) throw error(400, 'Máximo de 6 grupos de variação por produto.');
  return value.map((group) => {
    const name = clean(group?.name, 60);
    if (!name) throw error(400, 'Cada grupo de variação precisa de um nome (ex.: Tamanho).');
    const options = Array.isArray(group?.options) ? group.options : [];
    if (!options.length || options.length > 30) throw error(400, `O grupo "${name}" precisa de 1 a 30 opções.`);
    const seen = new Set();
    const normalizedOptions = options.map((option) => {
      const label = clean(option?.label, 60);
      if (!label) throw error(400, `Opção sem nome no grupo "${name}".`);
      if (seen.has(label.toLowerCase())) throw error(400, `Opção duplicada "${label}" no grupo "${name}".`);
      seen.add(label.toLowerCase());
      const delta = intCents(option?.priceDeltaCents ?? option?.price_delta_cents ?? 0);
      if (!Number.isInteger(delta)) throw error(400, `Ajuste de preço inválido na opção "${label}".`);
      if (priceCents + delta <= 0) throw error(400, `O preço final da opção "${label}" precisa ser maior que zero.`);
      const rawStock = option?.stock;
      const stock = rawStock === null || rawStock === undefined ? null : intCents(rawStock);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) throw error(400, `Estoque inválido na opção "${label}".`);
      return { label, priceDeltaCents: delta, stock };
    });
    return { name, options: normalizedOptions };
  });
}

// ===== Variações multi-grupo (tamanho+cor etc.) =====
// Seleção estruturada: [{group, label}] (tela) — também aceita o label
// composto legado "Tamanho: M · Cor: Azul" e o label simples "M".
// Preço = base + soma dos deltas (+ delta da combinação, se houver).
// Estoque: por combinação quando o produto tem variation_combinations;
// senão, o menor estoque entre as opções escolhidas (cada opção baixa).
export function parseVariationSelections(product, rawSelections, legacyLabel) {
  const variations = Array.isArray(product.variations) ? product.variations : [];
  const selections = [];
  if (Array.isArray(rawSelections)) {
    for (const entry of rawSelections) {
      const group = clean(entry?.group ?? entry?.name, 60);
      const label = clean(entry?.label ?? entry?.option, 60);
      if (group && label) selections.push({ group, label });
    }
  }
  if (!selections.length && legacyLabel) {
    const text = String(legacyLabel);
    for (const part of text.split('·')) {
      const match = part.match(/^\s*([^:]+):\s*(.+?)\s*$/);
      if (match && variations.some((g) => g.name.toLowerCase() === match[1].trim().toLowerCase())) {
        selections.push({ group: match[1].trim(), label: match[2].trim() });
      }
    }
    if (!selections.length && variations.length === 1) {
      selections.push({ group: variations[0].name, label: clean(text, 60) });
    } else if (!selections.length && variations.length > 1) {
      // Label simples antigo com vários grupos: casa a opção em cada grupo.
      for (const group of variations) {
        const option = (group.options || []).find(
          (o) => String(o.label).toLowerCase() === clean(text, 60).toLowerCase(),
        );
        if (option) selections.push({ group: group.name, label: option.label });
      }
    }
  }
  return selections;
}

export function combinationKey(selections) {
  return [...selections]
    .sort((a, b) => a.group.localeCompare(b.group))
    .map((entry) => `${entry.group}=${entry.label}`)
    .join('|');
}

export function normalizeVariationCombinations(value, variations) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw error(400, 'Combinações de variação inválidas.');
  if (value.length > 200) throw error(400, 'Máximo de 200 combinações por produto.');
  const groups = Array.isArray(variations) ? variations : [];
  return value.map((combo) => {
    const selections = parseVariationSelections({ variations: groups }, combo?.selections, null);
    if (selections.length !== groups.length) {
      throw error(400, 'Cada combinação precisa de uma opção de cada grupo de variação.');
    }
    for (const selection of selections) {
      const group = groups.find((g) => g.name.toLowerCase() === selection.group.toLowerCase());
      const option = group?.options?.find((o) => String(o.label).toLowerCase() === selection.label.toLowerCase());
      if (!option) throw error(400, `Combinação inválida: "${selection.label}" não existe em "${selection.group}".`);
      selection.group = group.name;
      selection.label = option.label;
    }
    const stock = combo?.stock === null || combo?.stock === undefined ? null : intCents(combo.stock);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) throw error(400, 'Estoque de combinação inválido.');
    const delta = intCents(combo?.priceDeltaCents ?? 0);
    if (!Number.isInteger(delta)) throw error(400, 'Ajuste de preço de combinação inválido.');
    return { key: combinationKey(selections), selections, stock, priceDeltaCents: delta };
  });
}

// Resolve a seleção completa. Retorna preço unitário, label composto,
// seleções normalizadas e estoque disponível da combinação/opções.
export function resolveVariations(product, rawSelections, legacyLabel) {
  const variations = Array.isArray(product.variations) ? product.variations : [];
  const basePrice = Number(product.price_cents ?? product.priceCents);
  if (!variations.length) {
    return {
      unitPriceCents: basePrice, variationLabel: null, variationSelections: [],
      variationStock: null, combinationKey: null,
    };
  }
  const selections = parseVariationSelections(product, rawSelections, legacyLabel);
  const normalized = [];
  let unitPriceCents = basePrice;
  let variationStock = null;
  for (const group of variations) {
    const chosen = selections.find((entry) => entry.group.toLowerCase() === group.name.toLowerCase());
    if (!chosen) {
      throw error(400, `Escolha uma opção de "${group.name}" em "${product.name}".`, 'VARIATION_REQUIRED');
    }
    const option = (group.options || []).find(
      (entry) => String(entry.label).toLowerCase() === chosen.label.toLowerCase(),
    );
    if (!option) {
      throw error(400, `Variação "${chosen.label}" não existe em "${group.name}" de "${product.name}".`, 'VARIATION_NOT_FOUND');
    }
    normalized.push({ group: group.name, label: option.label });
    unitPriceCents += Number(option.priceDeltaCents || 0);
    if (option.stock !== null && option.stock !== undefined) {
      const optionStock = Number(option.stock);
      variationStock = variationStock === null ? optionStock : Math.min(variationStock, optionStock);
    }
  }
  const key = combinationKey(normalized);
  const combinations = Array.isArray(product.variation_combinations)
    ? product.variation_combinations
    : (Array.isArray(product.variationCombinations) ? product.variationCombinations : []);
  let combo = null;
  if (combinations.length) {
    combo = combinations.find((entry) => entry.key === key
      || combinationKey(entry.selections || []) === key) || null;
    if (!combo) {
      throw error(400, `A combinação escolhida não está disponível em "${product.name}".`, 'VARIATION_NOT_FOUND');
    }
    unitPriceCents += Number(combo.priceDeltaCents || 0);
    if (combo.stock !== null && combo.stock !== undefined) variationStock = Number(combo.stock);
  }
  return {
    unitPriceCents,
    variationLabel: normalized.map((entry) => `${entry.group}: ${entry.label}`).join(' · '),
    variationSelections: normalized,
    variationStock,
    combinationKey: combo ? key : null,
  };
}

// Compat: label simples (testes/fluxos antigos).
function resolveVariation(product, variationLabel) {
  const resolved = resolveVariations(product, null, variationLabel);
  return {
    unitPriceCents: resolved.unitPriceCents,
    variationLabel: resolved.variationLabel,
    variationStock: resolved.variationStock,
    groupName: resolved.variationSelections[0]?.group || null,
  };
}

// Ajusta estoque das opções escolhidas (delta negativo = baixa).
function adjustVariationStock(variations, selectionsOrLabel, delta) {
  if (!Array.isArray(variations)) return variations;
  const selections = Array.isArray(selectionsOrLabel)
    ? selectionsOrLabel
    : parseVariationSelections({ variations }, null, selectionsOrLabel);
  if (!selections.length) return variations;
  return variations.map((group) => {
    const chosen = selections.find((entry) => entry.group.toLowerCase() === group.name.toLowerCase());
    if (!chosen) return group;
    return {
      ...group,
      options: (group.options || []).map((option) => (
        String(option.label).toLowerCase() === chosen.label.toLowerCase()
          && option.stock !== null && option.stock !== undefined
          ? { ...option, stock: Math.max(0, Number(option.stock) + delta) }
          : option
      )),
    };
  });
}

function adjustCombinationStock(combinations, key, delta) {
  if (!key || !Array.isArray(combinations)) return combinations;
  return combinations.map((combo) => (
    (combo.key === key || combinationKey(combo.selections || []) === key)
      && combo.stock !== null && combo.stock !== undefined
      ? { ...combo, stock: Math.max(0, Number(combo.stock) + delta) }
      : combo
  ));
}

// Foto: URL http(s) curta OU data URL de imagem completa (upload da tela,
// até ~2 MB). Nunca trunca: inválida/grande demais = erro claro.
export const MAX_PHOTO_DATA_URL_CHARS = 2_900_000;
export function cleanPhotoUrl(value, fieldLabel = 'Foto') {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-z0-9+/=\s]+$/i.test(text)) {
    if (text.length > MAX_PHOTO_DATA_URL_CHARS) {
      throw error(400, `${fieldLabel} passa de 2 MB. Escolha uma imagem menor.`, 'PHOTO_TOO_LARGE');
    }
    return text.replace(/\s+/g, '');
  }
  if (/^https?:\/\/[^\s<>"]+$/.test(text) && text.length <= 500) return text;
  if (/^\/[a-z0-9/_.-]+$/i.test(text) && text.length <= 500) return text;
  throw error(400, `${fieldLabel} inválida: envie uma imagem (JPG, PNG ou WebP até 2 MB) ou uma URL válida.`, 'PHOTO_INVALID');
}

async function loadStoreAddons(client, storeId) {
  const result = await client.query(
    'SELECT addon_code, enabled, config FROM public.virtual_store_addons WHERE store_id = $1',
    [storeId],
  );
  const map = {};
  for (const code of STORE_ADDON_CODES) map[code] = { enabled: false, config: {} };
  for (const row of result.rows) map[row.addon_code] = { enabled: row.enabled === true, config: row.config || {} };
  return map;
}

async function loadFeeContext(client) {
  const settings = (await client.query('SELECT * FROM public.virtual_store_settings WHERE id = 1')).rows[0]
    || { default_fee_percent: 8, min_fee_cents: 199, release_days: 7, mp_fee_percent: 4.99, min_margin_cents: 50, withdrawal_fee_cents: 0 };
  const rules = (await client.query('SELECT * FROM public.store_fee_rules WHERE active = TRUE')).rows;
  return { settings, rules };
}

async function ownerPlanId(client, ownerUserId) {
  const result = await client.query(
    `SELECT plan_id FROM public.commercial_plan_contracts
     WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
    [ownerUserId],
  ).catch(() => ({ rows: [] }));
  return result.rows[0]?.plan_id || null;
}

async function clientAddonStatus(client, userId, commercialCode) {
  const exists = await client.query("SELECT to_regclass('public.client_addons') AS reg").catch(() => ({ rows: [{ reg: null }] }));
  if (!exists.rows[0]?.reg) return null;
  const result = await client.query(
    `SELECT status FROM public.client_addons
     WHERE user_id = $1 AND addon_code = $2
       AND status IN ('pendente', 'active', 'paused', 'aguardando_autorizacao', 'suspenso', 'past_due')
     ORDER BY created_at DESC LIMIT 1`,
    [userId, commercialCode],
  ).catch(() => ({ rows: [] }));
  return result.rows[0]?.status || null;
}

// ===== Gate da loja: add-on Loja Virtual ativo OU plano que inclui =====
// Plano Business inclui catalog+orders (entitlements da Frente C); os
// demais planos precisam do add-on 'addon-loja-virtual' (R$ 79/mês) ativo
// e pago. Pausado/cancelado/inadimplente = vitrine fora, dados preservados.
export const STORE_GATE_ADDON_CODE = 'addon-loja-virtual';
export const STORE_GATE_PLAN_IDS = ['business'];

export async function storeEntitlement(client, ownerUserId) {
  const [addonStatus, planId] = await Promise.all([
    clientAddonStatus(client, ownerUserId, STORE_GATE_ADDON_CODE),
    ownerPlanId(client, ownerUserId),
  ]);
  const viaAddon = addonStatus === 'active';
  const viaPlan = STORE_GATE_PLAN_IDS.includes(planId);
  return {
    entitled: viaAddon || viaPlan,
    via: viaAddon ? 'addon' : viaPlan ? 'plano' : null,
    addonStatus,
    planId,
    commercialCode: STORE_GATE_ADDON_CODE,
  };
}

function storeGateError(entitlement) {
  const err = error(
    402,
    'A loja virtual é um add-on pago (R$ 79/mês) ou vem incluída no plano Business. Contrate para criar/abrir sua loja — seus dados ficam preservados.',
    'STORE_ADDON_REQUIRED',
  );
  err.commercialCode = STORE_GATE_ADDON_CODE;
  err.clientAddonStatus = entitlement?.addonStatus || null;
  return err;
}

// Frete grátis: fonte única = add-on 'frete-gratis' ligado + config.
// delivery_config.freeAboveCents é legado (migrado na 0067) e não manda.
export function effectiveFreeAboveCents(addons) {
  const addon = addons?.['frete-gratis'];
  if (!addon?.enabled) return null;
  const value = addon.config?.freeAboveCents;
  return value === null || value === undefined ? null : Number(value);
}

// Aviso WhatsApp da loja: grava na fila (bot ligado + número) e devolve
// se entrou. O envio automático depende do número conectado; a fila é
// visível no painel do lojista e no Admin.
async function queueStoreWhatsapp(client, store, { orderId = null, kind, message }) {
  try {
    const addons = await loadStoreAddons(client, store.id);
    const bot = addons['bot-whatsapp'];
    const phone = String(bot?.config?.phone || '').replace(/\D/g, '');
    if (!bot?.enabled || phone.length < 10) return false;
    await safeQuery(
      client,
      `INSERT INTO public.store_whatsapp_outbox(store_id, order_id, phone, message, kind)
       VALUES ($1,$2,$3,$4,$5)`,
      [store.id, orderId, phone, message, kind],
    );
    return true;
  } catch {
    return false;
  }
}

// Descongela saques quando a dívida zera (chargeback resolvido/pago).
async function maybeUnfreezeWithdrawals(client, storeId) {
  const store = (await client.query(
    'SELECT withdrawals_frozen, frozen_reason FROM public.virtual_stores WHERE id = $1',
    [storeId],
  )).rows[0];
  if (!store?.withdrawals_frozen) return false;
  if (!String(store.frozen_reason || '').includes('Contestação')) return false;
  const snapshot = await storeWalletSnapshot(client, storeId);
  if (snapshot.balances.debtCents > 0) return false;
  await client.query(
    'UPDATE public.virtual_stores SET withdrawals_frozen = FALSE, frozen_reason = NULL, updated_at = NOW() WHERE id = $1',
    [storeId],
  );
  return true;
}

// Recuperação de carrinho: carrinhos abertos há mais que o delay do
// add-on geram lembrete real (notificação in-app do comprador) uma vez.
export async function runStoreCartRecoverySweep(client, { limit = 100 } = {}) {
  const carts = (await client.query(
    `SELECT c.*, s.name AS store_name, s.slug AS store_slug,
            a.config AS addon_config, a.enabled AS addon_enabled
     FROM public.store_carts c
     JOIN public.virtual_stores s ON s.id = c.store_id
     JOIN public.virtual_store_addons a
       ON a.store_id = c.store_id AND a.addon_code = 'recuperacao-carrinho'
     WHERE c.status = 'aberto' AND a.enabled = TRUE
       AND jsonb_array_length(c.items) > 0
     ORDER BY c.updated_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }))).rows;
  let reminded = 0;
  for (const cart of carts) {
    const delayHours = Math.min(72, Math.max(1, Number(cart.addon_config?.delayHours) || 2));
    const ageMs = Date.now() - new Date(cart.updated_at).getTime();
    if (ageMs < delayHours * 60 * 60 * 1000) continue;
    // Add-on comercial precisa estar ativo/pago para o lembrete sair.
    const owner = (await client.query(
      'SELECT owner_user_id FROM public.virtual_stores WHERE id = $1', [cart.store_id],
    )).rows[0];
    const status = owner
      ? await clientAddonStatus(client, owner.owner_user_id, STORE_ADDON_COMMERCIAL_CODES['recuperacao-carrinho'])
      : null;
    if (status !== 'active') continue;
    await safeQuery(
      client,
      `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'info')`,
      [
        cart.user_id, 'Seu carrinho está esperando',
        `Você deixou itens no carrinho da loja ${cart.store_name} (${formatBrl(cart.subtotal_cents)}). Finalize quando quiser: /loja-virtual/${cart.store_slug}/carrinho`,
      ],
    );
    await client.query(
      "UPDATE public.store_carts SET status = 'lembrado', reminded_at = NOW(), updated_at = NOW() WHERE id = $1",
      [cart.id],
    );
    reminded += 1;
  }
  return { checked: carts.length, reminded };
}

// Query auxiliar que nunca derruba a transação principal: usa SAVEPOINT,
// então uma falha aqui (ex.: tabela auxiliar ausente) não aborta o
// pagamento nem o cancelamento em andamento.
async function safeQuery(client, sql, params) {
  // SAVEPOINT só existe dentro de transação; fora dela, roda direto.
  let inTransaction = true;
  try {
    await client.query('SAVEPOINT loja_virtual_aux');
  } catch {
    inTransaction = false;
  }
  try {
    const result = await client.query(sql, params);
    if (inTransaction) await client.query('RELEASE SAVEPOINT loja_virtual_aux').catch(() => undefined);
    return result;
  } catch (cause) {
    if (inTransaction) {
      await client.query('ROLLBACK TO SAVEPOINT loja_virtual_aux').catch(() => undefined);
      await client.query('RELEASE SAVEPOINT loja_virtual_aux').catch(() => undefined);
    }
    console.error('[LojaVirtual Aux]', cause.message || cause);
    return { rows: [] };
  }
}

async function insertWalletEntry(client, entry) {
  await client.query(
    `INSERT INTO public.store_wallet_entries
       (store_id, owner_user_id, order_id, withdrawal_id, type, amount_cents, status, release_at, description, metadata, provider, external_ref, psp_fee_cents)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      entry.store_id, entry.owner_user_id, entry.order_id || null, entry.withdrawal_id || null,
      entry.type, entry.amount_cents, entry.status, entry.release_at || null,
      entry.description || '', JSON.stringify(entry.metadata || {}),
      entry.provider || null, entry.external_ref || null, intCents(entry.psp_fee_cents) || 0,
    ],
  );
}

function formatBrl(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ===== Carteira MP: snapshot de saldos =====

async function storeWalletSnapshot(client, storeId) {
  const [allEntries, withdrawals] = await Promise.all([
    client.query('SELECT amount_cents, status, release_at, provider, type FROM public.store_wallet_entries WHERE store_id = $1', [storeId]),
    client.query('SELECT amount_cents, status, provider FROM public.store_withdrawals WHERE store_id = $1', [storeId]),
  ]);
  return {
    entries: allEntries.rows,
    withdrawals: withdrawals.rows,
    balances: walletBalances(allEntries.rows, withdrawals.rows),
    mirrorCents: mpMirrorBalanceCents(allEntries.rows),
  };
}

// Devolve o estoque de um pedido pago que foi cancelado/estornado.
async function restoreOrderStock(client, order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const byProduct = new Map();
  for (const item of items) {
    if (!item.productId) continue;
    const current = byProduct.get(item.productId) || { qty: 0, variations: [], combinations: [] };
    current.qty += Number(item.qty || 0);
    const selections = Array.isArray(item.variationSelections) && item.variationSelections.length
      ? item.variationSelections
      : (item.variationLabel ? item.variationLabel : null);
    if (selections) current.variations.push({ selections, qty: Number(item.qty || 0) });
    if (item.combinationKey) current.combinations.push({ key: item.combinationKey, qty: Number(item.qty || 0) });
    byProduct.set(item.productId, current);
  }
  for (const [productId, aggregate] of byProduct) {
    const product = (await client.query(
      'SELECT variations, variation_combinations FROM public.store_products WHERE id = $1 FOR UPDATE',
      [productId],
    )).rows[0];
    if (!product) continue;
    let variations = Array.isArray(product.variations) ? product.variations : [];
    for (const variation of aggregate.variations) {
      variations = adjustVariationStock(variations, variation.selections, variation.qty);
    }
    let combinations = Array.isArray(product.variation_combinations) ? product.variation_combinations : [];
    for (const combo of aggregate.combinations) {
      combinations = adjustCombinationStock(combinations, combo.key, combo.qty);
    }
    await client.query(
      'UPDATE public.store_products SET stock = stock + $2, variations = $3, variation_combinations = $4, updated_at = NOW() WHERE id = $1',
      [productId, aggregate.qty, JSON.stringify(variations), JSON.stringify(combinations)],
    );
  }
}

// Cupom: uso conta na confirmação do pagamento; estorno/cancelamento
// de pedido pago devolve o uso.
async function adjustCouponUsage(client, order, delta) {
  if (!order.coupon_code) return;
  await safeQuery(
    client,
    `UPDATE public.store_coupons
     SET used_count = GREATEST(0, used_count + $3), updated_at = NOW()
     WHERE store_id = $1 AND code = $2`,
    [order.store_id, order.coupon_code, delta],
  );
}

// Estorna o ledger de um pedido pago: antecipa a liberação dos lançamentos
// originais pendentes e grava o reverso (líquido zero, incl. taxa PSP).
async function reverseOrderLedger(client, order, { provider, externalRef } = {}) {
  const entries = (await client.query(
    "SELECT * FROM public.store_wallet_entries WHERE order_id = $1 AND type IN ('venda', 'taxa', 'taxa_psp') ORDER BY created_at",
    [order.id],
  )).rows;
  if (!entries.length) return false;
  const alreadyReversed = (await client.query(
    "SELECT 1 FROM public.store_wallet_entries WHERE order_id = $1 AND type IN ('estorno', 'chargeback') LIMIT 1",
    [order.id],
  )).rows[0];
  if (alreadyReversed) return false;
  await client.query(
    "UPDATE public.store_wallet_entries SET release_at = NOW() WHERE order_id = $1 AND status = 'pendente' AND release_at > NOW()",
    [order.id],
  );
  const reversal = buildReversalEntries(entries, { provider: provider || order.psp_provider || null, externalRef });
  for (const entry of reversal) {
    await insertWalletEntry(client, {
      ...entry,
      store_id: order.store_id,
      owner_user_id: entry.owner_user_id || order.owner_user_id,
    });
  }
  return true;
}

// Chargeback/MED confirmado pelo PSP: desfaz a venda no espelho com
// lançamentos de contestação (saldo pode ficar negativo = dívida) e
// congela os saques da loja até a dívida zerar.
async function applyChargebackMirror(client, order, { provider, externalRef } = {}) {
  const entries = (await client.query(
    "SELECT * FROM public.store_wallet_entries WHERE order_id = $1 AND type IN ('venda', 'taxa', 'taxa_psp') ORDER BY created_at",
    [order.id],
  )).rows;
  if (!entries.length) return false;
  const already = (await client.query(
    "SELECT 1 FROM public.store_wallet_entries WHERE order_id = $1 AND type = 'chargeback' LIMIT 1",
    [order.id],
  )).rows[0];
  if (already) return false;
  await client.query(
    "UPDATE public.store_wallet_entries SET release_at = NOW() WHERE order_id = $1 AND status = 'pendente' AND release_at > NOW()",
    [order.id],
  );
  const chargeback = buildChargebackEntries(entries, { provider: provider || order.psp_provider || null, externalRef });
  for (const entry of chargeback) {
    await insertWalletEntry(client, {
      ...entry,
      store_id: order.store_id,
      owner_user_id: entry.owner_user_id || order.owner_user_id,
    });
  }
  await client.query(
    `UPDATE public.virtual_store_orders
     SET payment_status = 'estornado', psp_status = 'chargeback',
         status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
     WHERE id = $1`,
    [order.id, JSON.stringify([historyEntry('chargeback', 'psp', { provider: provider || order.psp_provider || null })])],
  );
  await client.query(
    `UPDATE public.virtual_stores SET withdrawals_frozen = TRUE,
       frozen_reason = 'Contestação (chargeback/MED) em aberto: saques congelados até o saldo voltar a ficar positivo.',
       updated_at = NOW()
     WHERE id = $1`,
    [order.store_id],
  );
  await restoreOrderStock(client, order);
  await adjustCouponUsage(client, order, -1);
  await safeQuery(
    client,
    `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1, $2, $3, 'payment')`,
    [
      order.owner_user_id, 'Contestação de pagamento',
      `O pedido ${order.public_code} sofreu uma contestação (chargeback/MED). O valor foi debitado da sua carteira e os saques ficam congelados até o saldo voltar a ficar positivo. Envie o comprovante de entrega pelo painel do pedido.`,
    ],
  );
  return true;
}

// Disputa vencida: restaura a venda no espelho e descongela se a dívida
// tiver zerado.
async function applyChargebackReversalMirror(client, order, { provider, externalRef } = {}) {
  const entries = (await client.query(
    'SELECT * FROM public.store_wallet_entries WHERE order_id = $1 ORDER BY created_at',
    [order.id],
  )).rows;
  if (!entries.some((entry) => entry.type === 'chargeback')) return false;
  if (entries.some((entry) => entry.type === 'chargeback_reversao')) return false;
  const reversal = buildChargebackReversalEntries(entries, { provider: provider || order.psp_provider || null, externalRef });
  for (const entry of reversal) {
    await insertWalletEntry(client, {
      ...entry,
      store_id: order.store_id,
      owner_user_id: entry.owner_user_id || order.owner_user_id,
    });
  }
  await client.query(
    `UPDATE public.virtual_store_orders
     SET payment_status = 'pago', psp_status = 'chargeback_revertido',
         status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
     WHERE id = $1`,
    [order.id, JSON.stringify([historyEntry('chargeback_revertido', 'psp', {})])],
  );
  await maybeUnfreezeWithdrawals(client, order.store_id).catch(() => false);
  await safeQuery(
    client,
    `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'payment')`,
    [order.owner_user_id, 'Contestação vencida',
      `A contestação do pedido ${order.public_code} foi revertida e o valor voltou para a sua carteira.`],
  );
  return true;
}

// Tenta o estorno no Mercado Pago; sem pagamento/configuração, marca manual.
async function attemptMpRefund(deps, commercialOrder) {
  const paymentId = commercialOrder?.provider_payment_id;
  if (!paymentId || typeof deps?.mercadoPagoConfig !== 'function' || typeof deps?.fetchWithTimeout !== 'function') {
    return { refunded: false, refundManual: true, reason: 'sem_pagamento_mp' };
  }
  const config = deps.mercadoPagoConfig();
  if (!config?.configured) return { refunded: false, refundManual: true, reason: 'mp_nao_configurado' };
  try {
    const response = await deps.fetchWithTimeout(
      `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `loja-virtual-refund-${commercialOrder.id}`,
        },
        body: JSON.stringify({}),
      },
    );
    if (response.ok) return { refunded: true, refundManual: false };
    console.error('[LojaVirtual Refund]', response.status);
    return { refunded: false, refundManual: true, reason: `mp_http_${response.status}` };
  } catch (cause) {
    console.error('[LojaVirtual Refund Error]', cause.message || cause);
    return { refunded: false, refundManual: true, reason: 'mp_erro_rede' };
  }
}

// Cancela um pedido (comprador ou lojista). Deve rodar dentro de transação
// quando deps é null; com deps, o estorno MP acontece fora da transação e
// o resultado é gravado em seguida (ver handlers).
async function applyOrderCancellation(client, order, { by, refundInfo }) {
  const wasPaid = order.payment_status === 'pago';
  if (wasPaid) {
    await reverseOrderLedger(client, order);
    await restoreOrderStock(client, order);
    await adjustCouponUsage(client, order, -1);
  }
  const history = historyEntry('cancelado', by, {
    paymentStatus: wasPaid ? 'estornado' : 'falhou',
    ...(refundInfo ? { refundManual: refundInfo.refundManual === true, refunded: refundInfo.refunded === true } : {}),
  });
  await client.query(
    `UPDATE public.virtual_store_orders
     SET status = 'cancelado', payment_status = $2,
         refund_manual = CASE WHEN $4 THEN TRUE ELSE refund_manual END,
         status_history = COALESCE(status_history, '[]'::jsonb) || $3::jsonb, updated_at = NOW()
     WHERE id = $1`,
    [order.id, wasPaid ? 'estornado' : 'falhou', JSON.stringify([history]),
      wasPaid && refundInfo?.refundManual === true],
  );
  if (order.commercial_order_id) {
    await client.query(
      `UPDATE public.commercial_orders SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND status IN ('pending', 'payment_pending')`,
      [order.commercial_order_id],
    );
    if (!wasPaid) {
      await safeQuery(
        client,
        "UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1 AND status = 'pending'",
        [order.commercial_order_id],
      );
    }
  }
  return { wasPaid };
}

// ===== Confirmação de pagamento (webhook / reconciliação) =====

// Idempotente. NÃO abre transação: no webhook roda dentro da transação de
// processOrderPayment; na reconciliação, o endpoint envolve em BEGIN/COMMIT.
export async function confirmVirtualStoreOrderPayment(client, { commercialOrderId, paymentId, psp } = {}) {
  await ensureLojaVirtualSchema(client);
  if (!commercialOrderId) return { ok: false, reason: 'missing_commercial_order' };
  const order = (await client.query(
    `SELECT o.*, s.owner_user_id, s.business_type, s.name AS store_name, s.payout_hold_days
     FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
     WHERE o.commercial_order_id = $1 FOR UPDATE OF o`,
    [commercialOrderId],
  )).rows[0];
  if (!order) return { ok: false, reason: 'not_found' };
  if (order.payment_status === 'pago') return { ok: true, already_processed: true, orderId: order.id };
  if (order.status === 'cancelado') return { ok: false, reason: 'cancelled', orderId: order.id };

  // Revalida estoque na confirmação (a baixa acontece só agora).
  const items = Array.isArray(order.items) ? order.items : [];
  const byProduct = new Map();
  for (const item of items) {
    const aggregate = byProduct.get(item.productId) || { qty: 0, variations: [] };
    aggregate.qty += Number(item.qty || 0);
    if (item.variationLabel || item.variationSelections?.length) {
      aggregate.variations.push({
        selections: item.variationSelections?.length ? item.variationSelections : null,
        label: item.variationLabel || null,
        qty: Number(item.qty || 0),
      });
    }
    byProduct.set(item.productId, aggregate);
  }
  const products = new Map();
  for (const [productId, aggregate] of byProduct) {
    const product = (await client.query('SELECT * FROM public.store_products WHERE id = $1 FOR UPDATE', [productId])).rows[0];
    let shortage = !product || Number(product.stock) < aggregate.qty;
    if (product && !shortage) {
      for (const variation of aggregate.variations) {
        const resolved = (() => {
          try { return resolveVariations(product, variation.selections, variation.label); } catch { return null; }
        })();
        if (!resolved || (resolved.variationStock !== null && resolved.variationStock < variation.qty)) shortage = true;
      }
    }
    if (shortage) {
      await client.query(
        `UPDATE public.virtual_store_orders
         SET status = 'cancelado', payment_status = 'falhou', refund_manual = TRUE,
             status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
         WHERE id = $1`,
        [order.id, JSON.stringify([historyEntry('cancelado', 'sistema', { reason: 'estoque_insuficiente', refundManual: true, paymentId: paymentId || null })])],
      );
      return { ok: false, reason: 'stock', orderId: order.id };
    }
    products.set(productId, product);
  }

  // Baixa de estoque (produto + variação).
  for (const [productId, aggregate] of byProduct) {
    const product = products.get(productId);
    let variations = Array.isArray(product.variations) ? product.variations : [];
    let combinations = Array.isArray(product.variation_combinations) ? product.variation_combinations : [];
    for (const variation of aggregate.variations) {
      variations = adjustVariationStock(variations, variation.selections || variation.label, -variation.qty);
      const resolved = (() => {
        try { return resolveVariations(product, variation.selections, variation.label); } catch { return null; }
      })();
      if (resolved?.combinationKey) {
        combinations = adjustCombinationStock(combinations, resolved.combinationKey, -variation.qty);
      }
    }
    await client.query(
      'UPDATE public.store_products SET stock = stock - $2, variations = $3, variation_combinations = $4, updated_at = NOW() WHERE id = $1',
      [productId, aggregate.qty, JSON.stringify(variations), JSON.stringify(combinations)],
    );
  }

  const paidAt = new Date();
  const { settings, rules } = await loadFeeContext(client);
  const planId = await ownerPlanId(client, order.owner_user_id);
  const fee = resolveStoreFee({
    grossCents: Number(order.total_cents),
    settings,
    rules,
    planId,
    businessType: order.business_type,
  });

  // Carteira MP: o split usa a taxa real do Mercado Pago (fee_details
  // do webhook) e a liberação é a retenção configurada (D+7 padrão,
  // por loja ou regra), nunca antes da liberação do próprio MP.
  // Pedidos legados (sem payment_method) mantêm o caminho anterior.
  const isMp = Boolean(psp) || order.payment_method === 'mercadopago';
  let split = null;
  let releasedAt;
  let entries;
  if (isMp) {
    const realMpFee = psp?.mpFeeCents !== undefined && psp?.mpFeeCents !== null
      ? intCents(psp.mpFeeCents)
      : mpFeeEstimateCents(Number(order.total_cents), settings.mp_fee_percent ?? 4.99);
    split = computeSplit({
      grossCents: Number(order.total_cents),
      fee,
      mpFeeCents: realMpFee,
      minMarginCents: settings.min_margin_cents ?? 50,
    });
    const holdDays = order.payout_hold_days !== null && order.payout_hold_days !== undefined
      ? Number(order.payout_hold_days)
      : fee.releaseDays;
    releasedAt = new Date(paidAt.getTime() + holdDays * 24 * 60 * 60 * 1000);
    const mpRelease = psp?.moneyReleaseDate || order.money_release_date;
    if (mpRelease && new Date(mpRelease).getTime() > releasedAt.getTime()) {
      releasedAt = new Date(mpRelease);
    }
    entries = buildMpPaymentEntries({
      order: { ...order, paymentId: paymentId || null },
      split,
      paidAt,
      releaseAt: releasedAt,
      externalRef: psp?.externalRef || paymentId || null,
    });
    await client.query(
      `UPDATE public.virtual_store_orders
       SET psp_fee_cents = $2, psp_net_cents = $3, psp_status = 'confirmado', psp_provider = 'mercadopago',
           psp_payment_id = COALESCE($4, psp_payment_id), money_release_date = $5, updated_at = NOW()
       WHERE id = $1`,
      [order.id, split.mpFeeCents, split.merchantNetCents, paymentId ? String(paymentId) : null, releasedAt.toISOString()],
    );
  } else {
    releasedAt = new Date(paidAt.getTime() + fee.releaseDays * 24 * 60 * 60 * 1000);
    entries = buildPaymentEntries({
      order: { ...order, paymentId: paymentId || null },
      fee,
      paidAt,
    });
  }

  await client.query(
    `UPDATE public.virtual_store_orders
     SET status = 'recebido', payment_status = 'pago', paid_at = $2,
         fee_percent = $3, fee_cents = $4, net_cents = $5, released_at = $6,
         status_history = COALESCE(status_history, '[]'::jsonb) || $7::jsonb, updated_at = NOW()
     WHERE id = $1`,
    [
      order.id, paidAt.toISOString(), fee.feePercent, fee.feeCents,
      split ? split.merchantNetCents : fee.netCents, releasedAt.toISOString(),
      JSON.stringify([historyEntry('recebido', 'pagamento', { paymentId: paymentId || null, provider: isMp ? 'mercadopago' : null })]),
    ],
  );

  for (const entry of entries) await insertWalletEntry(client, entry);

  await client.query(
    `UPDATE public.commercial_orders
     SET status = 'paid', provider_payment_id = COALESCE($2, provider_payment_id),
         paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
     WHERE id = $1`,
    [commercialOrderId, paymentId ? String(paymentId) : null],
  );
  await safeQuery(
    client,
    `UPDATE public.invoices SET status = 'paid', paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
     WHERE order_id = $1 AND status = 'pending'`,
    [commercialOrderId],
  );

  await adjustCouponUsage(client, order, 1);
  await safeQuery(
    client,
    `UPDATE public.store_carts SET status = 'convertido', updated_at = NOW()
     WHERE user_id = $1 AND store_id = $2 AND status IN ('aberto', 'lembrado')`,
    [order.buyer_user_id, order.store_id],
  );
  await queueStoreWhatsapp(client, { id: order.store_id }, {
    orderId: order.id, kind: 'novo_pedido',
    message: `Novo pedido pago na sua loja: ${order.public_code} (${formatBrl(order.total_cents)}). Prepare a separação no painel Minha loja.`,
  });
  await maybeUnfreezeWithdrawals(client, order.store_id).catch(() => false);
  await safeQuery(
    client,
    `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1, $2, $3, 'payment'), ($4, $5, $6, 'payment')`,
    [
      order.owner_user_id, 'Nova venda na sua loja',
      `Pagamento confirmado do pedido ${order.public_code} (${order.store_name}). Prepare a separação no painel da loja.`,
      order.buyer_user_id, 'Pedido confirmado',
      `Pagamento confirmado! Seu pedido ${order.public_code} foi recebido pela loja ${order.store_name}.`,
    ],
  );

  return {
    ok: true, orderId: order.id, feeCents: fee.feeCents,
    netCents: split ? split.merchantNetCents : fee.netCents,
    feePercent: fee.feePercent, releaseDays: fee.releaseDays,
    pspFeeCents: split?.mpFeeCents ?? 0,
    guardOk: split ? split.guardOk : true,
  };
}

// ===== Webhooks PSP =====

// Atualização de pagamento MP vinda do webhook principal do servidor,
// com o providerData já validado por assinatura. Roda dentro da
// transação de processOrderPayment. Trata aprovado (credita o espelho
// com a taxa MP real), estornado e chargeback; os demais status só
// registram o psp_status.
export async function handleVirtualStoreMpPaymentUpdate(client, { commercialOrderId, providerData, paymentId } = {}) {
  await ensureLojaVirtualSchema(client);
  const order = (await client.query(
    `SELECT o.*, s.owner_user_id, s.payout_hold_days
     FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
     WHERE o.commercial_order_id = $1 FOR UPDATE OF o`,
    [commercialOrderId],
  )).rows[0];
  if (!order) return { ok: false, reason: 'not_found' };
  const parsed = parseMpPaymentFees(providerData);
  const status = parsed.status;

  if (status === 'approved') {
    // Disputa vencida: o MP reaprova o pagamento após o chargeback.
    if (order.psp_status === 'chargeback') {
      const reversed = await applyChargebackReversalMirror(client, order, {
        provider: 'mercadopago', externalRef: String(paymentId || ''),
      });
      if (reversed) await adjustCouponUsage(client, order, 1);
      return { ok: true, orderId: order.id, chargebackReversed: reversed };
    }
    if (order.payment_status === 'pago') return { ok: true, already_processed: true, orderId: order.id };
    return confirmVirtualStoreOrderPayment(client, {
      commercialOrderId,
      paymentId: paymentId || providerData?.id,
      psp: {
        mpFeeCents: parsed.mpFeeCents,
        moneyReleaseDate: parsed.moneyReleaseDate,
        externalRef: String(paymentId || providerData?.id || ''),
      },
    });
  }
  if (status === 'refunded') {
    if (order.payment_status !== 'pago') return { ok: true, already_processed: true, orderId: order.id };
    await reverseOrderLedger(client, order, { provider: 'mercadopago', externalRef: String(paymentId || '') });
    await restoreOrderStock(client, order);
    await adjustCouponUsage(client, order, -1);
    await client.query(
      `UPDATE public.virtual_store_orders
       SET status = 'cancelado', payment_status = 'estornado', psp_status = 'estornado',
           refund_manual = FALSE,
           status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [order.id, JSON.stringify([historyEntry('cancelado', 'psp', { reason: 'estorno_mp' })])],
    );
    await safeQuery(
      client,
      `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'payment'), ($4,$5,$6,'payment')`,
      [
        order.owner_user_id, 'Venda estornada',
        `O pedido ${order.public_code} foi estornado pelo Mercado Pago e o valor saiu da sua carteira.`,
        order.buyer_user_id, 'Pedido estornado',
        `O pagamento do pedido ${order.public_code} foi estornado. O valor volta para a forma de pagamento original.`,
      ],
    );
    return { ok: true, orderId: order.id, refunded: true };
  }
  if (status === 'partially_refunded') {
    // Estorno parcial não reverte o ledger sozinho (valor parcial exige
    // conferência): marca para o Admin resolver na fila de estornos.
    await client.query(
      `UPDATE public.virtual_store_orders
       SET psp_status = 'estorno_parcial', refund_manual = TRUE,
           status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [order.id, JSON.stringify([historyEntry('estorno_parcial', 'psp', { paymentId: paymentId || null })])],
    );
    return { ok: true, orderId: order.id, partiallyRefunded: true };
  }
  if (status === 'charged_back') {
    const applied = await applyChargebackMirror(client, order, { provider: 'mercadopago', externalRef: String(paymentId || '') });
    return { ok: true, orderId: order.id, chargeback: applied };
  }
  if (status === 'approved' || status === 'authorized') return { ok: true, orderId: order.id };
  await client.query(
    'UPDATE public.virtual_store_orders SET psp_status = $2, updated_at = NOW() WHERE id = $1',
    [order.id, status || null],
  );
  return { ok: true, orderId: order.id, pspStatus: status };
}

// Resolve itens do carrinho/pedido: produto, variações multi-grupo,
// estoque por combinação e totais com cupom/frete da fonte única.
// Usado pelo quote (carrinho mostra desconto antes de fechar) e pelo
// pedido — o que a tela promete é o que o servidor cobra.
async function resolveCartTotals(client, store, { rawItems, couponCode, deliveryMode }) {
  const deliveryConfig = normalizeDeliveryConfig(store.delivery_config || {});
  const productIds = [...new Set(rawItems.map((item) => String(item.productId || '')).filter(isUuid))];
  if (productIds.length !== new Set(rawItems.map((item) => String(item.productId || ''))).size) {
    throw error(400, 'Um dos itens do pedido é inválido.');
  }
  const productRows = (await client.query(
    'SELECT * FROM public.store_products WHERE store_id = $1 AND id = ANY($2::uuid[]) AND active = TRUE',
    [store.id, productIds],
  )).rows;
  const productById = new Map(productRows.map((row) => [row.id, row]));
  const orderItems = [];
  const stockDemand = new Map();
  for (const raw of rawItems) {
    const product = productById.get(String(raw.productId));
    if (!product) {
      const err = error(404, 'Um dos produtos não está mais disponível nesta loja.', 'PRODUCT_UNAVAILABLE');
      throw err;
    }
    const qty = intCents(raw.qty ?? raw.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      throw error(400, `Quantidade inválida para "${product.name}".`);
    }
    const resolved = resolveVariations(product, raw.variationSelections, raw.variationLabel);
    const demand = stockDemand.get(product.id) || { total: 0, variations: new Map() };
    demand.total += qty;
    if (resolved.variationLabel) {
      demand.variations.set(resolved.variationLabel, (demand.variations.get(resolved.variationLabel) || 0) + qty);
      if (resolved.variationStock !== null
        && demand.variations.get(resolved.variationLabel) > resolved.variationStock) {
        const err = error(
          409,
          `Estoque insuficiente de "${product.name}" (${resolved.variationLabel}).`,
          'INSUFFICIENT_STOCK',
        );
        err.productId = product.id;
        err.variationLabel = resolved.variationLabel;
        throw err;
      }
    }
    if (demand.total > Number(product.stock)) {
      const err = error(409, `Estoque insuficiente de "${product.name}".`, 'INSUFFICIENT_STOCK');
      err.productId = product.id;
      throw err;
    }
    stockDemand.set(product.id, demand);
    orderItems.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      variationLabel: resolved.variationLabel,
      variationSelections: resolved.variationSelections,
      combinationKey: resolved.combinationKey,
      unitPriceCents: resolved.unitPriceCents,
      qty,
      photoUrl: product.photo_url || '',
      lineTotalCents: resolved.unitPriceCents * qty,
    });
  }
  const addons = await loadStoreAddons(client, store.id);
  let coupon = null;
  if (couponCode) {
    if (!addons.cupons?.enabled) {
      throw error(400, 'Esta loja não aceita cupons no momento.', 'COUPONS_DISABLED');
    }
    coupon = (await client.query(
      'SELECT * FROM public.store_coupons WHERE store_id = $1 AND code = $2',
      [store.id, couponCode],
    )).rows[0] || null;
    if (!coupon) throw error(400, 'Cupom não encontrado nesta loja.', 'COUPON_NOT_FOUND');
  }
  const totals = computeStoreOrderTotals({
    items: orderItems,
    deliveryFeeCents: deliveryConfig.deliveryFeeCents,
    coupon,
    freeAboveCents: effectiveFreeAboveCents(addons),
    deliveryMode,
  });
  return { orderItems, totals, coupon, addons, deliveryConfig };
}

// ===== Handler HTTP =====

async function requireProfile(deps, req, client, res) {
  const profile = await deps.getSessionProfile(req, client);
  if (!profile) {
    deps.json(res, 401, { error: 'Autenticação necessária.', code: 'AUTH_REQUIRED' });
    return null;
  }
  return profile;
}

async function requireAdmin(deps, req, client, res) {
  const profile = await deps.getSessionProfile(req, client);
  if (profile?.role !== 'admin') {
    deps.json(res, profile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
    return null;
  }
  return profile;
}

async function loadOwnStore(client, ownerUserId) {
  return (await client.query(
    'SELECT * FROM public.virtual_stores WHERE owner_user_id = $1 ORDER BY created_at LIMIT 1',
    [ownerUserId],
  )).rows[0] || null;
}

async function uniqueSlug(client, table, column, base, extraWhere = '', extraParams = []) {
  const root = slugify(base) || 'loja';
  let candidate = root;
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const found = await client.query(
      `SELECT 1 FROM public.${table} WHERE ${column} = $1 ${extraWhere} LIMIT 1`,
      [candidate, ...extraParams],
    );
    if (!found.rows[0]) return candidate;
    candidate = `${root}-${suffix}`;
  }
  return `${root}-${randomUUID().slice(0, 6)}`;
}

function normalizeDeliveryConfig(value, current = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const fee = intCents(source.deliveryFeeCents ?? current.deliveryFeeCents ?? 0);
  if (!Number.isInteger(fee) || fee < 0) throw error(400, 'Taxa de entrega inválida.');
  const freeAboveRaw = source.freeAboveCents === undefined ? (current.freeAboveCents ?? null) : source.freeAboveCents;
  const freeAbove = freeAboveRaw === null ? null : intCents(freeAboveRaw);
  if (freeAbove !== null && (!Number.isInteger(freeAbove) || freeAbove < 0)) throw error(400, 'Valor de frete grátis inválido.');
  return {
    deliveryFeeCents: fee,
    freeAboveCents: freeAbove,
    pickupEnabled: source.pickupEnabled === undefined ? current.pickupEnabled !== false : source.pickupEnabled === true,
    hours: clean(source.hours ?? current.hours ?? '', 120),
  };
}

function validateDeliveryAddress(address) {
  const source = address && typeof address === 'object' ? address : {};
  const street = clean(source.street || source.rua || source.address || '', 160);
  const city = clean(source.city || source.cidade || '', 80);
  const number = clean(source.number || source.numero || '', 20);
  const district = clean(source.district || source.bairro || '', 80);
  const state = clean(source.state || source.uf || '', 2).toUpperCase();
  const zip = clean(source.zip || source.cep || '', 12);
  const complement = clean(source.complement || source.complemento || '', 80);
  const missing = [];
  if (!street) missing.push('rua');
  if (!number) missing.push('número');
  if (!district) missing.push('bairro');
  if (!city) missing.push('cidade');
  if (!state) missing.push('UF');
  if (missing.length) throw error(400, `Endereço de entrega incompleto: informe ${missing.join(', ')}.`);
  return { street, number, district, city, state, zip, cep: zip, complement };
}

export async function handleLojaVirtualApi(req, res, url, deps) {
  const { dbClient, json, readJson } = deps;
  const client = dbClient();
  await client.connect();
  try {
    await ensureLojaVirtualSchema(client);
    const pathname = url.pathname;
    const isAdmin = pathname.startsWith('/api/admin/loja-virtual');
    if (!isAdmin && !publicLimiter.allow(`loja-virtual:${requestIp(req)}`, pathname === '/api/loja-virtual/orders' ? 20 : 120)) {
      return json(res, 429, { error: 'Muitas tentativas. Aguarde um minuto e tente novamente.', code: 'RATE_LIMITED' });
    }

    // ---------- Rotas públicas ----------
    if (pathname === '/api/loja-virtual/types' && req.method === 'GET') {
      const result = await client.query(
        'SELECT slug, label, icon_name, sort_order FROM public.virtual_store_types WHERE active = TRUE ORDER BY sort_order, label',
      );
      return json(res, 200, { types: result.rows.map((row) => ({ slug: row.slug, label: row.label, iconName: row.icon_name, sortOrder: row.sort_order })) });
    }

    if (pathname === '/api/loja-virtual/templates' && req.method === 'GET') {
      const type = clean(url.searchParams.get('type'), 80);
      const result = await client.query(
        `SELECT id, slug, business_type, name, description, palette, card_layout, icon_set, hero_style, cover_photo_url, sort_order
         FROM public.virtual_store_templates WHERE active = TRUE ${type ? 'AND business_type = $1' : ''}
         ORDER BY business_type, sort_order, name`,
        type ? [type] : [],
      );
      return json(res, 200, {
        templates: result.rows.map((row) => ({
          id: row.id, slug: row.slug, businessType: row.business_type, name: row.name,
          description: row.description, palette: row.palette || {}, cardLayout: row.card_layout,
          iconSet: row.icon_set, heroStyle: row.hero_style, coverPhotoUrl: row.cover_photo_url || '',
          sortOrder: row.sort_order,
        })),
      });
    }

    const publicProductMatch = pathname.match(/^\/api\/loja-virtual\/stores\/([a-z0-9-]+)\/products\/([a-z0-9-]+)$/);
    if (publicProductMatch && req.method === 'GET') {
      const result = await client.query(
        `SELECT p.*, s.owner_user_id AS store_owner_user_id, s.is_demo AS store_is_demo
         FROM public.store_products p
         JOIN public.virtual_stores s ON s.id = p.store_id
         WHERE s.slug = $1 AND p.slug = $2 AND p.active = TRUE AND s.status = 'active'`,
        [publicProductMatch[1], publicProductMatch[2]],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Produto não encontrado.' });
      if (!result.rows[0].store_is_demo) {
        const entitlement = await storeEntitlement(client, result.rows[0].store_owner_user_id);
        if (!entitlement.entitled) return json(res, 404, { error: 'Produto não encontrado.' });
      }
      return json(res, 200, { product: serializeProduct(result.rows[0]) });
    }

    const publicStoreMatch = pathname.match(/^\/api\/loja-virtual\/stores\/([a-z0-9-]+)$/);
    if (publicStoreMatch && req.method === 'GET') {
      const store = (await client.query(
        "SELECT * FROM public.virtual_stores WHERE slug = $1 AND status = 'active'",
        [publicStoreMatch[1]],
      )).rows[0];
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      if (!store.is_demo) {
        const entitlement = await storeEntitlement(client, store.owner_user_id);
        if (!entitlement.entitled) {
          return json(res, 404, { error: 'Loja não encontrada.', code: 'STORE_SUSPENDED' });
        }
      }
      const storeAddons = await loadStoreAddons(client, store.id);
      const [categories, products, template] = await Promise.all([
        client.query('SELECT * FROM public.store_categories WHERE store_id = $1 AND active = TRUE ORDER BY sort_order, name', [store.id]),
        client.query('SELECT * FROM public.store_products WHERE store_id = $1 AND active = TRUE ORDER BY sort_order, name', [store.id]),
        store.template_slug
          ? client.query('SELECT slug, name, palette, card_layout, icon_set, hero_style, cover_photo_url FROM public.virtual_store_templates WHERE slug = $1', [store.template_slug])
          : Promise.resolve({ rows: [] }),
      ]);
      const publicStore = serializeStore(store);
      // Fonte única do frete grátis: o que a tela promete é o que o
      // servidor cobra (add-on ligado + valor; senão, sem promessa).
      publicStore.deliveryConfig = {
        ...normalizeDeliveryConfig(store.delivery_config || {}),
        freeAboveCents: effectiveFreeAboveCents(storeAddons),
      };
      return json(res, 200, {
        store: publicStore,
        addons: {
          couponsEnabled: storeAddons.cupons?.enabled === true,
          freeAboveCents: effectiveFreeAboveCents(storeAddons),
          whatsappPhone: storeAddons['bot-whatsapp']?.enabled
            ? String(storeAddons['bot-whatsapp'].config?.phone || '') : '',
        },
        template: template.rows[0] ? {
          slug: template.rows[0].slug, name: template.rows[0].name, palette: template.rows[0].palette || {},
          cardLayout: template.rows[0].card_layout, iconSet: template.rows[0].icon_set,
          heroStyle: template.rows[0].hero_style, coverPhotoUrl: template.rows[0].cover_photo_url || '',
        } : null,
        categories: categories.rows.map(serializeCategory),
        products: products.rows.map((row) => serializeProduct(row)),
      });
    }

    // Quote do carrinho: valida cupom/estoque/variações e devolve os
    // totais reais (desconto visível ANTES de fechar). Sem login.
    const quoteMatch = pathname.match(/^\/api\/loja-virtual\/stores\/([a-z0-9-]+)\/quote$/);
    if (quoteMatch && req.method === 'POST') {
      const body = await readJson(req);
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (!rawItems.length || rawItems.length > 50) {
        return json(res, 400, { error: 'O carrinho precisa de 1 a 50 itens.' });
      }
      const store = (await client.query(
        "SELECT * FROM public.virtual_stores WHERE slug = $1 AND status = 'active'",
        [quoteMatch[1]],
      )).rows[0];
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      if (!store.is_demo) {
        const entitlement = await storeEntitlement(client, store.owner_user_id);
        if (!entitlement.entitled) return json(res, 404, { error: 'Loja não encontrada.', code: 'STORE_SUSPENDED' });
      }
      const deliveryMode = body.delivery?.mode === 'retirada' || body.deliveryMode === 'retirada'
        ? 'retirada' : 'entrega';
      const couponCode = clean(body.couponCode, 40).toUpperCase() || null;
      const { orderItems, totals, addons } = await resolveCartTotals(client, store, {
        rawItems, couponCode, deliveryMode,
      });
      if (totals.errors.length) {
        return json(res, 400, { error: totals.errors[0], errors: totals.errors, code: 'COUPON_INVALID' });
      }
      return json(res, 200, {
        items: orderItems,
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        deliveryFeeCents: totals.deliveryFeeCents,
        totalCents: totals.totalCents,
        couponCode: totals.discountCents > 0 ? couponCode : null,
        freeAboveCents: effectiveFreeAboveCents(addons),
        isDemo: store.is_demo === true,
      });
    }

    // ---------- Comprador logado ----------
    if (pathname === '/api/loja-virtual/orders' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const storeSlug = slugify(body.storeSlug);
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const couponCode = clean(body.couponCode, 40).toUpperCase() || null;
      const deliveryMode = body.delivery?.mode === 'retirada' ? 'retirada' : 'entrega';
      if (!storeSlug) return json(res, 400, { error: 'Informe a loja do pedido.' });
      if (!rawItems.length || rawItems.length > 50) return json(res, 400, { error: 'O pedido precisa de 1 a 50 itens.' });

      const mpConfig = deps.mercadoPagoConfig();
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError, code: 'MP_NOT_CONFIGURED' });

      const store = (await client.query('SELECT * FROM public.virtual_stores WHERE slug = $1', [storeSlug])).rows[0];
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      if (store.is_demo) {
        return json(res, 409, {
          error: 'Esta é a loja de exemplo da Nextia: dá para navegar e montar o carrinho, mas a compra fica desativada.',
          code: 'STORE_DEMO',
        });
      }
      if (store.status !== 'active') return json(res, 409, { error: 'Esta loja está pausada no momento.', code: 'STORE_PAUSED' });
      const entitlement = await storeEntitlement(client, store.owner_user_id);
      if (!entitlement.entitled) {
        return json(res, 409, { error: 'Esta loja está temporariamente fora do ar.', code: 'STORE_SUSPENDED' });
      }

      const { settings: orderSettings, rules: orderRules } = await loadFeeContext(client);

      const deliveryConfig = normalizeDeliveryConfig(store.delivery_config || {});
      if (deliveryMode === 'retirada' && deliveryConfig.pickupEnabled === false) {
        return json(res, 400, { error: 'Esta loja não oferece retirada no local.' });
      }
      const address = deliveryMode === 'entrega' ? validateDeliveryAddress(body.delivery?.address) : null;

      const { orderItems, totals } = await resolveCartTotals(client, store, {
        rawItems, couponCode, deliveryMode,
      });
      if (totals.errors.length) return json(res, 400, { error: totals.errors[0], errors: totals.errors });
      if (totals.totalCents <= 0) return json(res, 400, { error: 'O total do pedido precisa ser maior que zero.' });

      // Split + Margin Guard na criação: a venda só nasce se a Nextia
      // não tiver prejuízo e o líquido do lojista for positivo.
      const ownerPlan = await ownerPlanId(client, store.owner_user_id);
      const orderFee = resolveStoreFee({
        grossCents: totals.totalCents,
        settings: orderSettings,
        rules: orderRules,
        planId: ownerPlan,
        businessType: store.business_type,
      });
      const orderSplit = computeSplit({
        grossCents: totals.totalCents,
        fee: orderFee,
        mpFeeCents: mpFeeEstimateCents(totals.totalCents, orderSettings.mp_fee_percent ?? 4.99),
        minMarginCents: orderSettings.min_margin_cents ?? 50,
      });
      if (!orderSplit.guardOk) {
        return json(res, 422, {
          error: 'Este pedido não pode ser concluído com as taxas atuais. Fale com a loja.',
          code: 'MARGIN_GUARD',
          guardReason: orderSplit.guardReason,
        });
      }

      const commercialOrderId = randomUUID();
      const virtualOrderId = randomUUID();
      const baseUrl = deps.appBaseUrl(req);
      let publicCode = null;

      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.commercial_orders
             (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, discount_cents, total_cents, currency, recurring, status, customer_notes)
           VALUES ($1,$2,'service',$3,$4,$5,$6,$7,$5,'BRL',FALSE,'payment_pending',$8)`,
          [
            commercialOrderId, profile.id, `loja-virtual:${store.slug}`,
            `Loja Virtual — ${store.name}`, totals.totalCents, totals.subtotalCents, totals.discountCents,
            clean(body.notes, 500) || null,
          ],
        );
        for (const item of orderItems) {
          await client.query(
            `INSERT INTO public.commercial_order_items
               (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle, metadata)
             VALUES ($1,'loja_virtual',$2,$3,$4,$5,$6,'one_time',$7)`,
            [
              commercialOrderId, item.slug,
              item.variationLabel ? `${item.name} (${item.variationLabel})` : item.name,
              item.qty, item.unitPriceCents, item.lineTotalCents,
              JSON.stringify({ productId: item.productId, storeId: store.id, variationLabel: item.variationLabel }),
            ],
          );
        }
        const invoiceId = randomUUID();
        await client.query(
          `INSERT INTO public.invoices
             (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','loja-virtual',NOW() + INTERVAL '1 day')`,
          [invoiceId, profile.id, commercialOrderId, `FAT-${commercialOrderId.slice(0, 8).toUpperCase()}`, `Loja Virtual — ${store.name}`, totals.totalCents],
        );
        await client.query(
          `INSERT INTO public.invoice_items(invoice_id, item_code, description, amount_cents, billing_cycle)
           VALUES ($1,$2,$3,$4,'one_time')`,
          [invoiceId, `loja-virtual:${store.slug}`, `Pedido na loja ${store.name}`, totals.totalCents],
        );
        const orderResult = await client.query(
          `INSERT INTO public.virtual_store_orders
             (id, store_id, buyer_user_id, commercial_order_id, items, subtotal_cents, delivery_fee_cents,
              discount_cents, total_cents, coupon_code, delivery, status, payment_status, status_history,
              payment_method, psp_provider, psp_fee_cents, psp_net_cents, fee_percent, fee_cents, net_cents)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'aguardando_pagamento','aguardando',$12,$13,$14,$15,$16,$17,$18,$19)
           RETURNING public_code`,
          [
            virtualOrderId, store.id, profile.id, commercialOrderId, JSON.stringify(orderItems),
            totals.subtotalCents, totals.deliveryFeeCents, totals.discountCents, totals.totalCents,
            couponCode, JSON.stringify({ mode: deliveryMode, address }),
            JSON.stringify([historyEntry('aguardando_pagamento', 'cliente', { paymentMethod: 'mercadopago' })]),
            'mercadopago', 'mercadopago', orderSplit.mpFeeCents, orderSplit.merchantNetCents,
            orderFee.feePercent, orderSplit.nextiaFeeCents, orderSplit.merchantNetCents,
          ],
        );
        publicCode = orderResult.rows[0].public_code;
        await client.query('COMMIT');
      } catch (cause) {
        await client.query('ROLLBACK');
        const incidentId = randomUUID();
        console.error(`[LOJA VIRTUAL ORDER EXCEPTION ${incidentId}]`, { pgCode: cause.code, constraint: cause.constraint, message: cause.message });
        return json(res, 500, { error: 'Falha ao criar o pedido. Tente novamente em instantes.', code: 'VIRTUAL_ORDER_FAILED', incidentId });
      }

      // Preferência MP na conta existente da Nextia (mesma integração
      // das vendas próprias): o webhook confirma pelo
      // external_reference order:<id> e credita o espelho do lojista.
      let checkoutUrl = null;
      let preferenceId = null;
      try {
        const returnUrl = `${baseUrl}/loja-virtual/pedidos?pedido=${virtualOrderId}`;
        const providerResponse = await deps.fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpConfig.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `loja-virtual-${virtualOrderId}`,
          },
          body: JSON.stringify({
            items: [{ id: `loja-virtual:${store.slug}`, title: `Pedido ${publicCode} — ${store.name}`, quantity: 1, unit_price: totals.totalCents / 100, currency_id: 'BRL' }],
            payer: { name: profile.name || '', email: profile.email },
            external_reference: `order:${commercialOrderId}`,
            back_urls: {
              success: `${returnUrl}&status=success`,
              failure: `${returnUrl}&status=failure`,
              pending: `${returnUrl}&status=pending`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          }),
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (providerResponse.ok && deps.pickCheckoutUrl(providerData, mpConfig.sandbox)) {
          checkoutUrl = deps.pickCheckoutUrl(providerData, mpConfig.sandbox);
          preferenceId = String(providerData.id);
          await client.query(
            'UPDATE public.virtual_store_orders SET psp_status = $2, updated_at = NOW() WHERE id = $1',
            [virtualOrderId, 'aguardando_pagamento'],
          );
        } else {
          console.error('[LojaVirtual MP Preference]', providerResponse.status, providerData?.message || '');
        }
      } catch (cause) {
        console.error('[LojaVirtual MP Preference Error]', cause.message || cause);
      }

      if (!checkoutUrl) {
        await client.query('BEGIN');
        try {
          const orphan = (await client.query('SELECT * FROM public.virtual_store_orders WHERE id = $1 FOR UPDATE', [virtualOrderId])).rows[0];
          if (orphan) await applyOrderCancellation(client, orphan, { by: 'sistema', refundInfo: null });
          await client.query('COMMIT');
        } catch (cause) {
          await client.query('ROLLBACK');
          console.error('[LojaVirtual Orphan Cancel]', cause.message || cause);
        }
        return json(res, 502, {
          error: 'Não foi possível iniciar o pagamento agora. Tente novamente em instantes.',
          orderId: virtualOrderId, commercialOrderId, publicCode, status: 'cancelado',
        });
      }

      await client.query(
        'UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1',
        [commercialOrderId, preferenceId, checkoutUrl],
      );
      return json(res, 201, {
        orderId: virtualOrderId, commercialOrderId, publicCode, checkoutUrl,
        paymentMethod: 'mercadopago',
        status: 'aguardando_pagamento',
        subtotalCents: totals.subtotalCents, deliveryFeeCents: totals.deliveryFeeCents,
        discountCents: totals.discountCents, totalCents: totals.totalCents,
      });
    }

    if (pathname === '/api/loja-virtual/my-orders' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const result = await client.query(
        `SELECT o.*, s.slug AS store_slug, s.name AS store_name
         FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
         WHERE o.buyer_user_id = $1 ORDER BY o.created_at DESC LIMIT 100`,
        [profile.id],
      );
      return json(res, 200, { orders: result.rows.map(serializeOrder) });
    }

    const cancelMatch = pathname.match(/^\/api\/loja-virtual\/my-orders\/([0-9a-f-]{36})\/cancel$/i);
    if (cancelMatch && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const order = (await client.query(
        `SELECT o.*, s.owner_user_id FROM public.virtual_store_orders o
         JOIN public.virtual_stores s ON s.id = o.store_id
         WHERE o.id = $1 AND o.buyer_user_id = $2`,
        [cancelMatch[1], profile.id],
      )).rows[0];
      if (!order) return json(res, 404, { error: 'Pedido não encontrado.' });
      if (!validateStoreOrderTransition(order.status, 'cancelado')) {
        return json(res, 409, { error: 'Este pedido não pode mais ser cancelado (já foi enviado ou finalizado).', code: 'ORDER_NOT_CANCELLABLE' });
      }
      let refundInfo = null;
      if (order.payment_status === 'pago' && order.commercial_order_id) {
        const commercial = (await client.query('SELECT * FROM public.commercial_orders WHERE id = $1', [order.commercial_order_id])).rows[0];
        refundInfo = await attemptMpRefund(deps, commercial);
      }
      await client.query('BEGIN');
      try {
        const locked = (await client.query(
          `SELECT o.*, s.owner_user_id FROM public.virtual_store_orders o
           JOIN public.virtual_stores s ON s.id = o.store_id WHERE o.id = $1 FOR UPDATE OF o`,
          [order.id],
        )).rows[0];
        if (!validateStoreOrderTransition(locked.status, 'cancelado')) {
          await client.query('ROLLBACK');
          return json(res, 409, { error: 'Este pedido não pode mais ser cancelado.', code: 'ORDER_NOT_CANCELLABLE' });
        }
        await applyOrderCancellation(client, locked, { by: 'cliente', refundInfo });
        await client.query('COMMIT');
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
      return json(res, 200, {
        cancelled: true, orderId: order.id,
        refunded: refundInfo?.refunded === true,
        refundManual: refundInfo?.refundManual === true,
      });
    }

    if (pathname === '/api/loja-virtual/my-addresses' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const result = await client.query(
        'SELECT * FROM public.store_customer_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
        [profile.id],
      );
      return json(res, 200, {
        addresses: result.rows.map((row) => serializeAddress(row)),
      });
    }

    if (pathname === '/api/loja-virtual/my-addresses' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const address = validateDeliveryAddress(body.address || body);
      const isDefault = body.isDefault === true;
      await client.query('BEGIN');
      try {
        if (isDefault) await client.query('UPDATE public.store_customer_addresses SET is_default = FALSE WHERE user_id = $1', [profile.id]);
        const result = await client.query(
          `INSERT INTO public.store_customer_addresses(user_id, label, address, is_default)
           VALUES ($1,$2,$3,$4) RETURNING *`,
          [profile.id, clean(body.label, 60), JSON.stringify(address), isDefault],
        );
        await client.query('COMMIT');
        const row = result.rows[0];
        return json(res, 201, { address: serializeAddress(row) });
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
    }

    const addressMatch = pathname.match(/^\/api\/loja-virtual\/my-addresses\/([0-9a-f-]{36})$/i);
    if (addressMatch && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const current = (await client.query(
        'SELECT * FROM public.store_customer_addresses WHERE id = $1 AND user_id = $2',
        [addressMatch[1], profile.id],
      )).rows[0];
      if (!current) return json(res, 404, { error: 'Endereço não encontrado.' });
      const address = (body.address || body.street || body.city)
        ? validateDeliveryAddress(body.address || body)
        : current.address;
      const isDefault = body.isDefault === undefined ? current.is_default : body.isDefault === true;
      await client.query('BEGIN');
      try {
        if (isDefault) await client.query('UPDATE public.store_customer_addresses SET is_default = FALSE WHERE user_id = $1', [profile.id]);
        const result = await client.query(
          `UPDATE public.store_customer_addresses SET label = $2, address = $3, is_default = $4, updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [current.id, body.label === undefined ? current.label : clean(body.label, 60), JSON.stringify(address), isDefault],
        );
        await client.query('COMMIT');
        const row = result.rows[0];
        return json(res, 200, { address: serializeAddress(row) });
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
    }

    if (addressMatch && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const result = await client.query(
        'DELETE FROM public.store_customer_addresses WHERE id = $1 AND user_id = $2 RETURNING id',
        [addressMatch[1], profile.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Endereço não encontrado.' });
      return json(res, 200, { deleted: true });
    }

    // Carrinho persistido no servidor (recuperação de carrinho).
    if (pathname === '/api/loja-virtual/my-cart' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const storeSlug = slugify(body.storeSlug);
      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
      const store = (await client.query('SELECT id FROM public.virtual_stores WHERE slug = $1', [storeSlug])).rows[0];
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      if (!rawItems.length) {
        await client.query(
          'DELETE FROM public.store_carts WHERE user_id = $1 AND store_id = $2',
          [profile.id, store.id],
        );
        return json(res, 200, { saved: false, items: [] });
      }
      const items = rawItems.map((item) => ({
        productId: String(item.productId || ''),
        productSlug: clean(item.productSlug, 120),
        name: clean(item.name, 160),
        photoUrl: String(item.photoUrl || '').slice(0, 500),
        priceCents: Math.max(0, intCents(item.priceCents) || 0),
        variationLabel: clean(item.variationLabel, 200) || null,
        variationSelections: Array.isArray(item.variationSelections) ? item.variationSelections : [],
        qty: Math.min(99, Math.max(1, intCents(item.qty) || 1)),
      })).filter((item) => isUuid(item.productId));
      const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
      const result = await client.query(
        `INSERT INTO public.store_carts(user_id, store_id, items, subtotal_cents, status)
         VALUES ($1,$2,$3,$4,'aberto')
         ON CONFLICT (user_id, store_id) DO UPDATE
           SET items = EXCLUDED.items, subtotal_cents = EXCLUDED.subtotal_cents,
               status = 'aberto', reminded_at = NULL, updated_at = NOW()
         RETURNING *`,
        [profile.id, store.id, JSON.stringify(items), subtotalCents],
      );
      return json(res, 200, { saved: true, cart: serializeCart(result.rows[0], storeSlug) });
    }

    if (pathname === '/api/loja-virtual/my-cart' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const storeSlug = slugify(url.searchParams.get('storeSlug'));
      const result = await client.query(
        `SELECT c.*, s.slug AS store_slug FROM public.store_carts c
         JOIN public.virtual_stores s ON s.id = c.store_id
         WHERE c.user_id = $1 ${storeSlug ? 'AND s.slug = $2' : ''}
           AND c.status IN ('aberto', 'lembrado')
         ORDER BY c.updated_at DESC`,
        storeSlug ? [profile.id, storeSlug] : [profile.id],
      );
      return json(res, 200, {
        carts: result.rows.map((row) => serializeCart(row, row.store_slug)),
        cart: result.rows[0] ? serializeCart(result.rows[0], result.rows[0].store_slug) : null,
      });
    }

    if (pathname === '/api/loja-virtual/my-cart' && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const storeSlug = slugify(url.searchParams.get('storeSlug'));
      await client.query(
        `DELETE FROM public.store_carts c USING public.virtual_stores s
         WHERE c.store_id = s.id AND c.user_id = $1 ${storeSlug ? 'AND s.slug = $2' : ''}`,
        storeSlug ? [profile.id, storeSlug] : [profile.id],
      );
      return json(res, 200, { deleted: true });
    }

    if (pathname === '/api/loja-virtual/my-favorites' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const result = await client.query(
        `SELECT p.*, s.slug AS store_slug, s.name AS store_name
         FROM public.store_favorites f
         JOIN public.store_products p ON p.id = f.product_id
         JOIN public.virtual_stores s ON s.id = p.store_id
         WHERE f.user_id = $1 ORDER BY f.created_at DESC`,
        [profile.id],
      );
      return json(res, 200, {
        favorites: result.rows.map((row) => ({ ...serializeProduct(row), storeSlug: row.store_slug, storeName: row.store_name })),
      });
    }

    if (pathname === '/api/loja-virtual/my-favorites' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const productId = String(body.productId || '');
      if (!isUuid(productId)) return json(res, 400, { error: 'Informe o produto.' });
      const product = (await client.query('SELECT id FROM public.store_products WHERE id = $1 AND active = TRUE', [productId])).rows[0];
      if (!product) return json(res, 404, { error: 'Produto não encontrado.' });
      await client.query(
        'INSERT INTO public.store_favorites(user_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [profile.id, productId],
      );
      return json(res, 201, { favorited: true, productId });
    }

    const favoriteMatch = pathname.match(/^\/api\/loja-virtual\/my-favorites\/([0-9a-f-]{36})$/i);
    if (favoriteMatch && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      await client.query('DELETE FROM public.store_favorites WHERE user_id = $1 AND product_id = $2', [profile.id, favoriteMatch[1]]);
      return json(res, 200, { removed: true });
    }

    // ---------- Dono da loja ----------
    if (pathname === '/api/loja-virtual/my-store' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const name = clean(body.name, 100);
      const businessType = slugify(body.businessType);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome da loja.' });
      const type = (await client.query('SELECT slug FROM public.virtual_store_types WHERE slug = $1 AND active = TRUE', [businessType])).rows[0];
      if (!type) return json(res, 400, { error: 'Tipo de negócio inválido.' });
      const existing = await loadOwnStore(client, profile.id);
      if (existing) return json(res, 409, { error: 'Você já tem uma loja virtual. Edite a loja existente.', code: 'STORE_EXISTS', store: serializeStore(existing, { includePrivate: true }) });
      // Gate: loja nasce só com add-on ativo/pago ou plano que inclui.
      if (profile.role !== 'admin') {
        const entitlement = await storeEntitlement(client, profile.id);
        if (!entitlement.entitled) throw storeGateError(entitlement);
      }

      let templateSlug = slugify(body.templateSlug);
      if (templateSlug) {
        const template = (await client.query(
          'SELECT slug FROM public.virtual_store_templates WHERE slug = $1 AND business_type = $2 AND active = TRUE',
          [templateSlug, businessType],
        )).rows[0];
        if (!template) return json(res, 400, { error: 'Modelo visual inválido para este tipo de negócio.' });
      } else {
        const template = (await client.query(
          'SELECT slug FROM public.virtual_store_templates WHERE business_type = $1 AND active = TRUE ORDER BY sort_order LIMIT 1',
          [businessType],
        )).rows[0];
        templateSlug = template?.slug || null;
      }

      const slug = await uniqueSlug(client, 'virtual_stores', 'slug', body.slug || name);
      await client.query('BEGIN');
      try {
        const result = await client.query(
          `INSERT INTO public.virtual_stores(owner_user_id, slug, name, business_type, template_slug, description, pix_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [profile.id, slug, name, businessType, templateSlug, clean(body.description, 500), clean(body.pixKey, 140)],
        );
        const store = result.rows[0];
        for (const code of STORE_ADDON_CODES) {
          await client.query(
            'INSERT INTO public.virtual_store_addons(store_id, addon_code) VALUES ($1,$2) ON CONFLICT DO NOTHING',
            [store.id, code],
          );
        }
        await client.query('COMMIT');
        return json(res, 201, { store: serializeStore(store, { includePrivate: true }) });
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
    }

    if (pathname === '/api/loja-virtual/my-store' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      const entitlement = profile.role === 'admin'
        ? { entitled: true, via: 'admin', addonStatus: null, planId: null, commercialCode: STORE_GATE_ADDON_CODE }
        : await storeEntitlement(client, profile.id);
      if (!store) return json(res, 200, { store: null, entitlement });
      const addons = await loadStoreAddons(client, store.id);
      return json(res, 200, { store: serializeStore(store, { includePrivate: true }), addons, entitlement });
    }

    if (pathname === '/api/loja-virtual/my-store' && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada. Crie sua loja primeiro.' });

      const name = body.name === undefined ? store.name : clean(body.name, 100);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome da loja.' });
      let templateSlug = store.template_slug;
      if (body.templateSlug !== undefined) {
        templateSlug = slugify(body.templateSlug) || null;
        if (templateSlug) {
          const template = (await client.query(
            'SELECT slug FROM public.virtual_store_templates WHERE slug = $1 AND business_type = $2 AND active = TRUE',
            [templateSlug, store.business_type],
          )).rows[0];
          if (!template) return json(res, 400, { error: 'Modelo visual inválido para este tipo de negócio.' });
        }
      }
      const status = body.status === undefined ? store.status : body.status;
      if (!['active', 'paused'].includes(status)) return json(res, 400, { error: 'Status da loja inválido.' });
      const colors = body.colors === undefined ? (store.colors || {}) : (body.colors && typeof body.colors === 'object' ? body.colors : {});
      const deliveryConfig = body.deliveryConfig === undefined
        ? normalizeDeliveryConfig(store.delivery_config || {})
        : normalizeDeliveryConfig(body.deliveryConfig, store.delivery_config || {});
      // Frete grátis mora no add-on (fonte única); aqui não se promete.
      deliveryConfig.freeAboveCents = null;

      const result = await client.query(
        `UPDATE public.virtual_stores
         SET name = $2, template_slug = $3, logo_url = $4, colors = $5, description = $6,
             delivery_config = $7, pix_key = $8, status = $9, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          store.id, name, templateSlug,
          body.logoUrl === undefined ? store.logo_url : cleanPhotoUrl(body.logoUrl, 'Logo'),
          JSON.stringify(colors),
          body.description === undefined ? store.description : clean(body.description, 500),
          JSON.stringify(deliveryConfig),
          body.pixKey === undefined ? store.pix_key : clean(body.pixKey, 140),
          status,
        ],
      );
      return json(res, 200, { store: serializeStore(result.rows[0], { includePrivate: true }) });
    }

    // Produtos do dono
    if (pathname === '/api/loja-virtual/my-store/products' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 200, { products: [] });
      const result = await client.query(
        'SELECT * FROM public.store_products WHERE store_id = $1 ORDER BY sort_order, name',
        [store.id],
      );
      return json(res, 200, { products: result.rows.map((row) => serializeProduct(row, { includeCost: true })) });
    }

    if (pathname === '/api/loja-virtual/my-store/products' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada. Crie sua loja primeiro.' });
      const name = clean(body.name, 120);
      const priceCents = intCents(body.priceCents);
      const costCents = body.costCents === undefined ? 0 : intCents(body.costCents);
      const stock = body.stock === undefined ? 0 : intCents(body.stock);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome do produto.' });
      if (!Number.isInteger(priceCents) || priceCents <= 0) return json(res, 400, { error: 'O preço precisa ser maior que zero.' });
      if (!Number.isInteger(costCents) || costCents < 0) return json(res, 400, { error: 'Custo inválido.' });
      if (!Number.isInteger(stock) || stock < 0) return json(res, 400, { error: 'Estoque inválido.' });
      const variations = normalizeVariations(body.variations, priceCents);
      let categoryId = null;
      if (body.categoryId) {
        if (!isUuid(body.categoryId)) return json(res, 400, { error: 'Categoria inválida.' });
        const category = (await client.query('SELECT id FROM public.store_categories WHERE id = $1 AND store_id = $2', [body.categoryId, store.id])).rows[0];
        if (!category) return json(res, 400, { error: 'Categoria não encontrada nesta loja.' });
        categoryId = category.id;
      }
      const photos = Array.isArray(body.photos)
        ? body.photos.map((photo) => cleanPhotoUrl(photo)).filter(Boolean).slice(0, 10) : [];
      const combinations = normalizeVariationCombinations(body.variationCombinations, variations);
      const slug = await uniqueSlug(client, 'store_products', 'slug', body.slug || name, 'AND store_id = $2', [store.id]);
      const result = await client.query(
        `INSERT INTO public.store_products
           (store_id, category_id, name, slug, description, price_cents, cost_cents, stock, photo_url, photos, variations, variation_combinations, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [
          store.id, categoryId, name, slug, clean(body.description, 2000), priceCents, costCents, stock,
          cleanPhotoUrl(body.photoUrl), JSON.stringify(photos), JSON.stringify(variations),
          JSON.stringify(combinations),
          body.active !== false, intCents(body.sortOrder) || 0,
        ],
      );
      return json(res, 201, { product: serializeProduct(result.rows[0], { includeCost: true }) });
    }

    const ownerProductMatch = pathname.match(/^\/api\/loja-virtual\/my-store\/products\/([0-9a-f-]{36})$/i);
    if (ownerProductMatch && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const current = (await client.query(
        'SELECT * FROM public.store_products WHERE id = $1 AND store_id = $2',
        [ownerProductMatch[1], store.id],
      )).rows[0];
      if (!current) return json(res, 404, { error: 'Produto não encontrado.' });
      const name = body.name === undefined ? current.name : clean(body.name, 120);
      const priceCents = body.priceCents === undefined ? Number(current.price_cents) : intCents(body.priceCents);
      const costCents = body.costCents === undefined ? Number(current.cost_cents) : intCents(body.costCents);
      const stock = body.stock === undefined ? Number(current.stock) : intCents(body.stock);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome do produto.' });
      if (!Number.isInteger(priceCents) || priceCents <= 0) return json(res, 400, { error: 'O preço precisa ser maior que zero.' });
      if (!Number.isInteger(costCents) || costCents < 0) return json(res, 400, { error: 'Custo inválido.' });
      if (!Number.isInteger(stock) || stock < 0) return json(res, 400, { error: 'Estoque inválido.' });
      const variations = body.variations === undefined ? current.variations : normalizeVariations(body.variations, priceCents);
      let categoryId = current.category_id;
      if (body.categoryId !== undefined) {
        if (!body.categoryId) categoryId = null;
        else {
          if (!isUuid(body.categoryId)) return json(res, 400, { error: 'Categoria inválida.' });
          const category = (await client.query('SELECT id FROM public.store_categories WHERE id = $1 AND store_id = $2', [body.categoryId, store.id])).rows[0];
          if (!category) return json(res, 400, { error: 'Categoria não encontrada nesta loja.' });
          categoryId = category.id;
        }
      }
      const photos = body.photos === undefined
        ? current.photos
        : (Array.isArray(body.photos) ? body.photos.map((photo) => cleanPhotoUrl(photo)).filter(Boolean).slice(0, 10) : []);
      const combinations = body.variationCombinations === undefined
        ? (current.variation_combinations || [])
        : normalizeVariationCombinations(body.variationCombinations, variations);
      const result = await client.query(
        `UPDATE public.store_products
         SET category_id = $2, name = $3, description = $4, price_cents = $5, cost_cents = $6, stock = $7,
             photo_url = $8, photos = $9, variations = $10, variation_combinations = $11,
             active = $12, sort_order = $13, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          current.id, categoryId, name,
          body.description === undefined ? current.description : clean(body.description, 2000),
          priceCents, costCents, stock,
          body.photoUrl === undefined ? current.photo_url : cleanPhotoUrl(body.photoUrl),
          JSON.stringify(photos), JSON.stringify(variations), JSON.stringify(combinations),
          body.active === undefined ? current.active : body.active === true,
          body.sortOrder === undefined ? current.sort_order : (intCents(body.sortOrder) || 0),
        ],
      );
      return json(res, 200, { product: serializeProduct(result.rows[0], { includeCost: true }) });
    }

    if (ownerProductMatch && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      // Exclusão lógica: o produto sai da vitrine, mas o histórico de
      // pedidos/favoritos é preservado.
      const result = await client.query(
        'UPDATE public.store_products SET active = FALSE, updated_at = NOW() WHERE id = $1 AND store_id = $2 RETURNING id',
        [ownerProductMatch[1], store.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Produto não encontrado.' });
      return json(res, 200, { deleted: true, soft: true });
    }

    // Categorias do dono
    if (pathname === '/api/loja-virtual/my-store/categories' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 200, { categories: [] });
      const result = await client.query(
        'SELECT * FROM public.store_categories WHERE store_id = $1 ORDER BY sort_order, name',
        [store.id],
      );
      return json(res, 200, { categories: result.rows.map(serializeCategory) });
    }

    if (pathname === '/api/loja-virtual/my-store/categories' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada. Crie sua loja primeiro.' });
      const name = clean(body.name, 80);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome da categoria.' });
      const slug = await uniqueSlug(client, 'store_categories', 'slug', body.slug || name, 'AND store_id = $2', [store.id]);
      const result = await client.query(
        'INSERT INTO public.store_categories(store_id, name, slug, sort_order, active) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [store.id, name, slug, intCents(body.sortOrder) || 0, body.active !== false],
      );
      return json(res, 201, { category: serializeCategory(result.rows[0]) });
    }

    const ownerCategoryMatch = pathname.match(/^\/api\/loja-virtual\/my-store\/categories\/([0-9a-f-]{36})$/i);
    if (ownerCategoryMatch && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const current = (await client.query(
        'SELECT * FROM public.store_categories WHERE id = $1 AND store_id = $2',
        [ownerCategoryMatch[1], store.id],
      )).rows[0];
      if (!current) return json(res, 404, { error: 'Categoria não encontrada.' });
      const name = body.name === undefined ? current.name : clean(body.name, 80);
      if (name.length < 2) return json(res, 400, { error: 'Informe o nome da categoria.' });
      const result = await client.query(
        `UPDATE public.store_categories SET name = $2, sort_order = $3, active = $4, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          current.id, name,
          body.sortOrder === undefined ? current.sort_order : (intCents(body.sortOrder) || 0),
          body.active === undefined ? current.active : body.active === true,
        ],
      );
      return json(res, 200, { category: serializeCategory(result.rows[0]) });
    }

    if (ownerCategoryMatch && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const result = await client.query(
        'DELETE FROM public.store_categories WHERE id = $1 AND store_id = $2 RETURNING id',
        [ownerCategoryMatch[1], store.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Categoria não encontrada.' });
      return json(res, 200, { deleted: true });
    }

    // Pedidos do dono
    if (pathname === '/api/loja-virtual/my-store/orders' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 200, { orders: [] });
      const status = clean(url.searchParams.get('status'), 40);
      const result = await client.query(
        `SELECT o.*, s.slug AS store_slug, s.name AS store_name, p.name AS buyer_name, p.email AS buyer_email
         FROM public.virtual_store_orders o
         JOIN public.virtual_stores s ON s.id = o.store_id
         JOIN public.profiles p ON p.id = o.buyer_user_id
         WHERE o.store_id = $1 ${status ? 'AND o.status = $2' : ''}
         ORDER BY o.created_at DESC LIMIT 200`,
        status ? [store.id, status] : [store.id],
      );
      return json(res, 200, {
        orders: result.rows.map((row) => ({
          ...serializeOrder(row),
          buyerName: row.buyer_name, customerName: row.buyer_name, buyerEmail: row.buyer_email,
        })),
      });
    }

    const ownerOrderStatusMatch = pathname.match(/^\/api\/loja-virtual\/my-store\/orders\/([0-9a-f-]{36})\/status$/i);
    if (ownerOrderStatusMatch && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const nextStatus = clean(body.status, 40);
      const order = (await client.query(
        'SELECT * FROM public.virtual_store_orders WHERE id = $1 AND store_id = $2',
        [ownerOrderStatusMatch[1], store.id],
      )).rows[0];
      if (!order) return json(res, 404, { error: 'Pedido não encontrado.' });
      // Salvar rastreio sem mudar o status (separando/enviado).
      const trackingOnly = nextStatus === order.status
        && ['separando', 'enviado'].includes(order.status)
        && body.trackingCode !== undefined;
      if (!trackingOnly && !validateStoreOrderTransition(order.status, nextStatus)) {
        return json(res, 409, { error: `Não é possível mover o pedido de "${order.status}" para "${nextStatus}".`, code: 'INVALID_TRANSITION' });
      }
      // Pedido não pago não separa/envia/entrega — só cancela.
      if (nextStatus !== 'cancelado' && order.payment_status !== 'pago') {
        return json(res, 409, {
          error: 'Este pedido ainda não foi pago: ele só avança depois da confirmação do pagamento.',
          code: 'ORDER_NOT_PAID',
        });
      }
      if (nextStatus === 'cancelado') {
        let refundInfo = null;
        if (order.payment_status === 'pago' && order.commercial_order_id) {
          const commercial = (await client.query('SELECT * FROM public.commercial_orders WHERE id = $1', [order.commercial_order_id])).rows[0];
          refundInfo = await attemptMpRefund(deps, commercial);
        }
        await client.query('BEGIN');
        try {
          const locked = (await client.query('SELECT * FROM public.virtual_store_orders WHERE id = $1 FOR UPDATE', [order.id])).rows[0];
          if (!validateStoreOrderTransition(locked.status, 'cancelado')) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Este pedido não pode mais ser cancelado.', code: 'INVALID_TRANSITION' });
          }
          await applyOrderCancellation(client, { ...locked, owner_user_id: profile.id }, { by: 'lojista', refundInfo });
          await client.query('COMMIT');
        } catch (cause) {
          await client.query('ROLLBACK');
          throw cause;
        }
        await safeQuery(
          client,
          `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'info')`,
          [order.buyer_user_id, 'Pedido cancelado',
            `A loja ${store.name} cancelou o pedido ${order.public_code}.${order.payment_status === 'pago' ? ' O valor será estornado para a forma de pagamento original.' : ''}`],
        );
        return json(res, 200, { updated: true, orderId: order.id, status: 'cancelado', refundManual: refundInfo?.refundManual === true });
      }
      const trackingCode = body.trackingCode === undefined ? null : (clean(body.trackingCode, 80) || null);
      const result = await client.query(
        `UPDATE public.virtual_store_orders
         SET status = $2, tracking_code = COALESCE($3, tracking_code),
             status_history = COALESCE(status_history, '[]'::jsonb) || $4::jsonb, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          order.id, nextStatus, trackingCode,
          JSON.stringify([historyEntry(
            trackingOnly ? 'rastreio' : nextStatus, 'lojista',
            trackingCode ? { trackingCode } : {},
          )]),
        ],
      );
      const statusMessages = {
        separando: `A loja ${store.name} começou a separar seu pedido ${order.public_code}.`,
        enviado: `Seu pedido ${order.public_code} foi enviado${trackingCode || order.tracking_code ? ` (rastreio ${trackingCode || order.tracking_code})` : ''}.`,
        entregue: `Seu pedido ${order.public_code} foi entregue. Obrigado pela compra!`,
      };
      if (statusMessages[nextStatus] && !trackingOnly) {
        await safeQuery(
          client,
          `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'info')`,
          [order.buyer_user_id, 'Atualização do pedido', statusMessages[nextStatus]],
        );
        await queueStoreWhatsapp(client, store, {
          orderId: order.id, kind: `status_${nextStatus}`,
          message: `Pedido ${order.public_code}: ${statusMessages[nextStatus]}`,
        });
      }
      return json(res, 200, { order: serializeOrder(result.rows[0]) });
    }

    // Relatórios do dono
    if (pathname === '/api/loja-virtual/my-store/reports' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 200, { salesCents: 0, ordersCount: 0, avgTicketCents: 0, topProducts: [], customersCount: 0, series: [] });
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
      const [summary, topProducts, series] = await Promise.all([
        client.query(
          `SELECT COALESCE(SUM(total_cents), 0)::int AS sales_cents, COUNT(*)::int AS orders_count,
                  COUNT(DISTINCT buyer_user_id)::int AS customers_count
           FROM public.virtual_store_orders
           WHERE store_id = $1 AND payment_status = 'pago' AND paid_at >= NOW() - ($2 || ' days')::interval`,
          [store.id, String(days)],
        ),
        client.query(
          `SELECT item->>'name' AS name, SUM((item->>'qty')::int)::int AS qty,
                  SUM((item->>'lineTotalCents')::int)::int AS revenue_cents
           FROM public.virtual_store_orders o, jsonb_array_elements(o.items) AS item
           WHERE o.store_id = $1 AND o.payment_status = 'pago' AND o.paid_at >= NOW() - ($2 || ' days')::interval
           GROUP BY item->>'name' ORDER BY qty DESC LIMIT 10`,
          [store.id, String(days)],
        ),
        client.query(
          `SELECT DATE(paid_at) AS date, COALESCE(SUM(total_cents), 0)::int AS sales_cents, COUNT(*)::int AS orders
           FROM public.virtual_store_orders
           WHERE store_id = $1 AND payment_status = 'pago' AND paid_at >= NOW() - ($2 || ' days')::interval
           GROUP BY DATE(paid_at) ORDER BY date`,
          [store.id, String(days)],
        ),
      ]);
      const salesCents = Number(summary.rows[0].sales_cents);
      const ordersCount = Number(summary.rows[0].orders_count);
      return json(res, 200, {
        periodDays: days,
        salesCents,
        ordersCount,
        avgTicketCents: ordersCount ? Math.round(salesCents / ordersCount) : 0,
        topProducts: topProducts.rows.map((row) => ({ name: row.name, qty: Number(row.qty), revenueCents: Number(row.revenue_cents) })),
        customersCount: Number(summary.rows[0].customers_count),
        series: series.rows.map((row) => ({
          date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10),
          salesCents: Number(row.sales_cents),
          orders: Number(row.orders),
        })),
      });
    }

    // Carteira do dono: espelho do Mercado Pago (bruto, taxa Nextia,
    // taxa MP e líquido separados no extrato; retenção D+7 antes do
    // saque; saque Pix manual autorizado no Admin).
    if (pathname === '/api/loja-virtual/my-store/wallet' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const [snapshot, entries, withdrawals] = await Promise.all([
        storeWalletSnapshot(client, store.id),
        client.query('SELECT * FROM public.store_wallet_entries WHERE store_id = $1 ORDER BY created_at DESC LIMIT 50', [store.id]),
        client.query('SELECT * FROM public.store_withdrawals WHERE store_id = $1 ORDER BY requested_at DESC LIMIT 50', [store.id]),
      ]);
      const { settings, rules } = await loadFeeContext(client);
      const planId = await ownerPlanId(client, profile.id);
      const feePreview = resolveStoreFee({ grossCents: 10000, settings, rules, planId, businessType: store.business_type });
      const holdDays = store.payout_hold_days !== null && store.payout_hold_days !== undefined
        ? Number(store.payout_hold_days)
        : feePreview.releaseDays;
      return json(res, 200, {
        balances: snapshot.balances,
        pixKey: store.pix_key || '',
        fee: {
          feePercent: feePreview.feePercent,
          releaseDays: holdDays,
          mpFeePercent: Number(settings.mp_fee_percent ?? 4.99),
          planId,
        },
        withdrawalsFrozen: store.withdrawals_frozen === true,
        frozenReason: store.frozen_reason || null,
        withdrawalFeeCents: Number(settings.withdrawal_fee_cents ?? 0),
        minWithdrawalCents: MIN_WITHDRAWAL_CENTS,
        entries: entries.rows.map(serializeEntry),
        withdrawals: withdrawals.rows.map(serializeWithdrawal),
      });
    }

    if (pathname === '/api/loja-virtual/my-store/withdrawals' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const snapshot = await storeWalletSnapshot(client, store.id);
      const errors = validateWithdrawal({
        amountCents: body.amountCents,
        withdrawableCents: snapshot.balances.withdrawableCents,
        pixKey: store.pix_key,
        frozen: store.withdrawals_frozen === true,
        debtCents: snapshot.balances.debtCents,
      });
      if (errors.length) return json(res, 400, { error: errors[0], errors, balances: snapshot.balances });
      const result = await client.query(
        `INSERT INTO public.store_withdrawals(store_id, owner_user_id, amount_cents, pix_key, status, provider)
         VALUES ($1,$2,$3,$4,'solicitado','pix_manual') RETURNING *`,
        [store.id, profile.id, intCents(body.amountCents), store.pix_key],
      );
      const refreshed = await storeWalletSnapshot(client, store.id);
      return json(res, 201, { withdrawal: serializeWithdrawal(result.rows[0]), balances: refreshed.balances });
    }

    // Cupons do dono
    const requireCouponsAddon = async (store) => {
      const addons = await loadStoreAddons(client, store.id);
      if (!addons.cupons?.enabled) {
        const err = error(
          402,
          'Cupons são um add-on pago da loja. Ative o add-on de cupons para criar e editar cupons.',
          'ADDON_NOT_ACTIVE',
        );
        err.commercialCode = STORE_ADDON_COMMERCIAL_CODES.cupons;
        throw err;
      }
    };

    if (pathname === '/api/loja-virtual/my-store/coupons' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 200, { coupons: [] });
      const result = await client.query(
        'SELECT * FROM public.store_coupons WHERE store_id = $1 ORDER BY created_at DESC',
        [store.id],
      );
      return json(res, 200, { coupons: result.rows.map(serializeCoupon) });
    }

    if (pathname === '/api/loja-virtual/my-store/coupons' && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      await requireCouponsAddon(store);
      const code = clean(body.code, 40).toUpperCase().replace(/\s+/g, '');
      const discountType = body.discountType;
      const value = intCents(body.value ?? body.valuePercent ?? body.valueCents);
      const minOrderCents = intCents(body.minOrderCents ?? body.minSubtotalCents ?? 0);
      if (!code) return json(res, 400, { error: 'Informe o código do cupom.' });
      if (!['percent', 'fixed'].includes(discountType)) return json(res, 400, { error: 'Tipo de desconto inválido (percent ou fixed).' });
      if (!Number.isInteger(value) || value <= 0) return json(res, 400, { error: 'Valor do cupom inválido.' });
      if (discountType === 'percent' && value > 90) return json(res, 400, { error: 'Cupom percentual máximo de 90%.' });
      if (!Number.isInteger(minOrderCents) || minOrderCents < 0) return json(res, 400, { error: 'Pedido mínimo inválido.' });
      const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
      if (expiresAt && Number.isNaN(expiresAt.getTime())) return json(res, 400, { error: 'Data de expiração inválida.' });
      const maxUses = body.maxUses === null || body.maxUses === undefined || body.maxUses === ''
        ? null : intCents(body.maxUses);
      if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses <= 0)) {
        return json(res, 400, { error: 'Limite de usos inválido.' });
      }
      const result = await client.query(
        `INSERT INTO public.store_coupons(store_id, code, discount_type, value, min_order_cents, active, expires_at, max_uses)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (store_id, code) DO UPDATE SET discount_type = EXCLUDED.discount_type, value = EXCLUDED.value,
           min_order_cents = EXCLUDED.min_order_cents, active = EXCLUDED.active, expires_at = EXCLUDED.expires_at,
           max_uses = EXCLUDED.max_uses, updated_at = NOW()
         RETURNING *`,
        [store.id, code, discountType, value, minOrderCents, body.active !== false,
          expiresAt ? expiresAt.toISOString() : null, maxUses],
      );
      return json(res, 201, { coupon: serializeCoupon(result.rows[0]) });
    }

    const ownerCouponMatch = pathname.match(/^\/api\/loja-virtual\/my-store\/coupons\/([0-9a-f-]{36})$/i);
    if (ownerCouponMatch && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      await requireCouponsAddon(store);
      const current = (await client.query(
        'SELECT * FROM public.store_coupons WHERE id = $1 AND store_id = $2',
        [ownerCouponMatch[1], store.id],
      )).rows[0];
      if (!current) return json(res, 404, { error: 'Cupom não encontrado.' });
      const discountType = body.discountType === undefined ? current.discount_type : body.discountType;
      const rawValue = body.value ?? body.valuePercent ?? body.valueCents;
      const value = rawValue === undefined || rawValue === null ? Number(current.value) : intCents(rawValue);
      const rawMin = body.minOrderCents ?? body.minSubtotalCents;
      const minOrderCents = rawMin === undefined || rawMin === null
        ? Number(current.min_order_cents) : intCents(rawMin);
      if (!['percent', 'fixed'].includes(discountType)) return json(res, 400, { error: 'Tipo de desconto inválido (percent ou fixed).' });
      if (!Number.isInteger(value) || value <= 0) return json(res, 400, { error: 'Valor do cupom inválido.' });
      if (discountType === 'percent' && value > 90) return json(res, 400, { error: 'Cupom percentual máximo de 90%.' });
      if (!Number.isInteger(minOrderCents) || minOrderCents < 0) return json(res, 400, { error: 'Pedido mínimo inválido.' });
      const expiresAt = body.expiresAt === undefined ? current.expires_at : (body.expiresAt ? new Date(body.expiresAt) : null);
      if (expiresAt && Number.isNaN(new Date(expiresAt).getTime())) return json(res, 400, { error: 'Data de expiração inválida.' });
      const maxUses = body.maxUses === undefined
        ? current.max_uses
        : (body.maxUses === null || body.maxUses === '' ? null : intCents(body.maxUses));
      if (maxUses !== null && maxUses !== undefined && (!Number.isInteger(Number(maxUses)) || Number(maxUses) <= 0)) {
        return json(res, 400, { error: 'Limite de usos inválido.' });
      }
      const result = await client.query(
        `UPDATE public.store_coupons SET discount_type = $2, value = $3, min_order_cents = $4, active = $5,
           expires_at = $6, max_uses = $7, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          current.id, discountType, value, minOrderCents,
          body.active === undefined ? current.active : body.active === true,
          expiresAt ? new Date(expiresAt).toISOString() : null,
          maxUses === undefined ? null : maxUses,
        ],
      );
      return json(res, 200, { coupon: serializeCoupon(result.rows[0]) });
    }

    if (ownerCouponMatch && req.method === 'DELETE') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const result = await client.query(
        'DELETE FROM public.store_coupons WHERE id = $1 AND store_id = $2 RETURNING id',
        [ownerCouponMatch[1], store.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Cupom não encontrado.' });
      return json(res, 200, { deleted: true });
    }

    // Add-ons do dono
    if (pathname === '/api/loja-virtual/my-store/addons' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const addons = await loadStoreAddons(client, store.id);
      const commercialRows = (await client.query(
        'SELECT code, name, amount_cents, billing_cycle FROM public.commercial_addons WHERE code = ANY($1)',
        [Object.values(STORE_ADDON_COMMERCIAL_CODES)],
      ).catch(() => ({ rows: [] }))).rows;
      const commercialByCode = new Map(commercialRows.map((row) => [row.code, row]));
      const list = [];
      for (const code of STORE_ADDON_CODES) {
        const commercialCode = STORE_ADDON_COMMERCIAL_CODES[code] || null;
        list.push({
          addonCode: code,
          enabled: addons[code]?.enabled === true,
          config: addons[code]?.config || {},
          commercialCode,
          commercial: commercialCode ? (commercialByCode.get(commercialCode) || null) : null,
          clientAddonStatus: commercialCode ? await clientAddonStatus(client, profile.id, commercialCode) : null,
          free: !commercialCode,
        });
      }
      const [cartsCount, outboxCount] = await Promise.all([
        client.query(
          `SELECT COUNT(*)::int AS total FROM public.store_carts
           WHERE store_id = $1 AND status IN ('aberto', 'lembrado')`,
          [store.id],
        ).catch(() => ({ rows: [{ total: 0 }] })),
        client.query(
          `SELECT COUNT(*)::int AS total FROM public.store_whatsapp_outbox
           WHERE store_id = $1 AND status = 'pendente'`,
          [store.id],
        ).catch(() => ({ rows: [{ total: 0 }] })),
      ]);
      return json(res, 200, {
        addons: list,
        abandonedCartsCount: Number(cartsCount.rows[0]?.total || 0),
        whatsappPendingCount: Number(outboxCount.rows[0]?.total || 0),
      });
    }

    // Carrinhos abandonados da loja (recuperação) + fila WhatsApp.
    if (pathname === '/api/loja-virtual/my-store/abandoned-carts' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      await runStoreCartRecoverySweep(client).catch(() => null);
      const result = await client.query(
        `SELECT c.*, p.name AS buyer_name, p.email AS buyer_email
         FROM public.store_carts c JOIN public.profiles p ON p.id = c.user_id
         WHERE c.store_id = $1 AND c.status IN ('aberto', 'lembrado')
         ORDER BY c.updated_at DESC LIMIT 100`,
        [store.id],
      );
      return json(res, 200, {
        carts: result.rows.map((row) => ({
          ...serializeCart(row, store.slug),
          buyerName: row.buyer_name, buyerEmail: row.buyer_email,
        })),
      });
    }

    if (pathname === '/api/loja-virtual/my-store/whatsapp-outbox' && req.method === 'GET') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const result = await client.query(
        `SELECT * FROM public.store_whatsapp_outbox
         WHERE store_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [store.id],
      );
      return json(res, 200, {
        messages: result.rows.map((row) => ({
          id: row.id, orderId: row.order_id, phone: row.phone, message: row.message,
          kind: row.kind, status: row.status, createdAt: row.created_at, sentAt: row.sent_at,
          waLink: `https://wa.me/${String(row.phone).replace(/\D/g, '')}?text=${encodeURIComponent(row.message)}`,
        })),
      });
    }

    const outboxSentMatch = pathname.match(/^\/api\/loja-virtual\/my-store\/whatsapp-outbox\/([0-9a-f-]{36})\/sent$/i);
    if (outboxSentMatch && req.method === 'POST') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const result = await client.query(
        `UPDATE public.store_whatsapp_outbox SET status = 'enviado', sent_at = NOW()
         WHERE id = $1 AND store_id = $2 RETURNING id`,
        [outboxSentMatch[1], store.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Aviso não encontrado.' });
      return json(res, 200, { sent: true });
    }

    if (pathname === '/api/loja-virtual/my-store/addons' && req.method === 'PUT') {
      const profile = await requireProfile(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = await loadOwnStore(client, profile.id);
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const addonCode = clean(body.addonCode, 60);
      if (!STORE_ADDON_CODES.includes(addonCode)) return json(res, 400, { error: 'Add-on da loja inválido.' });
      const enabled = body.enabled === true;
      const commercialCode = STORE_ADDON_COMMERCIAL_CODES[addonCode] || null;
      if (enabled && commercialCode) {
        const status = await clientAddonStatus(client, profile.id, commercialCode);
        if (status !== 'active') {
          return json(res, 402, {
            error: 'Este recurso é um add-on pago. Contrate-o para ativar na sua loja.',
            code: 'ADDON_NOT_ACTIVE',
            commercialCode,
            clientAddonStatus: status,
          });
        }
      }
      const current = (await client.query(
        'SELECT config FROM public.virtual_store_addons WHERE store_id = $1 AND addon_code = $2',
        [store.id, addonCode],
      )).rows[0];
      let config = body.config && typeof body.config === 'object' ? body.config : (current?.config || {});
      if (addonCode === 'frete-gratis') {
        const freeAboveRaw = config.freeAboveCents;
        const freeAbove = freeAboveRaw === null || freeAboveRaw === undefined ? null : intCents(freeAboveRaw);
        if (freeAbove !== null && (!Number.isInteger(freeAbove) || freeAbove < 0)) {
          return json(res, 400, { error: 'Valor mínimo para frete grátis inválido.' });
        }
        config = { ...config, freeAboveCents: freeAbove };
      }
      const result = await client.query(
        `INSERT INTO public.virtual_store_addons(store_id, addon_code, enabled, config)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (store_id, addon_code) DO UPDATE SET enabled = EXCLUDED.enabled, config = EXCLUDED.config, updated_at = NOW()
         RETURNING addon_code, enabled, config`,
        [store.id, addonCode, enabled, JSON.stringify(config)],
      );
      const row = result.rows[0];
      return json(res, 200, { addon: { addonCode: row.addon_code, enabled: row.enabled, config: row.config || {} } });
    }

    // ---------- Admin ----------
    const serializeAdminSettings = (row) => ({
      defaultFeePercent: Number(row.default_fee_percent),
      minFeeCents: Number(row.min_fee_cents),
      releaseDays: Number(row.release_days),
      mpFeePercent: Number(row.mp_fee_percent ?? 4.99),
      minMarginCents: Number(row.min_margin_cents ?? 50),
      withdrawalFeeCents: Number(row.withdrawal_fee_cents ?? 0),
    });

    if (pathname === '/api/admin/loja-virtual/settings' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const settings = (await client.query('SELECT * FROM public.virtual_store_settings WHERE id = 1')).rows[0];
      return json(res, 200, { settings: serializeAdminSettings(settings) });
    }

    if (pathname === '/api/admin/loja-virtual/settings' && req.method === 'PUT') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const current = (await client.query('SELECT * FROM public.virtual_store_settings WHERE id = 1')).rows[0] || {};
      const feePercent = body.defaultFeePercent === undefined ? Number(current.default_fee_percent ?? 8) : Number(body.defaultFeePercent);
      const minFeeCents = body.minFeeCents === undefined ? Number(current.min_fee_cents ?? 199) : intCents(body.minFeeCents);
      const releaseDays = body.releaseDays === undefined ? Number(current.release_days ?? 7) : intCents(body.releaseDays);
      const mpFeePercent = body.mpFeePercent === undefined ? Number(current.mp_fee_percent ?? 4.99) : Number(body.mpFeePercent);
      const minMarginCents = body.minMarginCents === undefined ? Number(current.min_margin_cents ?? 50) : intCents(body.minMarginCents);
      const withdrawalFeeCents = body.withdrawalFeeCents === undefined
        ? Number(current.withdrawal_fee_cents ?? 0)
        : intCents(body.withdrawalFeeCents);
      if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 50) return json(res, 400, { error: 'Taxa padrão inválida (0 a 50%).' });
      if (!Number.isInteger(minFeeCents) || minFeeCents < 0) return json(res, 400, { error: 'Taxa mínima inválida.' });
      if (!Number.isInteger(releaseDays) || releaseDays < 0 || releaseDays > 90) return json(res, 400, { error: 'Prazo de liberação inválido (0 a 90 dias).' });
      if (!Number.isFinite(mpFeePercent) || mpFeePercent < 0 || mpFeePercent > 30) return json(res, 400, { error: 'Taxa estimada do Mercado Pago inválida (0 a 30%).' });
      if (!Number.isInteger(minMarginCents) || minMarginCents < 0) return json(res, 400, { error: 'Margem mínima inválida.' });
      if (!Number.isInteger(withdrawalFeeCents) || withdrawalFeeCents < 0) return json(res, 400, { error: 'Taxa de saque inválida.' });
      const result = await client.query(
        `INSERT INTO public.virtual_store_settings
           (id, default_fee_percent, min_fee_cents, release_days, mp_fee_percent, min_margin_cents, withdrawal_fee_cents)
         VALUES (1,$1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET default_fee_percent = EXCLUDED.default_fee_percent,
           min_fee_cents = EXCLUDED.min_fee_cents, release_days = EXCLUDED.release_days,
           mp_fee_percent = EXCLUDED.mp_fee_percent, min_margin_cents = EXCLUDED.min_margin_cents,
           withdrawal_fee_cents = EXCLUDED.withdrawal_fee_cents, updated_at = NOW()
         RETURNING *`,
        [feePercent, minFeeCents, releaseDays, mpFeePercent, minMarginCents, withdrawalFeeCents],
      );
      return json(res, 200, { settings: serializeAdminSettings(result.rows[0]) });
    }

    const serializeFeeRule = (row) => ({
      id: row.id, planId: row.plan_id, businessType: row.business_type,
      feePercent: Number(row.fee_percent),
      minFeeCents: row.min_fee_cents === null ? null : Number(row.min_fee_cents),
      releaseDays: row.release_days === null ? null : Number(row.release_days),
      active: row.active,
    });

    if (pathname === '/api/admin/loja-virtual/fee-rules' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const result = await client.query('SELECT * FROM public.store_fee_rules ORDER BY plan_id NULLS LAST, business_type NULLS LAST, created_at');
      return json(res, 200, { rules: result.rows.map(serializeFeeRule) });
    }

    if (pathname === '/api/admin/loja-virtual/fee-rules' && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const feePercent = Number(body.feePercent);
      if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 50) return json(res, 400, { error: 'Taxa inválida (0 a 50%).' });
      const planId = (body.planId || body.plan) ? clean(body.planId || body.plan, 40) : null;
      const businessType = body.businessType ? slugify(body.businessType) : null;
      if (!planId && !businessType) return json(res, 400, { error: 'Informe o plano, o tipo de negócio ou ambos.' });
      if (businessType) {
        const type = (await client.query('SELECT slug FROM public.virtual_store_types WHERE slug = $1', [businessType])).rows[0];
        if (!type) return json(res, 400, { error: 'Tipo de negócio inválido.' });
      }
      const minFeeCents = body.minFeeCents === null || body.minFeeCents === undefined ? null : intCents(body.minFeeCents);
      const releaseDays = body.releaseDays === null || body.releaseDays === undefined ? null : intCents(body.releaseDays);
      if (minFeeCents !== null && (!Number.isInteger(minFeeCents) || minFeeCents < 0)) return json(res, 400, { error: 'Taxa mínima inválida.' });
      if (releaseDays !== null && (!Number.isInteger(releaseDays) || releaseDays < 0 || releaseDays > 90)) return json(res, 400, { error: 'Prazo de liberação inválido.' });
      const result = await client.query(
        `INSERT INTO public.store_fee_rules(plan_id, business_type, fee_percent, min_fee_cents, release_days, active)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [planId, businessType, feePercent, minFeeCents, releaseDays, body.active !== false],
      );
      return json(res, 201, { rule: serializeFeeRule(result.rows[0]) });
    }

    const feeRuleMatch = pathname.match(/^\/api\/admin\/loja-virtual\/fee-rules\/([0-9a-f-]{36})$/i);
    if (feeRuleMatch && req.method === 'PUT') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const current = (await client.query('SELECT * FROM public.store_fee_rules WHERE id = $1', [feeRuleMatch[1]])).rows[0];
      if (!current) return json(res, 404, { error: 'Regra de taxa não encontrada.' });
      const feePercent = body.feePercent === undefined ? Number(current.fee_percent) : Number(body.feePercent);
      if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 50) return json(res, 400, { error: 'Taxa inválida (0 a 50%).' });
      const rawPlan = body.planId === undefined ? body.plan : body.planId;
      const planId = rawPlan === undefined ? current.plan_id : (rawPlan ? clean(rawPlan, 40) : null);
      const businessType = body.businessType === undefined ? current.business_type : (body.businessType ? slugify(body.businessType) : null);
      const minFeeCents = body.minFeeCents === undefined ? current.min_fee_cents : (body.minFeeCents === null ? null : intCents(body.minFeeCents));
      const releaseDays = body.releaseDays === undefined ? current.release_days : (body.releaseDays === null ? null : intCents(body.releaseDays));
      if (minFeeCents !== null && (!Number.isInteger(minFeeCents) || minFeeCents < 0)) return json(res, 400, { error: 'Taxa mínima inválida.' });
      if (releaseDays !== null && (!Number.isInteger(releaseDays) || releaseDays < 0 || releaseDays > 90)) return json(res, 400, { error: 'Prazo de liberação inválido.' });
      const result = await client.query(
        `UPDATE public.store_fee_rules SET plan_id = $2, business_type = $3, fee_percent = $4,
           min_fee_cents = $5, release_days = $6, active = $7, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [current.id, planId, businessType, feePercent, minFeeCents, releaseDays, body.active === undefined ? current.active : body.active === true],
      );
      return json(res, 200, { rule: serializeFeeRule(result.rows[0]) });
    }

    if (feeRuleMatch && req.method === 'DELETE') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const result = await client.query('DELETE FROM public.store_fee_rules WHERE id = $1 RETURNING id', [feeRuleMatch[1]]);
      if (!result.rows[0]) return json(res, 404, { error: 'Regra de taxa não encontrada.' });
      return json(res, 200, { deleted: true });
    }

    if (pathname === '/api/admin/loja-virtual/withdrawals' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const status = clean(url.searchParams.get('status'), 40);
      const result = await client.query(
        `SELECT w.*, s.slug AS store_slug, s.name AS store_name
         FROM public.store_withdrawals w JOIN public.virtual_stores s ON s.id = w.store_id
         ${status ? 'WHERE w.status = $1' : ''}
         ORDER BY w.requested_at DESC LIMIT 200`,
        status ? [status] : [],
      );
      return json(res, 200, { withdrawals: result.rows.map(serializeWithdrawal) });
    }

    const withdrawalActionMatch = pathname.match(/^\/api\/admin\/loja-virtual\/withdrawals\/([0-9a-f-]{36})\/(approve|pay|refuse)$/i);
    if (withdrawalActionMatch && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const action = withdrawalActionMatch[2].toLowerCase();
      const note = clean(body.note, 500) || null;
      if (action === 'refuse' && !note) return json(res, 400, { error: 'Informe o motivo da recusa do saque.' });
      await client.query('BEGIN');
      try {
        const withdrawal = (await client.query(
          'SELECT * FROM public.store_withdrawals WHERE id = $1 FOR UPDATE',
          [withdrawalActionMatch[1]],
        )).rows[0];
        if (!withdrawal) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Saque não encontrado.' });
        }
        if (action === 'approve') {
          if (withdrawal.status !== 'solicitado') {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Só é possível aprovar saques solicitados.' });
          }
          await client.query(
            "UPDATE public.store_withdrawals SET status = 'aprovado', admin_note = COALESCE($2, admin_note), decided_at = NOW(), updated_at = NOW() WHERE id = $1",
            [withdrawal.id, note],
          );
        } else if (action === 'refuse') {
          if (!['solicitado', 'aprovado'].includes(withdrawal.status)) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Este saque já foi decidido.' });
          }
          await client.query(
            "UPDATE public.store_withdrawals SET status = 'recusado', admin_note = $2, decided_at = NOW(), updated_at = NOW() WHERE id = $1",
            [withdrawal.id, note],
          );
        } else if (action === 'pay') {
          if (withdrawal.status !== 'aprovado') {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Aprove o saque antes de marcar como pago.' });
          }
          // Saque Pix manual autorizado: o Admin transfere no banco e
          // registra aqui o comprovante (identificação da transferência).
          const proofReference = clean(body.proofReference, 200);
          const proofNote = clean(body.proofNote, 500) || null;
          if (!proofReference) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: 'Registre a identificação do comprovante Pix (ex.: ID da transferência) para concluir o saque.', code: 'PROOF_REQUIRED' });
          }
          const { settings: paySettings } = await loadFeeContext(client);
          const withdrawalFee = Math.min(Number(withdrawal.amount_cents), Math.max(0, intCents(paySettings.withdrawal_fee_cents) || 0));
          const netPaid = Number(withdrawal.amount_cents) - withdrawalFee;
          await insertWalletEntry(client, {
            store_id: withdrawal.store_id,
            owner_user_id: withdrawal.owner_user_id,
            withdrawal_id: withdrawal.id,
            type: 'saque',
            amount_cents: -netPaid,
            status: 'liberado',
            release_at: new Date().toISOString(),
            description: `Saque Pix para ${withdrawal.pix_key}`,
            provider: 'pix_manual',
            external_ref: proofReference,
            metadata: { decidedBy: profile.id, proofReference, withdrawalFeeCents: withdrawalFee, netPaidCents: netPaid },
          });
          if (withdrawalFee > 0) {
            await insertWalletEntry(client, {
              store_id: withdrawal.store_id,
              owner_user_id: withdrawal.owner_user_id,
              withdrawal_id: withdrawal.id,
              type: 'taxa_psp',
              amount_cents: -withdrawalFee,
              status: 'liberado',
              release_at: new Date().toISOString(),
              description: 'Taxa de saque Pix',
              provider: 'pix_manual',
              external_ref: proofReference,
              psp_fee_cents: withdrawalFee,
              metadata: { decidedBy: profile.id },
            });
          }
          await client.query(
            `UPDATE public.store_withdrawals
             SET status = 'pago', admin_note = COALESCE($2, admin_note),
                 proof_reference = $3, proof_note = $4, provider = 'pix_manual',
                 paid_at = NOW(), updated_at = NOW()
             WHERE id = $1`,
            [withdrawal.id, note, proofReference, proofNote],
          );
          await safeQuery(
            client,
            `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1, $2, $3, 'payment')`,
            [withdrawal.owner_user_id, 'Saque enviado', `Seu saque Pix de ${formatBrl(netPaid)} foi enviado para a sua chave Pix. Comprovante: ${proofReference}.`],
          );
        }
        const updated = (await client.query('SELECT * FROM public.store_withdrawals WHERE id = $1', [withdrawal.id])).rows[0];
        await client.query('COMMIT');
        return json(res, 200, { withdrawal: serializeWithdrawal(updated) });
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
    }


    // Lojistas (Admin): lista completa com gate, saldo e controles.
    if (pathname === '/api/admin/loja-virtual/stores' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const search = clean(url.searchParams.get('search'), 80);
      const result = await client.query(
        `SELECT s.*, p.name AS owner_name, p.email AS owner_email,
                (SELECT COUNT(*)::int FROM public.store_products pr WHERE pr.store_id = s.id AND pr.active) AS products_count,
                (SELECT COUNT(*)::int FROM public.virtual_store_orders o WHERE o.store_id = s.id AND o.payment_status = 'pago') AS paid_orders_count,
                (SELECT COALESCE(SUM(o.total_cents),0)::int FROM public.virtual_store_orders o WHERE o.store_id = s.id AND o.payment_status = 'pago') AS gmv_cents
         FROM public.virtual_stores s JOIN public.profiles p ON p.id = s.owner_user_id
         ${search ? 'WHERE s.name ILIKE $1 OR s.slug ILIKE $1 OR p.email ILIKE $1' : ''}
         ORDER BY s.created_at DESC LIMIT 200`,
        search ? [`%${search}%`] : [],
      );
      const stores = [];
      for (const row of result.rows) {
        const [entitlement, snapshot] = await Promise.all([
          row.is_demo
            ? Promise.resolve({ entitled: true, via: 'demo', addonStatus: null, planId: null })
            : storeEntitlement(client, row.owner_user_id),
          storeWalletSnapshot(client, row.id),
        ]);
        stores.push({
          ...serializeStore(row, { includePrivate: true }),
          ownerName: row.owner_name, ownerEmail: row.owner_email,
          productsCount: Number(row.products_count), paidOrdersCount: Number(row.paid_orders_count),
          gmvCents: Number(row.gmv_cents),
          entitlement,
          suspended: !entitlement.entitled,
          balances: snapshot.balances,
        });
      }
      return json(res, 200, { stores });
    }

    const adminStoreMatch = pathname.match(/^\/api\/admin\/loja-virtual\/stores\/([0-9a-f-]{36})$/i);
    if (adminStoreMatch && req.method === 'PUT') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const store = (await client.query(
        'SELECT * FROM public.virtual_stores WHERE id = $1', [adminStoreMatch[1]],
      )).rows[0];
      if (!store) return json(res, 404, { error: 'Loja não encontrada.' });
      const status = body.status === undefined ? store.status : body.status;
      if (!['active', 'paused'].includes(status)) return json(res, 400, { error: 'Status da loja inválido.' });
      const frozen = body.withdrawalsFrozen === undefined
        ? store.withdrawals_frozen === true : body.withdrawalsFrozen === true;
      const frozenReason = frozen
        ? (clean(body.frozenReason, 300) || store.frozen_reason || 'Congelado pelo Admin da Nextia.')
        : null;
      let holdDays = store.payout_hold_days;
      if (body.payoutHoldDays !== undefined) {
        holdDays = body.payoutHoldDays === null || body.payoutHoldDays === ''
          ? null : intCents(body.payoutHoldDays);
        if (holdDays !== null && (!Number.isInteger(holdDays) || holdDays < 0 || holdDays > 90)) {
          return json(res, 400, { error: 'Prazo de retenção inválido (0 a 90 dias, vazio = padrão).' });
        }
      }
      const result = await client.query(
        `UPDATE public.virtual_stores
         SET status = $2, withdrawals_frozen = $3, frozen_reason = $4,
             payout_hold_days = $5, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [store.id, status, frozen, frozenReason, holdDays],
      );
      await safeQuery(
        client,
        `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'info')`,
        [store.owner_user_id, 'Atualização da sua loja',
          frozen
            ? `Os saques da loja ${store.name} foram congelados: ${frozenReason}`
            : `A loja ${store.name} foi atualizada pela equipe Nextia (status ${status === 'active' ? 'aberta' : 'pausada'}).`],
      );
      return json(res, 200, { store: serializeStore(result.rows[0], { includePrivate: true }) });
    }

    // Pedidos LV (Admin): busca, fila de estorno manual, refund.
    if (pathname === '/api/admin/loja-virtual/orders' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const status = clean(url.searchParams.get('status'), 40);
      const paymentStatus = clean(url.searchParams.get('paymentStatus'), 40);
      const search = clean(url.searchParams.get('search'), 80);
      const refundManual = url.searchParams.get('refundManual') === '1';
      const conditions = [];
      const params = [];
      if (status) { params.push(status); conditions.push(`o.status = $${params.length}`); }
      if (paymentStatus) { params.push(paymentStatus); conditions.push(`o.payment_status = $${params.length}`); }
      if (refundManual) conditions.push('o.refund_manual = TRUE');
      if (search) {
        params.push(`%${search}%`);
        conditions.push(`(o.public_code ILIKE $${params.length} OR s.name ILIKE $${params.length} OR s.slug ILIKE $${params.length} OR bp.email ILIKE $${params.length})`);
      }
      const result = await client.query(
        `SELECT o.*, s.slug AS store_slug, s.name AS store_name,
                bp.name AS buyer_name, bp.email AS buyer_email,
                op.name AS owner_name, op.email AS owner_email
         FROM public.virtual_store_orders o
         JOIN public.virtual_stores s ON s.id = o.store_id
         JOIN public.profiles bp ON bp.id = o.buyer_user_id
         JOIN public.profiles op ON op.id = s.owner_user_id
         ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY o.created_at DESC LIMIT 200`,
        params,
      );
      return json(res, 200, {
        orders: result.rows.map((row) => ({
          ...serializeOrder(row),
          buyerName: row.buyer_name, customerName: row.buyer_name, buyerEmail: row.buyer_email,
          ownerName: row.owner_name, ownerEmail: row.owner_email,
        })),
      });
    }

    const adminRefundMatch = pathname.match(/^\/api\/admin\/loja-virtual\/orders\/([0-9a-f-]{36})\/refund$/i);
    if (adminRefundMatch && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const mode = body.mode === 'manual' ? 'manual' : 'mp';
      const note = clean(body.note, 500) || null;
      const order = (await client.query(
        `SELECT o.*, s.owner_user_id, s.name AS store_name
         FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
         WHERE o.id = $1`,
        [adminRefundMatch[1]],
      )).rows[0];
      if (!order) return json(res, 404, { error: 'Pedido não encontrado.' });
      if (order.payment_status !== 'pago') {
        return json(res, 409, { error: 'Só é possível estornar pedido pago.', code: 'ORDER_NOT_PAID' });
      }
      let refundInfo = { refunded: false, refundManual: true, reason: 'manual_admin' };
      if (mode === 'mp' && order.commercial_order_id) {
        const commercial = (await client.query(
          'SELECT * FROM public.commercial_orders WHERE id = $1', [order.commercial_order_id],
        )).rows[0];
        refundInfo = await attemptMpRefund(deps, commercial);
        if (!refundInfo.refunded && body.force !== true) {
          return json(res, 502, {
            error: 'O Mercado Pago não confirmou o estorno. Tente de novo ou registre o estorno manual (você estorna no MP e confirma aqui).',
            code: 'MP_REFUND_FAILED', reason: refundInfo.reason,
          });
        }
      }
      await client.query('BEGIN');
      try {
        const locked = (await client.query(
          `SELECT o.*, s.owner_user_id FROM public.virtual_store_orders o
           JOIN public.virtual_stores s ON s.id = o.store_id WHERE o.id = $1 FOR UPDATE OF o`,
          [order.id],
        )).rows[0];
        if (locked.payment_status !== 'pago') {
          await client.query('ROLLBACK');
          return json(res, 409, { error: 'Este pedido já foi estornado.' });
        }
        await reverseOrderLedger(client, locked, { provider: 'mercadopago', externalRef: `admin:${profile.id}` });
        await restoreOrderStock(client, locked);
        await adjustCouponUsage(client, locked, -1);
        await client.query(
          `UPDATE public.virtual_store_orders
           SET status = 'cancelado', payment_status = 'estornado', psp_status = 'estornado',
               refund_manual = FALSE,
               status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [locked.id, JSON.stringify([historyEntry('cancelado', 'admin', {
            reason: mode === 'manual' ? 'estorno_manual_admin' : 'estorno_mp_admin', note,
          })])],
        );
        if (locked.commercial_order_id) {
          await safeQuery(
            client,
            "UPDATE public.commercial_orders SET status = 'refunded', updated_at = NOW() WHERE id = $1",
            [locked.commercial_order_id],
          );
          await safeQuery(
            client,
            "UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1",
            [locked.commercial_order_id],
          );
        }
        await client.query('COMMIT');
      } catch (cause) {
        await client.query('ROLLBACK');
        throw cause;
      }
      await safeQuery(
        client,
        `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,'payment'), ($4,$5,$6,'payment')`,
        [
          order.owner_user_id, 'Venda estornada',
          `O pedido ${order.public_code} foi estornado pela equipe Nextia e o valor saiu da sua carteira.`,
          order.buyer_user_id, 'Pedido estornado',
          `O pagamento do pedido ${order.public_code} foi estornado. O valor volta para a forma de pagamento original.`,
        ],
      );
      return json(res, 200, {
        refunded: true, mode, orderId: order.id,
        mpRefunded: refundInfo.refunded === true,
      });
    }

    if (pathname === '/api/admin/loja-virtual/reports' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
      const type = slugify(url.searchParams.get('type'));
      const typeFilter = type ? 'AND s.business_type = $2' : '';
      const params = type ? [String(days), type] : [String(days)];
      const [summary, stores, byType] = await Promise.all([
        client.query(
          `SELECT COALESCE(SUM(o.total_cents), 0)::int AS gmv_cents, COALESCE(SUM(o.fee_cents), 0)::int AS fees_cents,
                  COUNT(*)::int AS orders_count
           FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
           WHERE o.payment_status = 'pago' AND o.paid_at >= NOW() - ($1 || ' days')::interval ${typeFilter}`,
          params,
        ),
        client.query(
          `SELECT s.slug, s.name, s.business_type AS type, COUNT(o.id)::int AS orders,
                  COALESCE(SUM(o.total_cents), 0)::int AS gmv_cents,
                  COALESCE(SUM(o.fee_cents), 0)::int AS fees_cents,
                  COALESCE(SUM(o.net_cents), 0)::int AS net_cents
           FROM public.virtual_stores s
           LEFT JOIN public.virtual_store_orders o ON o.store_id = s.id
             AND o.payment_status = 'pago' AND o.paid_at >= NOW() - ($1 || ' days')::interval
           ${type ? 'WHERE s.business_type = $2' : ''}
           GROUP BY s.slug, s.name, s.business_type ORDER BY gmv_cents DESC`,
          params,
        ),
        client.query(
          `SELECT s.business_type AS type, COUNT(o.id)::int AS orders,
                  COALESCE(SUM(o.total_cents), 0)::int AS gmv_cents,
                  COALESCE(SUM(o.fee_cents), 0)::int AS fees_cents
           FROM public.virtual_store_orders o JOIN public.virtual_stores s ON s.id = o.store_id
           WHERE o.payment_status = 'pago' AND o.paid_at >= NOW() - ($1 || ' days')::interval ${typeFilter}
           GROUP BY s.business_type ORDER BY gmv_cents DESC`,
          params,
        ),
      ]);
      // Métricas de operação/custódia (passivo com lojistas, saques
      // pendentes, lojas, conversão carrinho->pedido, estornos).
      const [custody, pendingWithdrawals, storeCounts, funnel, reversals, addonsCount] = await Promise.all([
        client.query(
          `SELECT COALESCE(SUM(amount_cents),0)::int AS total_cents,
                  COALESCE(SUM(amount_cents) FILTER (WHERE status = 'pendente' AND release_at > NOW()),0)::int AS pending_cents
           FROM public.store_wallet_entries WHERE status <> 'estornado'`,
        ).catch(() => ({ rows: [{ total_cents: 0, pending_cents: 0 }] })),
        client.query(
          `SELECT COUNT(*)::int AS total, COALESCE(SUM(amount_cents),0)::int AS total_cents,
                  MIN(requested_at) AS oldest_at
           FROM public.store_withdrawals WHERE status IN ('solicitado', 'aprovado')`,
        ).catch(() => ({ rows: [{ total: 0, total_cents: 0, oldest_at: null }] })),
        client.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE status = 'active' AND NOT is_demo)::int AS active,
                  COUNT(*) FILTER (WHERE status = 'paused')::int AS paused,
                  COUNT(*) FILTER (WHERE is_demo)::int AS demo
           FROM public.virtual_stores`,
        ).catch(() => ({ rows: [{ total: 0, active: 0, paused: 0, demo: 0 }] })),
        client.query(
          `SELECT
             (SELECT COUNT(*)::int FROM public.store_carts
               WHERE created_at >= NOW() - ($1 || ' days')::interval) AS carts,
             (SELECT COUNT(*)::int FROM public.store_carts
               WHERE status = 'convertido' AND created_at >= NOW() - ($1 || ' days')::interval) AS carts_converted,
             (SELECT COUNT(*)::int FROM public.virtual_store_orders
               WHERE created_at >= NOW() - ($1 || ' days')::interval) AS orders_created,
             (SELECT COUNT(*)::int FROM public.virtual_store_orders
               WHERE refund_manual = TRUE) AS refund_manual_pending`,
          [String(days)],
        ).catch(() => ({ rows: [{ carts: 0, carts_converted: 0, orders_created: 0, refund_manual_pending: 0 }] })),
        client.query(
          `SELECT
             COUNT(*) FILTER (WHERE type = 'chargeback')::int AS chargebacks,
             COUNT(*) FILTER (WHERE type = 'estorno')::int AS refunds
           FROM public.store_wallet_entries
           WHERE created_at >= NOW() - ($1 || ' days')::interval`,
          [String(days)],
        ).catch(() => ({ rows: [{ chargebacks: 0, refunds: 0 }] })),
        client.query(
          `SELECT addon_code, COUNT(*)::int AS total FROM public.client_addons
           WHERE status = 'active' AND addon_code LIKE 'addon-loja%'
           GROUP BY addon_code`,
        ).catch(() => ({ rows: [] })),
      ]);
      const custodyTotal = Number(custody.rows[0].total_cents);
      const custodyPending = Number(custody.rows[0].pending_cents);
      return json(res, 200, {
        periodDays: days,
        metrics: {
          custodyCents: custodyTotal,
          custodyPendingCents: custodyPending,
          custodyAvailableCents: custodyTotal - custodyPending,
          pendingWithdrawalsCount: Number(pendingWithdrawals.rows[0].total),
          pendingWithdrawalsCents: Number(pendingWithdrawals.rows[0].total_cents),
          pendingWithdrawalsOldestAt: pendingWithdrawals.rows[0].oldest_at,
          storesTotal: Number(storeCounts.rows[0].total),
          storesActive: Number(storeCounts.rows[0].active),
          storesPaused: Number(storeCounts.rows[0].paused),
          storesDemo: Number(storeCounts.rows[0].demo),
          cartsCount: Number(funnel.rows[0].carts),
          cartsConverted: Number(funnel.rows[0].carts_converted),
          cartConversionPercent: Number(funnel.rows[0].carts) > 0
            ? Math.round((Number(funnel.rows[0].carts_converted) / Number(funnel.rows[0].carts)) * 1000) / 10
            : null,
          ordersCreated: Number(funnel.rows[0].orders_created),
          refundManualPending: Number(funnel.rows[0].refund_manual_pending),
          chargebacksCount: Number(reversals.rows[0].chargebacks),
          refundsCount: Number(reversals.rows[0].refunds),
          activeStoreAddons: Object.fromEntries(
            addonsCount.rows.map((row) => [row.addon_code, Number(row.total)]),
          ),
        },
        gmvCents: Number(summary.rows[0].gmv_cents),
        feesCents: Number(summary.rows[0].fees_cents),
        ordersCount: Number(summary.rows[0].orders_count),
        stores: stores.rows.map((row) => ({
          slug: row.slug, name: row.name, type: row.type, orders: Number(row.orders),
          gmvCents: Number(row.gmv_cents), feesCents: Number(row.fees_cents), netCents: Number(row.net_cents),
        })),
        byType: byType.rows.map((row) => ({
          type: row.type, orders: Number(row.orders),
          gmvCents: Number(row.gmv_cents), feesCents: Number(row.fees_cents),
        })),
      });
    }

    // Tipos (Admin)
    if (pathname === '/api/admin/loja-virtual/types' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const result = await client.query('SELECT * FROM public.virtual_store_types ORDER BY sort_order, label');
      return json(res, 200, {
        types: result.rows.map((row) => ({ slug: row.slug, label: row.label, iconName: row.icon_name, sortOrder: row.sort_order, active: row.active })),
      });
    }

    if (pathname === '/api/admin/loja-virtual/types' && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const label = clean(body.label, 80);
      const slug = slugify(body.slug || label);
      if (!slug || label.length < 2) return json(res, 400, { error: 'Informe o nome do tipo de negócio.' });
      const result = await client.query(
        `INSERT INTO public.virtual_store_types(slug, label, icon_name, sort_order, active)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (slug) DO UPDATE SET label = EXCLUDED.label, icon_name = EXCLUDED.icon_name,
           sort_order = EXCLUDED.sort_order, active = EXCLUDED.active, updated_at = NOW()
         RETURNING *`,
        [slug, label, clean(body.iconName, 40) || null, intCents(body.sortOrder) || 0, body.active !== false],
      );
      const row = result.rows[0];
      return json(res, 201, { type: { slug: row.slug, label: row.label, iconName: row.icon_name, sortOrder: row.sort_order, active: row.active } });
    }

    const adminTypeMatch = pathname.match(/^\/api\/admin\/loja-virtual\/types\/([a-z0-9-]+)$/);
    if (adminTypeMatch && req.method === 'PUT') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const current = (await client.query('SELECT * FROM public.virtual_store_types WHERE slug = $1', [adminTypeMatch[1]])).rows[0];
      if (!current) return json(res, 404, { error: 'Tipo de negócio não encontrado.' });
      const result = await client.query(
        `UPDATE public.virtual_store_types SET label = $2, icon_name = $3, sort_order = $4, active = $5, updated_at = NOW()
         WHERE slug = $1 RETURNING *`,
        [
          current.slug,
          body.label === undefined ? current.label : clean(body.label, 80),
          body.iconName === undefined ? current.icon_name : (clean(body.iconName, 40) || null),
          body.sortOrder === undefined ? current.sort_order : (intCents(body.sortOrder) || 0),
          body.active === undefined ? current.active : body.active === true,
        ],
      );
      const row = result.rows[0];
      return json(res, 200, { type: { slug: row.slug, label: row.label, iconName: row.icon_name, sortOrder: row.sort_order, active: row.active } });
    }

    if (adminTypeMatch && req.method === 'DELETE') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      // Desativação lógica: lojas/modelos existentes mantêm a referência.
      const result = await client.query(
        'UPDATE public.virtual_store_types SET active = FALSE, updated_at = NOW() WHERE slug = $1 RETURNING slug',
        [adminTypeMatch[1]],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Tipo de negócio não encontrado.' });
      return json(res, 200, { deleted: true, soft: true });
    }

    // Modelos visuais (Admin)
    const serializeTemplate = (row) => ({
      id: row.id, slug: row.slug, businessType: row.business_type, name: row.name,
      description: row.description || '', palette: row.palette || {}, cardLayout: row.card_layout,
      iconSet: row.icon_set, heroStyle: row.hero_style, coverPhotoUrl: row.cover_photo_url || '',
      sortOrder: row.sort_order, active: row.active,
    });

    if (pathname === '/api/admin/loja-virtual/templates' && req.method === 'GET') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const result = await client.query('SELECT * FROM public.virtual_store_templates ORDER BY business_type, sort_order, name');
      return json(res, 200, { templates: result.rows.map(serializeTemplate) });
    }

    if (pathname === '/api/admin/loja-virtual/templates' && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const name = clean(body.name, 100);
      const businessType = slugify(body.businessType);
      const slug = slugify(body.slug || name);
      const cardLayout = ['grade', 'lista', 'destaque', 'mosaico'].includes(body.cardLayout) ? body.cardLayout : 'grade';
      if (!slug || name.length < 2) return json(res, 400, { error: 'Informe o nome do modelo.' });
      const type = (await client.query('SELECT slug FROM public.virtual_store_types WHERE slug = $1', [businessType])).rows[0];
      if (!type) return json(res, 400, { error: 'Tipo de negócio inválido.' });
      const result = await client.query(
        `INSERT INTO public.virtual_store_templates
           (slug, business_type, name, description, palette, card_layout, icon_set, hero_style, cover_photo_url, sort_order, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (slug) DO UPDATE SET business_type = EXCLUDED.business_type, name = EXCLUDED.name,
           description = EXCLUDED.description, palette = EXCLUDED.palette, card_layout = EXCLUDED.card_layout,
           icon_set = EXCLUDED.icon_set, hero_style = EXCLUDED.hero_style, cover_photo_url = EXCLUDED.cover_photo_url,
           sort_order = EXCLUDED.sort_order, active = EXCLUDED.active, updated_at = NOW()
         RETURNING *`,
        [
          slug, businessType, name, clean(body.description, 500),
          JSON.stringify(body.palette && typeof body.palette === 'object' ? body.palette : {}),
          cardLayout, clean(body.iconSet, 40) || 'padrao', clean(body.heroStyle, 40) || 'simples',
          cleanPhotoUrl(body.coverPhotoUrl, 'Foto de capa'), intCents(body.sortOrder) || 0, body.active !== false,
        ],
      );
      return json(res, 201, { template: serializeTemplate(result.rows[0]) });
    }

    const adminTemplateMatch = pathname.match(/^\/api\/admin\/loja-virtual\/templates\/([0-9a-f-]{36})$/i);
    if (adminTemplateMatch && req.method === 'PUT') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const body = await readJson(req);
      const current = (await client.query('SELECT * FROM public.virtual_store_templates WHERE id = $1', [adminTemplateMatch[1]])).rows[0];
      if (!current) return json(res, 404, { error: 'Modelo não encontrado.' });
      const cardLayout = body.cardLayout === undefined ? current.card_layout
        : (['grade', 'lista', 'destaque', 'mosaico'].includes(body.cardLayout) ? body.cardLayout : null);
      if (!cardLayout) return json(res, 400, { error: 'Layout de cartões inválido (grade, lista, destaque ou mosaico).' });
      const result = await client.query(
        `UPDATE public.virtual_store_templates
         SET name = $2, description = $3, palette = $4, card_layout = $5, icon_set = $6, hero_style = $7,
             cover_photo_url = $8, sort_order = $9, active = $10, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          current.id,
          body.name === undefined ? current.name : clean(body.name, 100),
          body.description === undefined ? current.description : clean(body.description, 500),
          JSON.stringify(body.palette === undefined ? (current.palette || {}) : (body.palette && typeof body.palette === 'object' ? body.palette : {})),
          cardLayout,
          body.iconSet === undefined ? current.icon_set : (clean(body.iconSet, 40) || 'padrao'),
          body.heroStyle === undefined ? current.hero_style : (clean(body.heroStyle, 40) || 'simples'),
          body.coverPhotoUrl === undefined ? current.cover_photo_url : cleanPhotoUrl(body.coverPhotoUrl, 'Foto de capa'),
          body.sortOrder === undefined ? current.sort_order : (intCents(body.sortOrder) || 0),
          body.active === undefined ? current.active : body.active === true,
        ],
      );
      return json(res, 200, { template: serializeTemplate(result.rows[0]) });
    }

    if (adminTemplateMatch && req.method === 'DELETE') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const result = await client.query(
        'UPDATE public.virtual_store_templates SET active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id',
        [adminTemplateMatch[1]],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Modelo não encontrado.' });
      return json(res, 200, { deleted: true, soft: true });
    }

    // Reconciliação: pedidos aguardando pagamento há mais de 15 minutos.
    if (pathname === '/api/admin/loja-virtual/reconcile' && req.method === 'POST') {
      const profile = await requireAdmin(deps, req, client, res);
      if (!profile) return;
      const pending = (await client.query(
        `SELECT id, public_code, commercial_order_id, total_cents, created_at
         FROM public.virtual_store_orders
         WHERE status = 'aguardando_pagamento' AND commercial_order_id IS NOT NULL
           AND created_at < NOW() - INTERVAL '15 minutes'
         ORDER BY created_at ASC LIMIT 50`,
      )).rows;
      const mpConfig = typeof deps.mercadoPagoConfig === 'function' ? deps.mercadoPagoConfig() : null;
      if (!mpConfig?.configured) {
        return json(res, 200, {
          checked: 0,
          confirmed: 0,
          pending: pending.length,
          orders: pending.map((row) => ({ id: row.id, publicCode: row.public_code, totalCents: Number(row.total_cents), createdAt: row.created_at })),
          note: 'Mercado Pago não configurado: nenhum pedido foi confirmado; a lista acima aguarda pagamento/webhook.',
        });
      }
      let confirmed = 0;
      let mirrored = 0;
      const results = [];
      // Fase 2 da conciliação: pedidos pagos recentes são reconsultados
      // no MP para espelhar estornos/contestações que o webhook perdeu.
      const paidRecent = (await client.query(
        `SELECT id, public_code, commercial_order_id, total_cents, psp_payment_id
         FROM public.virtual_store_orders
         WHERE payment_status = 'pago' AND commercial_order_id IS NOT NULL
           AND paid_at >= NOW() - INTERVAL '30 days'
         ORDER BY paid_at DESC LIMIT 50`,
      )).rows;
      for (const order of paidRecent) {
        try {
          const search = await deps.fetchWithTimeout(
            `${mpApiBaseUrl()}/v1/payments/search?external_reference=${encodeURIComponent(`order:${order.commercial_order_id}`)}&sort=date_created&criteria=desc&limit=5`,
            { headers: { Authorization: `Bearer ${mpConfig.accessToken}` } },
          );
          if (!search.ok) continue;
          const data = await search.json().catch(() => ({}));
          const payments = Array.isArray(data.results) ? data.results : [];
          const reversed = payments.find((payment) => ['refunded', 'charged_back'].includes(payment.status));
          if (!reversed) continue;
          await client.query('BEGIN');
          try {
            const outcome = await handleVirtualStoreMpPaymentUpdate(client, {
              commercialOrderId: order.commercial_order_id,
              providerData: reversed,
              paymentId: String(reversed.id),
            });
            await client.query('COMMIT');
            if (outcome.ok) mirrored += 1;
            results.push({ id: order.id, publicCode: order.public_code, result: `espelhado_${reversed.status}` });
          } catch (cause) {
            await client.query('ROLLBACK');
            results.push({ id: order.id, publicCode: order.public_code, result: `erro: ${cause.message || cause}` });
          }
        } catch (cause) {
          results.push({ id: order.id, publicCode: order.public_code, result: `erro: ${cause.message || cause}` });
        }
      }
      for (const order of pending) {
        try {
          const search = await deps.fetchWithTimeout(
            `${mpApiBaseUrl()}/v1/payments/search?external_reference=${encodeURIComponent(`order:${order.commercial_order_id}`)}&sort=date_created&criteria=desc&limit=5`,
            { headers: { Authorization: `Bearer ${mpConfig.accessToken}` } },
          );
          if (!search.ok) {
            results.push({ id: order.id, publicCode: order.public_code, result: `mp_http_${search.status}` });
            continue;
          }
          const data = await search.json().catch(() => ({}));
          const approved = (Array.isArray(data.results) ? data.results : []).find(
            (payment) => payment.status === 'approved' && payment.currency_id === 'BRL'
              && Math.round(Number(payment.transaction_amount) * 100) === Number(order.total_cents),
          );
          if (!approved) {
            results.push({ id: order.id, publicCode: order.public_code, result: 'sem_pagamento_aprovado' });
            continue;
          }
          await client.query('BEGIN');
          try {
            const parsedFees = parseMpPaymentFees(approved);
            const outcome = await confirmVirtualStoreOrderPayment(client, {
              commercialOrderId: order.commercial_order_id,
              paymentId: String(approved.id),
              psp: {
                mpFeeCents: parsedFees.mpFeeCents,
                moneyReleaseDate: parsedFees.moneyReleaseDate,
                externalRef: String(approved.id),
              },
            });
            await client.query('COMMIT');
            if (outcome.ok && !outcome.already_processed) confirmed += 1;
            results.push({ id: order.id, publicCode: order.public_code, result: outcome.ok ? 'confirmado' : (outcome.reason || 'nao_confirmado') });
          } catch (cause) {
            await client.query('ROLLBACK');
            results.push({ id: order.id, publicCode: order.public_code, result: `erro: ${cause.message || cause}` });
          }
        } catch (cause) {
          results.push({ id: order.id, publicCode: order.public_code, result: `erro: ${cause.message || cause}` });
        }
      }
      return json(res, 200, { checked: pending.length, confirmed, mirrored, orders: results });
    }

    return json(res, 404, { error: 'Rota da loja virtual não encontrada.' });
  } catch (cause) {
    if (cause?.statusCode) {
      return json(res, cause.statusCode, {
        error: cause.message, code: cause.code,
        ...(cause.commercialCode ? { commercialCode: cause.commercialCode } : {}),
        ...(cause.clientAddonStatus !== undefined ? { clientAddonStatus: cause.clientAddonStatus } : {}),
        ...(cause.productId ? { productId: cause.productId } : {}),
        ...(cause.variationLabel ? { variationLabel: cause.variationLabel } : {}),
      });
    }
    throw cause;
  } finally {
    await client.end();
  }
}
