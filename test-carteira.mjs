// Testes locais da Loja Virtual + Carteira Digital Nextia: sem rede, sem
// banco, sem dinheiro real. Importa apenas as funções puras de
// loja-virtual-api.js (import sem efeitos colaterais).
import assert from 'node:assert/strict';
import {
  resolveStoreFee,
  computeStoreOrderTotals,
  walletBalances,
  buildPaymentEntries,
  buildReversalEntries,
  validateWithdrawal,
  validateStoreOrderTransition,
  isLojaVirtualApiPath,
} from './loja-virtual-api.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const settings = { default_fee_percent: 10, min_fee_cents: 199, release_days: 7 };
const rules = [
  { id: 'r-business', plan_id: 'business', business_type: null, fee_percent: 7, min_fee_cents: null, release_days: null, active: true },
  { id: 'r-pro', plan_id: 'pro', business_type: null, fee_percent: 9, min_fee_cents: null, release_days: null, active: true },
  { id: 'r-alimentos', plan_id: null, business_type: 'alimentos-delivery', fee_percent: 8, min_fee_cents: null, release_days: 3, active: true },
  { id: 'r-business-alimentos', plan_id: 'business', business_type: 'alimentos-delivery', fee_percent: 6, min_fee_cents: 149, release_days: 2, active: true },
  { id: 'r-inativa', plan_id: 'start', business_type: null, fee_percent: 1, min_fee_cents: null, release_days: null, active: false },
];

// ===== resolveStoreFee =====

check('taxa padrão 10% com fee+net=gross', () => {
  const fee = resolveStoreFee({ grossCents: 10000, settings, rules, planId: null, businessType: 'moda-vestuario' });
  assert.equal(fee.feePercent, 10);
  assert.equal(fee.feeCents, 1000);
  assert.equal(fee.netCents, 9000);
  assert.equal(fee.feeCents + fee.netCents, 10000);
  assert.equal(fee.releaseDays, 7);
});

check('regra plano+tipo vence tipo e plano', () => {
  const fee = resolveStoreFee({ grossCents: 10000, settings, rules, planId: 'business', businessType: 'alimentos-delivery' });
  assert.equal(fee.ruleId, 'r-business-alimentos');
  assert.equal(fee.feePercent, 6);
  assert.equal(fee.feeCents, 600);
  assert.equal(fee.releaseDays, 2);
  assert.equal(fee.feeCents + fee.netCents, 10000);
});

check('regra de tipo vence regra de plano', () => {
  const fee = resolveStoreFee({ grossCents: 10000, settings, rules, planId: 'pro', businessType: 'alimentos-delivery' });
  assert.equal(fee.ruleId, 'r-alimentos');
  assert.equal(fee.feePercent, 8);
  assert.equal(fee.releaseDays, 3);
});

check('regra de plano aplica sem regra de tipo', () => {
  const fee = resolveStoreFee({ grossCents: 20000, settings, rules, planId: 'business', businessType: 'pet-shop' });
  assert.equal(fee.ruleId, 'r-business');
  assert.equal(fee.feeCents, 1400);
  assert.equal(fee.netCents, 18600);
});

check('regra inativa é ignorada', () => {
  const fee = resolveStoreFee({ grossCents: 10000, settings, rules, planId: 'start', businessType: 'pet-shop' });
  assert.equal(fee.feePercent, 10);
});

check('piso minFee em pedido pequeno', () => {
  const fee = resolveStoreFee({ grossCents: 1000, settings, rules, planId: null, businessType: 'moda-vestuario' });
  assert.equal(fee.feeCents, 199); // 10% de 1000 = 100 < piso 199
  assert.equal(fee.netCents, 801);
  assert.equal(fee.feeCents + fee.netCents, 1000);
});

check('fee nunca excede o bruto', () => {
  const fee = resolveStoreFee({ grossCents: 150, settings, rules, planId: null, businessType: 'moda-vestuario' });
  assert.equal(fee.feeCents, 150);
  assert.equal(fee.netCents, 0);
});

check('fee+net=gross em vários cenários', () => {
  for (const gross of [1, 99, 500, 1999, 12345, 999999]) {
    for (const planId of [null, 'start', 'pro', 'business']) {
      for (const businessType of ['moda-vestuario', 'alimentos-delivery', 'pet-shop']) {
        const fee = resolveStoreFee({ grossCents: gross, settings, rules, planId, businessType });
        assert.equal(fee.feeCents + fee.netCents, gross, `gross=${gross} plan=${planId} type=${businessType}`);
        assert.ok(fee.feeCents >= 0 && fee.feeCents <= gross);
        assert.ok(fee.netCents >= 0);
      }
    }
  }
});

// ===== computeStoreOrderTotals =====

check('totais básicos com frete', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 5000, qty: 2 }, { unitPriceCents: 1000, qty: 1 }],
    deliveryFeeCents: 990,
    coupon: null,
    freeAboveCents: null,
    deliveryMode: 'entrega',
  });
  assert.deepEqual(totals.errors, []);
  assert.equal(totals.subtotalCents, 11000);
  assert.equal(totals.discountCents, 0);
  assert.equal(totals.deliveryFeeCents, 990);
  assert.equal(totals.totalCents, 11990);
});

check('cupom percentual', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 10000, qty: 1 }],
    deliveryFeeCents: 500,
    coupon: { discount_type: 'percent', value: 10, min_order_cents: 0, active: true },
    freeAboveCents: null,
    deliveryMode: 'entrega',
  });
  assert.equal(totals.discountCents, 1000);
  assert.equal(totals.totalCents, 9500);
});

check('cupom fixo limitado ao subtotal', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 3000, qty: 1 }],
    deliveryFeeCents: 0,
    coupon: { discount_type: 'fixed', value: 5000, min_order_cents: 0, active: true },
    freeAboveCents: null,
    deliveryMode: 'entrega',
  });
  assert.equal(totals.discountCents, 3000);
  assert.equal(totals.totalCents, 0);
});

check('cupom abaixo do pedido mínimo gera erro e sem desconto', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 2000, qty: 1 }],
    deliveryFeeCents: 0,
    coupon: { discount_type: 'percent', value: 20, min_order_cents: 5000, active: true },
    freeAboveCents: null,
    deliveryMode: 'entrega',
  });
  assert.equal(totals.discountCents, 0);
  assert.ok(totals.errors.length > 0);
});

check('cupom expirado gera erro', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 2000, qty: 1 }],
    deliveryFeeCents: 0,
    coupon: { discount_type: 'fixed', value: 500, min_order_cents: 0, active: true, expires_at: '2020-01-01T00:00:00Z' },
    freeAboveCents: null,
    deliveryMode: 'entrega',
    now: '2026-12-20T00:00:00Z',
  });
  assert.equal(totals.discountCents, 0);
  assert.ok(totals.errors.some((message) => message.includes('expirou')));
});

check('frete grátis acima do valor configurado (após desconto)', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 25000, qty: 1 }],
    deliveryFeeCents: 990,
    coupon: { discount_type: 'percent', value: 10, min_order_cents: 0, active: true },
    freeAboveCents: 20000,
    deliveryMode: 'entrega',
  });
  assert.equal(totals.discountCents, 2500);
  assert.equal(totals.deliveryFeeCents, 0); // 22500 >= 20000
  assert.equal(totals.totalCents, 22500);
});

check('sem frete grátis abaixo do valor', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 15000, qty: 1 }],
    deliveryFeeCents: 990,
    coupon: null,
    freeAboveCents: 20000,
    deliveryMode: 'entrega',
  });
  assert.equal(totals.deliveryFeeCents, 990);
});

check('retirada zera o frete', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 15000, qty: 1 }],
    deliveryFeeCents: 990,
    coupon: null,
    freeAboveCents: null,
    deliveryMode: 'retirada',
  });
  assert.equal(totals.deliveryFeeCents, 0);
  assert.equal(totals.totalCents, 15000);
});

check('qty inválida e preço inválido geram erros', () => {
  const totals = computeStoreOrderTotals({
    items: [{ unitPriceCents: 1000, qty: 0 }, { unitPriceCents: 0, qty: 1 }],
    deliveryFeeCents: 0,
    coupon: null,
    freeAboveCents: null,
    deliveryMode: 'entrega',
  });
  assert.ok(totals.errors.length >= 2);
});

// ===== Ledger: pagamento, liberação, saque, estorno =====

const paidAt = new Date('2026-12-20T12:00:00Z');
const order = {
  id: 'order-1', store_id: 'store-1', owner_user_id: 'owner-1',
  public_code: 'LV-000001', total_cents: 10000, paymentId: 'pay-1',
};
const fee = resolveStoreFee({ grossCents: 10000, settings, rules, planId: 'business', businessType: 'moda-vestuario' });
const paymentEntries = buildPaymentEntries({ order, fee, paidAt });

check('pagamento gera venda + taxa pendentes com release_at', () => {
  assert.equal(paymentEntries.length, 2);
  const venda = paymentEntries.find((entry) => entry.type === 'venda');
  const taxa = paymentEntries.find((entry) => entry.type === 'taxa');
  assert.equal(venda.amount_cents, 10000);
  assert.equal(venda.status, 'pendente');
  assert.equal(taxa.amount_cents, -700);
  assert.equal(taxa.status, 'pendente');
  assert.equal(venda.release_at, '2026-12-27T12:00:00.000Z'); // +7 dias
  assert.equal(venda.amount_cents + taxa.amount_cents, fee.netCents);
});

check('antes da liberação o saldo fica pendente', () => {
  const balances = walletBalances(paymentEntries, [], new Date('2026-12-21T12:00:00Z'));
  assert.equal(balances.availableCents, 0);
  assert.equal(balances.pendingCents, 9300);
  assert.equal(balances.withdrawableCents, 0);
});

check('após release_at o saldo fica disponível', () => {
  const balances = walletBalances(paymentEntries, [], new Date('2026-12-28T12:00:00Z'));
  assert.equal(balances.availableCents, 9300);
  assert.equal(balances.pendingCents, 0);
  assert.equal(balances.withdrawableCents, 9300);
});

check('saque solicitado reserva saldo; pago sai do ledger', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const requested = walletBalances(paymentEntries, [{ amount_cents: 5000, status: 'solicitado' }], now);
  assert.equal(requested.reservedCents, 5000);
  assert.equal(requested.withdrawableCents, 4300);

  const withSaqueEntry = [
    ...paymentEntries,
    { type: 'saque', amount_cents: -5000, status: 'liberado', release_at: now.toISOString() },
  ];
  const paid = walletBalances(withSaqueEntry, [{ amount_cents: 5000, status: 'pago' }], now);
  assert.equal(paid.availableCents, 4300);
  assert.equal(paid.reservedCents, 0);
  assert.equal(paid.withdrawableCents, 4300);
});

check('saque válido passa; inválidos são bloqueados', () => {
  assert.deepEqual(validateWithdrawal({ amountCents: 5000, withdrawableCents: 9300, pixKey: 'loja@exemplo.com' }), []);
  assert.ok(validateWithdrawal({ amountCents: 99999, withdrawableCents: 9300, pixKey: 'loja@exemplo.com' }).length > 0);
  assert.ok(validateWithdrawal({ amountCents: 500, withdrawableCents: 9300, pixKey: 'loja@exemplo.com' }).length > 0); // abaixo de R$ 10
  assert.ok(validateWithdrawal({ amountCents: 5000, withdrawableCents: 9300, pixKey: '' }).length > 0);
  assert.ok(validateWithdrawal({ amountCents: 0, withdrawableCents: 9300, pixKey: 'loja@exemplo.com' }).length > 0);
});

check('estorno reverte o pedido: soma das entries = 0 e saldo volta a zero', () => {
  const reversal = buildReversalEntries(paymentEntries, { reversedAt: new Date('2026-12-22T12:00:00Z') });
  assert.equal(reversal.length, 2);
  assert.equal(reversal.find((entry) => entry.type === 'estorno').amount_cents, -10000);
  assert.equal(reversal.find((entry) => entry.type === 'estorno_taxa').amount_cents, 700);
  assert.ok(reversal.every((entry) => entry.status === 'liberado'));

  const all = [...paymentEntries, ...reversal];
  const sum = all.reduce((total, entry) => total + entry.amount_cents, 0);
  assert.equal(sum, 0);

  // Após a data de liberação original, disponível e pendente zeram.
  const afterRelease = walletBalances(all, [], new Date('2026-12-28T12:00:00Z'));
  assert.equal(afterRelease.availableCents, 0);
  assert.equal(afterRelease.pendingCents, 0);

  // Comportamento do DB no estorno: release_at dos originais é antecipado
  // para o instante do estorno, anulando o saldo já no ato.
  const reversedAtDb = all.map((entry) => (
    entry.status === 'pendente' ? { ...entry, release_at: '2026-12-22T12:00:00.000Z' } : entry
  ));
  const atReversal = walletBalances(reversedAtDb, [], new Date('2026-12-22T12:00:00Z'));
  assert.equal(atReversal.availableCents, 0);
  assert.equal(atReversal.pendingCents, 0);
});

check('lançamentos estornados não contam no saldo', () => {
  const balances = walletBalances([
    { type: 'venda', amount_cents: 10000, status: 'estornado', release_at: null },
    { type: 'venda', amount_cents: 2000, status: 'liberado', release_at: null },
  ], [], new Date('2026-12-28T12:00:00Z'));
  assert.equal(balances.availableCents, 2000);
});

// ===== Transições de status =====

check('transições válidas do fluxo do pedido', () => {
  // Frente D: pedido não pago não avança ('recebido' nasce do pagamento)
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'recebido'), false);
  assert.equal(validateStoreOrderTransition('recebido', 'separando'), true);
  assert.equal(validateStoreOrderTransition('separando', 'enviado'), true);
  assert.equal(validateStoreOrderTransition('enviado', 'entregue'), true);
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'cancelado'), true);
  assert.equal(validateStoreOrderTransition('recebido', 'cancelado'), true);
  assert.equal(validateStoreOrderTransition('separando', 'cancelado'), true);
});

check('transições inválidas são bloqueadas', () => {
  assert.equal(validateStoreOrderTransition('enviado', 'cancelado'), false);
  assert.equal(validateStoreOrderTransition('entregue', 'cancelado'), false);
  assert.equal(validateStoreOrderTransition('cancelado', 'recebido'), false);
  assert.equal(validateStoreOrderTransition('recebido', 'entregue'), false);
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'enviado'), false);
  assert.equal(validateStoreOrderTransition('entregue', 'separando'), false);
  assert.equal(validateStoreOrderTransition('inexistente', 'recebido'), false);
});

// ===== Roteamento =====

check('isLojaVirtualApiPath cobre loja e admin, sem capturar outras rotas', () => {
  assert.equal(isLojaVirtualApiPath('/api/loja-virtual/types'), true);
  assert.equal(isLojaVirtualApiPath('/api/loja-virtual/my-store/wallet'), true);
  assert.equal(isLojaVirtualApiPath('/api/admin/loja-virtual/reconcile'), true);
  assert.equal(isLojaVirtualApiPath('/api/store/products'), false);
  assert.equal(isLojaVirtualApiPath('/api/admin/store/products'), false);
  assert.equal(isLojaVirtualApiPath('/api/loja-virtualidade'), false);
});

console.log(`\n${passed} testes passaram.`);
