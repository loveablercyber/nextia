// Helpers puros do Mercado Pago: configuração sandbox/produção, assinatura de
// webhook, ciclo anual do Bio, payload de assinatura recorrente e decisões de
// reconciliação. Sem acesso a banco/rede — testável isoladamente.
import { createHmac, timingSafeEqual } from 'node:crypto';

function truthy(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function isTestToken(token) {
  return String(token || '').startsWith('TEST-');
}

// Resolve as credenciais ativas do Mercado Pago.
// - Sandbox explícito: MERCADO_PAGO_SANDBOX=1 usa MERCADO_PAGO_TEST_*.
// - Token TEST- na variável de produção também ativa sandbox (nunca cobra real).
// - Sandbox com token que não começa com TEST- é erro de configuração: nenhum
//   pagamento pode sair do modo teste com credencial de produção.
export function mercadoPagoConfig(env = process.env) {
  const prodToken = String(env.MERCADO_PAGO_ACCESS_TOKEN || '').trim();
  const testToken = String(env.MERCADO_PAGO_TEST_ACCESS_TOKEN || '').trim();
  const sandboxFlag = truthy(env.MERCADO_PAGO_SANDBOX);
  const sandbox = sandboxFlag || isTestToken(prodToken);

  const prodSecret = String(env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim();
  const testSecret = String(env.MERCADO_PAGO_TEST_WEBHOOK_SECRET || '').trim();
  const webhookSecrets = sandbox
    ? [testSecret, prodSecret].filter(Boolean)
    : [prodSecret, testSecret].filter(Boolean);

  if (sandbox) {
    const accessToken = testToken || prodToken;
    if (!accessToken) {
      return { sandbox: true, accessToken: '', webhookSecrets, configured: false, configError: 'Sandbox do Mercado Pago sem token de teste. Configure MERCADO_PAGO_TEST_ACCESS_TOKEN.' };
    }
    if (!isTestToken(accessToken)) {
      return { sandbox: true, accessToken: '', webhookSecrets, configured: false, configError: 'Sandbox do Mercado Pago exige token de teste (TEST-...). Nenhum pagamento foi iniciado.' };
    }
    return { sandbox: true, accessToken, webhookSecrets, configured: true, configError: null };
  }

  if (!prodToken) {
    return { sandbox: false, accessToken: '', webhookSecrets, configured: false, configError: 'Mercado Pago não configurado.' };
  }
  return { sandbox: false, accessToken: prodToken, webhookSecrets, configured: true, configError: null };
}

// Base da API do Mercado Pago. O override MERCADO_PAGO_API_BASE_URL só vale em
// sandbox (testes com mock local); em produção a base é sempre a oficial.
export function mpApiBaseUrl(env = process.env) {
  const official = 'https://api.mercadopago.com';
  const sandbox = truthy(env.MERCADO_PAGO_SANDBOX) || isTestToken(String(env.MERCADO_PAGO_ACCESS_TOKEN || '').trim());
  if (!sandbox) return official;
  const override = String(env.MERCADO_PAGO_API_BASE_URL || '').trim().replace(/\/+$/, '');
  return override || official;
}

function secureTextEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''));
  const rightBuffer = Buffer.from(String(right || ''));
  if (leftBuffer.length !== rightBuffer.length || leftBuffer.length === 0) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

// Valida a assinatura x-signature do Mercado Pago contra qualquer segredo
// configurado (produção ou teste). Sem segredo: só aceita fora de produção.
export function verifyMpSignature({ secrets = [], signatureHeader = '', requestId = '', resourceId = '', nodeEnv = '' } = {}) {
  const configured = (Array.isArray(secrets) ? secrets : [secrets]).filter(Boolean);
  if (configured.length === 0) return nodeEnv !== 'production';
  const parts = Object.fromEntries(
    String(signatureHeader || '').split(',').map((part) => part.trim().split('=')),
  );
  if (!parts.ts || !parts.v1 || !requestId || !resourceId) return false;
  const manifest = `id:${String(resourceId).toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  return configured.some((secret) => {
    const expected = createHmac('sha256', secret).update(manifest).digest('hex');
    return secureTextEqual(expected, parts.v1);
  });
}

export function signMpManifest(secret, resourceId, requestId, ts) {
  const manifest = `id:${String(resourceId).toLowerCase()};request-id:${requestId};ts:${ts};`;
  return createHmac('sha256', secret).update(manifest).digest('hex');
}

// Preço mensal equivalente no ciclo anual. Fonte: coluna do catálogo quando
// existir; senão desconto de 17% arredondado ao real (59→49, 99→82, 159→132).
export function annualMonthlyCents(plan) {
  const explicit = Number(plan?.annual_monthly_amount_cents ?? plan?.annualMonthlyCents);
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  const monthly = Number(plan?.monthly ?? plan?.monthly_amount_cents ?? 0);
  if (!Number.isFinite(monthly) || monthly <= 0) return 0;
  return Math.round((monthly * 0.83) / 100) * 100;
}

// Termos da recorrência: mensal cobra todo mês; anual cobra 12× o mensal
// equivalente uma vez por ano (frequência de 12 meses no preapproval do MP).
export function recurringTerms({ billingCycle = 'monthly', monthlyCents = 0, annualMonthly = 0 } = {}) {
  if (billingCycle === 'annual') {
    const monthlyEquivalentCents = Number(annualMonthly) > 0 ? Number(annualMonthly) : annualMonthlyCents({ monthly: monthlyCents });
    return {
      billingCycle: 'annual',
      frequency: 12,
      frequencyType: 'months',
      periodMonths: 12,
      periodAmountCents: monthlyEquivalentCents * 12,
      monthlyEquivalentCents,
    };
  }
  return {
    billingCycle: 'monthly',
    frequency: 1,
    frequencyType: 'months',
    periodMonths: 1,
    periodAmountCents: Number(monthlyCents) || 0,
    monthlyEquivalentCents: Number(monthlyCents) || 0,
  };
}

export function buildPreapprovalPayload({ reason, externalReference, payerEmail, backUrl, notificationUrl, terms, startDate = null }) {
  const autoRecurring = {
    frequency: terms.frequency,
    frequency_type: terms.frequencyType,
    transaction_amount: terms.periodAmountCents / 100,
    currency_id: 'BRL',
  };
  // B-03: quando o 1º período já foi pago no checkout, a recorrência só
  // começa no fim desse período — sem start_date o MP cobraria de novo já.
  const start = startDate ? new Date(startDate) : null;
  if (start && !Number.isNaN(start.getTime())) autoRecurring.start_date = start.toISOString();
  return {
    reason,
    external_reference: externalReference,
    payer_email: payerEmail,
    back_url: backUrl,
    notification_url: notificationUrl,
    auto_recurring: autoRecurring,
  };
}

export function pickCheckoutUrl(preference, sandbox) {
  if (!preference) return null;
  if (sandbox) return preference.sandbox_init_point || preference.init_point || null;
  return preference.init_point || null;
}

export function paymentMatchesOrder(providerData, { totalCents, currency = 'BRL' } = {}) {
  if (!providerData) return false;
  const amountCents = Math.round(Number(providerData.transaction_amount) * 100);
  return providerData.currency_id === currency && amountCents === Number(totalCents);
}

// Pedido já pago nunca é reprocessado (idempotência do webhook/reconciliação).
export function shouldProcessOrderPayment(orderStatus) {
  return orderStatus !== 'paid' && orderStatus !== 'active';
}

// Decisão da reconciliação: confirma apenas com pagamento aprovado de valor
// exato; qualquer outro cenário mantém o pedido aguardando (o cliente pode
// tentar de novo na mesma preferência).
export function reconciliationDecision({ orderStatus, payments = [], totalCents, currency = 'BRL' } = {}) {
  if (!shouldProcessOrderPayment(orderStatus)) return { action: 'ignore', reason: 'already_paid' };
  const approved = payments.find(
    (payment) => payment?.status === 'approved' && paymentMatchesOrder(payment, { totalCents, currency }),
  );
  if (approved) return { action: 'confirm', payment: approved };
  const mismatched = payments.find((payment) => payment?.status === 'approved');
  if (mismatched) return { action: 'alert', reason: 'amount_mismatch', payment: mismatched };
  return { action: 'keep_pending', reason: payments.length ? 'no_approved_payment' : 'no_payment_found' };
}
