// Testes locais do fluxo de pagamentos (sem rede, sem banco, sem dinheiro real).
import assert from 'node:assert/strict';
import {
  annualMonthlyCents,
  buildPreapprovalPayload,
  mercadoPagoConfig,
  paymentMatchesOrder,
  pickCheckoutUrl,
  reconciliationDecision,
  recurringTerms,
  shouldProcessOrderPayment,
  signMpManifest,
  verifyMpSignature,
} from './mp-payments.js';
import { calculateMrrCents } from './customer-success.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Configuração sandbox/produção ---
check('produção usa token de produção', () => {
  const config = mercadoPagoConfig({ MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-prod', MERCADO_PAGO_WEBHOOK_SECRET: 's1' });
  assert.equal(config.sandbox, false);
  assert.equal(config.accessToken, 'APP_USR-prod');
  assert.equal(config.configured, true);
});

check('sandbox explícito usa variáveis TEST', () => {
  const config = mercadoPagoConfig({
    MERCADO_PAGO_SANDBOX: '1',
    MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-prod',
    MERCADO_PAGO_TEST_ACCESS_TOKEN: 'TEST-123',
    MERCADO_PAGO_TEST_WEBHOOK_SECRET: 'ts',
  });
  assert.equal(config.sandbox, true);
  assert.equal(config.accessToken, 'TEST-123');
  assert.equal(config.webhookSecrets[0], 'ts');
});

check('sandbox com token de produção é bloqueado', () => {
  const config = mercadoPagoConfig({ MERCADO_PAGO_SANDBOX: 'true', MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-prod' });
  assert.equal(config.configured, false);
  assert.match(config.configError, /TEST-/);
});

check('token TEST- na variável de produção ativa sandbox', () => {
  const config = mercadoPagoConfig({ MERCADO_PAGO_ACCESS_TOKEN: 'TEST-abc' });
  assert.equal(config.sandbox, true);
  assert.equal(config.accessToken, 'TEST-abc');
});

check('sem token: não configurado', () => {
  const config = mercadoPagoConfig({});
  assert.equal(config.configured, false);
});

// --- Assinatura de webhook ---
check('assinatura válida aceita (segredo de teste)', () => {
  const ts = '1735689600';
  const v1 = signMpManifest('segredo-teste', '12345', 'req-1', ts);
  const ok = verifyMpSignature({
    secrets: ['segredo-teste'],
    signatureHeader: `ts=${ts},v1=${v1}`,
    requestId: 'req-1',
    resourceId: '12345',
    nodeEnv: 'production',
  });
  assert.equal(ok, true);
});

check('assinatura inválida rejeita', () => {
  const ok = verifyMpSignature({
    secrets: ['segredo-teste'],
    signatureHeader: 'ts=1735689600,v1=deadbeef',
    requestId: 'req-1',
    resourceId: '12345',
    nodeEnv: 'production',
  });
  assert.equal(ok, false);
});

check('sem segredo em produção rejeita; fora de produção aceita', () => {
  const base = { secrets: [], signatureHeader: '', requestId: '', resourceId: '1' };
  assert.equal(verifyMpSignature({ ...base, nodeEnv: 'production' }), false);
  assert.equal(verifyMpSignature({ ...base, nodeEnv: 'development' }), true);
});

check('aceita qualquer segredo configurado (prod ou teste)', () => {
  const ts = '1735689600';
  const v1 = signMpManifest('segredo-prod', '999', 'req-9', ts);
  const ok = verifyMpSignature({
    secrets: ['segredo-teste', 'segredo-prod'],
    signatureHeader: `ts=${ts},v1=${v1}`,
    requestId: 'req-9',
    resourceId: '999',
    nodeEnv: 'production',
  });
  assert.equal(ok, true);
});

// --- Bio anual ---
check('anual explícito do catálogo: 49/82/132', () => {
  assert.equal(annualMonthlyCents({ monthly: 5900, annual_monthly_amount_cents: 4900 }), 4900);
  assert.equal(annualMonthlyCents({ monthly: 9900, annual_monthly_amount_cents: 8200 }), 8200);
  assert.equal(annualMonthlyCents({ monthly: 15900, annual_monthly_amount_cents: 13200 }), 13200);
});

check('anual por desconto de 17% bate com a página do Bio', () => {
  assert.equal(annualMonthlyCents({ monthly: 5900 }), 4900);
  assert.equal(annualMonthlyCents({ monthly: 9900 }), 8200);
  assert.equal(annualMonthlyCents({ monthly: 15900 }), 13200);
});

check('termos anuais: 12 meses, 12 × equivalente', () => {
  const terms = recurringTerms({ billingCycle: 'annual', monthlyCents: 5900, annualMonthly: 4900 });
  assert.equal(terms.frequency, 12);
  assert.equal(terms.periodAmountCents, 58800);
  assert.equal(terms.monthlyEquivalentCents, 4900);
});

check('termos mensais: 1 mês', () => {
  const terms = recurringTerms({ billingCycle: 'monthly', monthlyCents: 9900 });
  assert.equal(terms.frequency, 1);
  assert.equal(terms.periodAmountCents, 9900);
});

check('payload do preapproval anual', () => {
  const payload = buildPreapprovalPayload({
    reason: 'Nextia Start — plano anual',
    externalReference: 'contract:abc:subscription',
    payerEmail: 'teste@exemplo.com',
    backUrl: 'https://nextia.dev.br/painel/pedidos',
    notificationUrl: 'https://nextia.dev.br/api/commerce/webhook',
    terms: recurringTerms({ billingCycle: 'annual', monthlyCents: 5900, annualMonthly: 4900 }),
  });
  assert.equal(payload.auto_recurring.frequency, 12);
  assert.equal(payload.auto_recurring.transaction_amount, 588);
  assert.equal(payload.external_reference, 'contract:abc:subscription');
});

// --- Checkout sandbox ---
check('sandbox usa sandbox_init_point', () => {
  const pref = { init_point: 'https://prod', sandbox_init_point: 'https://sandbox' };
  assert.equal(pickCheckoutUrl(pref, true), 'https://sandbox');
  assert.equal(pickCheckoutUrl(pref, false), 'https://prod');
});

// --- Idempotência e reconciliação ---
check('pedido pago não reprocessa', () => {
  assert.equal(shouldProcessOrderPayment('paid'), false);
  assert.equal(shouldProcessOrderPayment('active'), false);
  assert.equal(shouldProcessOrderPayment('payment_pending'), true);
});

check('valor exato casa; divergente não', () => {
  assert.equal(paymentMatchesOrder({ transaction_amount: 197.0, currency_id: 'BRL' }, { totalCents: 19700 }), true);
  assert.equal(paymentMatchesOrder({ transaction_amount: 196.99, currency_id: 'BRL' }, { totalCents: 19700 }), false);
  assert.equal(paymentMatchesOrder({ transaction_amount: 197.0, currency_id: 'USD' }, { totalCents: 19700 }), false);
});

check('reconciliação confirma com aprovado de valor exato', () => {
  const decision = reconciliationDecision({
    orderStatus: 'payment_pending',
    payments: [{ id: 'p2', status: 'rejected', transaction_amount: 197, currency_id: 'BRL' }, { id: 'p1', status: 'approved', transaction_amount: 197, currency_id: 'BRL' }],
    totalCents: 19700,
  });
  assert.equal(decision.action, 'confirm');
  assert.equal(decision.payment.id, 'p1');
});

check('reconciliação mantém pendente sem aprovado', () => {
  const decision = reconciliationDecision({
    orderStatus: 'payment_pending',
    payments: [{ id: 'p1', status: 'in_process', transaction_amount: 197, currency_id: 'BRL' }],
    totalCents: 19700,
  });
  assert.equal(decision.action, 'keep_pending');
});

check('reconciliação alerta aprovado com valor divergente', () => {
  const decision = reconciliationDecision({
    orderStatus: 'payment_pending',
    payments: [{ id: 'p1', status: 'approved', transaction_amount: 150, currency_id: 'BRL' }],
    totalCents: 19700,
  });
  assert.equal(decision.action, 'alert');
});

check('reconciliação ignora pedido já pago (evento duplicado)', () => {
  const decision = reconciliationDecision({
    orderStatus: 'paid',
    payments: [{ id: 'p1', status: 'approved', transaction_amount: 197, currency_id: 'BRL' }],
    totalCents: 19700,
  });
  assert.equal(decision.action, 'ignore');
});

// --- MRR com anual ---
check('MRR inclui anual dividido por 12', () => {
  const mrr = calculateMrrCents([
    { status: 'active', billing_cycle: 'monthly', currency: 'BRL', monthly_amount_cents: 9900 },
    { status: 'active', billing_cycle: 'annual', currency: 'BRL', monthly_amount_cents: 58800 },
    { status: 'cancelled', billing_cycle: 'monthly', currency: 'BRL', monthly_amount_cents: 5900 },
  ]);
  assert.equal(mrr, 9900 + 4900);
});

console.log(`\n${passed} testes passaram.`);
