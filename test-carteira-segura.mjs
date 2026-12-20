// Testes da carteira da Loja Virtual sobre o Mercado Pago existente
// (migração 0048): split com taxa Nextia de 8% + taxa MP do lojista,
// Margin Guard, retenção D+7, espelho do webhook, estorno, chargeback
// e saque autorizado com comprovante. Rodar: node test-carteira-segura.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeSplit,
  mpFeeEstimateCents,
  parseMpPaymentFees,
  buildMpPaymentEntries,
  buildReversalEntries,
  buildChargebackEntries,
  buildChargebackReversalEntries,
  walletBalances,
  validateWithdrawal,
  resolveStoreFee,
  mpMirrorBalanceCents,
} from './loja-virtual-api.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const settings8 = { default_fee_percent: 8, min_fee_cents: 199, release_days: 7, mp_fee_percent: 4.99, min_margin_cents: 50 };
const fee300 = resolveStoreFee({ grossCents: 30000, settings: settings8, rules: [] });

// Prova de margem (plano §5 adaptada ao desenho MP existente):
// venda R$ 300 → Nextia R$ 24,00 (8%); taxa MP 4,99% = R$ 14,97;
// líquido do lojista = 300 − 24 − 14,97 = R$ 261,03.
check('venda R$ 300: Nextia R$ 24,00; MP R$ 14,97; lojista R$ 261,03', () => {
  assert.equal(fee300.feeCents, 2400);
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: mpFeeEstimateCents(30000, 4.99), minMarginCents: 50 });
  assert.equal(split.nextiaFeeCents, 2400);
  assert.equal(split.mpFeeCents, 1497);
  assert.equal(split.merchantNetCents, 26103);
  assert.equal(split.guardOk, true);
  assert.equal(split.nextiaFeeCents + split.mpFeeCents + split.merchantNetCents, 30000);
});

check('taxa MP configurável muda o líquido (ex.: 3,99% → R$ 264,03)', () => {
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: mpFeeEstimateCents(30000, 3.99), minMarginCents: 50 });
  assert.equal(split.mpFeeCents, 1197);
  assert.equal(split.merchantNetCents, 26403);
});

check('tabela do plano: R$ 50 / R$ 100 / R$ 1.000 com MP 4,99%', () => {
  const rows = [
    [5000, 400, 250, 4350],
    [10000, 800, 499, 8701],
    [100000, 8000, 4990, 87010],
  ];
  for (const [gross, nextia, mp, net] of rows) {
    const fee = resolveStoreFee({ grossCents: gross, settings: settings8, rules: [] });
    const split = computeSplit({ grossCents: gross, fee, mpFeeCents: mpFeeEstimateCents(gross, 4.99), minMarginCents: 50 });
    assert.equal(split.nextiaFeeCents, nextia, `gross ${gross}`);
    assert.equal(split.mpFeeCents, mp, `gross ${gross}`);
    assert.equal(split.merchantNetCents, net, `gross ${gross}`);
    assert.equal(split.guardOk, true);
  }
});

check('Margin Guard: piso de R$ 1,99 protege venda pequena (R$ 10)', () => {
  const fee = resolveStoreFee({ grossCents: 1000, settings: settings8, rules: [] });
  assert.equal(fee.feeCents, 199);
  const split = computeSplit({ grossCents: 1000, fee, mpFeeCents: mpFeeEstimateCents(1000, 4.99), minMarginCents: 50 });
  assert.equal(split.merchantNetCents, 751);
  assert.equal(split.guardOk, true);
});

check('Margin Guard bloqueia líquido não positivo e margem abaixo do mínimo', () => {
  const fee = { feeCents: 800, feePercent: 8, releaseDays: 7 };
  const bad = computeSplit({ grossCents: 1000, fee: { feeCents: 950 }, mpFeeCents: 100, minMarginCents: 50 });
  assert.equal(bad.guardOk, false);
  assert.equal(bad.guardReason, 'liquido_lojista_nao_positivo');
  const lowMargin = computeSplit({ grossCents: 10000, fee: { feeCents: 30 }, mpFeeCents: 499, minMarginCents: 50 });
  assert.equal(lowMargin.guardOk, false);
  assert.equal(lowMargin.guardReason, 'margem_minima');
  assert.equal(computeSplit({ grossCents: 0, fee, mpFeeCents: 0 }).guardOk, false);
});

check('invariante: Nextia + MP + lojista = bruto em todos os cenários', () => {
  for (const gross of [100, 500, 1234, 9999, 30000, 77777, 250000]) {
    const fee = resolveStoreFee({ grossCents: gross, settings: settings8, rules: [] });
    const split = computeSplit({ grossCents: gross, fee, mpFeeCents: mpFeeEstimateCents(gross, 4.99), minMarginCents: 50 });
    assert.equal(split.nextiaFeeCents + split.mpFeeCents + split.merchantNetCents, gross, `gross ${gross}`);
  }
});

check('parseMpPaymentFees extrai taxa real, líquido e liberação do MP', () => {
  const parsed = parseMpPaymentFees({
    status: 'approved',
    transaction_amount: 300,
    fee_details: [{ type: 'mercadopago_fee', amount: 14.97 }],
    transaction_details: { net_received_amount: 285.03 },
    money_release_date: '2027-01-05T00:00:00.000-03:00',
    payment_method_id: 'visa',
    installments: 1,
  });
  assert.equal(parsed.grossCents, 30000);
  assert.equal(parsed.mpFeeCents, 1497);
  assert.equal(parsed.netCents, 28503);
  assert.equal(parsed.moneyReleaseDate, '2027-01-05T00:00:00.000-03:00');
});

check('webhook espelhado: lançamentos somam o líquido e retêm D+7', () => {
  const paidAt = new Date('2026-12-20T12:00:00.000Z');
  const releaseAt = new Date(paidAt.getTime() + 7 * 24 * 60 * 60 * 1000);
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: 1497, minMarginCents: 50 });
  const entries = buildMpPaymentEntries({
    order: { id: 'ord-1', store_id: 'loja-1', owner_user_id: 'dono-1', public_code: 'LV-0001', paymentId: 'mp-123' },
    split, paidAt, releaseAt, externalRef: 'mp-123',
  });
  assert.deepEqual(entries.map((e) => e.type), ['venda', 'taxa', 'taxa_psp']);
  assert.equal(entries.reduce((sum, e) => sum + e.amount_cents, 0), 26103);
  assert.ok(entries.every((e) => e.provider === 'mercadopago' && e.external_ref === 'mp-123'));
  const balances = walletBalances(entries, [], paidAt);
  assert.equal(balances.pendingCents, 26103);
  assert.equal(balances.withdrawableCents, 0);
  const afterRelease = walletBalances(entries, [], new Date(releaseAt.getTime() + 1000));
  assert.equal(afterRelease.availableCents, 26103);
  assert.equal(afterRelease.withdrawableCents, 26103);
});

check('estorno reverte tudo (incl. taxa MP) com soma zero', () => {
  const paidAt = new Date('2026-12-20T12:00:00.000Z');
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: 1497, minMarginCents: 50 });
  const entries = buildMpPaymentEntries({
    order: { id: 'ord-1', store_id: 'loja-1', owner_user_id: 'dono-1', public_code: 'LV-0001' },
    split, paidAt, releaseAt: paidAt,
  });
  const reversal = buildReversalEntries(entries, { provider: 'mercadopago' });
  assert.deepEqual(reversal.map((e) => e.type), ['estorno', 'estorno_taxa', 'estorno_taxa_psp']);
  const total = [...entries, ...reversal].reduce((sum, e) => sum + e.amount_cents, 0);
  assert.equal(total, 0);
});

check('chargeback gera dívida, zera o sacável e bloqueia saque', () => {
  const paidAt = new Date('2026-12-20T12:00:00.000Z');
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: 1497, minMarginCents: 50 });
  const entries = buildMpPaymentEntries({
    order: { id: 'ord-1', store_id: 'loja-1', owner_user_id: 'dono-1', public_code: 'LV-0001' },
    split, paidAt, releaseAt: paidAt,
  });
  const cb = buildChargebackEntries(entries, { provider: 'mercadopago' });
  const balances = walletBalances([...entries, ...cb], [], paidAt);
  assert.equal(balances.availableCents, 0);
  assert.equal(balances.withdrawableCents, 0);
  const errors = validateWithdrawal({ amountCents: 1000, withdrawableCents: balances.withdrawableCents, pixKey: 'loja@teste.com', frozen: true, debtCents: balances.debtCents });
  assert.ok(errors.length > 0);
});

check('chargeback vencido restaura o saldo', () => {
  const paidAt = new Date('2026-12-20T12:00:00.000Z');
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: 1497, minMarginCents: 50 });
  const entries = buildMpPaymentEntries({
    order: { id: 'ord-1', store_id: 'loja-1', owner_user_id: 'dono-1', public_code: 'LV-0001' },
    split, paidAt, releaseAt: paidAt,
  });
  const cb = buildChargebackEntries(entries, { provider: 'mercadopago' });
  const rev = buildChargebackReversalEntries([...entries, ...cb], { provider: 'mercadopago' });
  const balances = walletBalances([...entries, ...cb, ...rev], [], paidAt);
  assert.equal(balances.availableCents, 26103);
  assert.equal(balances.debtCents, 0);
});

check('saque autorizado: reserva, saldo e espelho MP coerentes', () => {
  const paidAt = new Date('2026-12-20T12:00:00.000Z');
  const split = computeSplit({ grossCents: 30000, fee: fee300, mpFeeCents: 1497, minMarginCents: 50 });
  const entries = buildMpPaymentEntries({
    order: { id: 'ord-1', store_id: 'loja-1', owner_user_id: 'dono-1', public_code: 'LV-0001' },
    split, paidAt, releaseAt: paidAt,
  });
  const requested = walletBalances(entries, [{ amount_cents: 20000, status: 'solicitado' }], paidAt);
  assert.equal(requested.reservedCents, 20000);
  assert.equal(requested.withdrawableCents, 6103);
  const paid = walletBalances(
    [...entries, { type: 'saque', amount_cents: -20000, status: 'liberado', release_at: paidAt.toISOString(), provider: 'pix_manual' }],
    [{ amount_cents: 20000, status: 'pago' }],
    paidAt,
  );
  assert.equal(paid.availableCents, 6103);
  assert.equal(mpMirrorBalanceCents(entries), 26103);
});

check('migração 0048: 8% só sobre o seed 10, sem Woovi/Marketplace', () => {
  const sql = readFileSync(new URL('./database/migrations/0048_carteira_segura_psp.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes('default_fee_percent = 8'));
  assert.ok(sql.includes('default_fee_percent = 10'));
  assert.ok(sql.includes('mp_fee_percent'));
  assert.ok(sql.includes('proof_reference'));
  assert.ok(!/woovi/i.test(sql));
  // "Marketplace" só pode aparecer no comentário de evolução futura.
  assert.ok(!/marketplace[^\n]*\n[^-\n]/i.test(sql.replace(/^--.*$/gm, '')));
  assert.ok(!/oauth/i.test(sql.replace(/^--.*$/gm, '')));
});

check('código sem adapter Woovi/MP Marketplace', () => {
  const api = readFileSync(new URL('./loja-virtual-api.js', import.meta.url), 'utf8');
  const apiCode = api.replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/woovi/i.test(apiCode));
  assert.ok(!/mp-split|marketplace|oauth/i.test(apiCode));
  const server = readFileSync(new URL('./server.js', import.meta.url), 'utf8');
  assert.ok(!/woovi/i.test(server));
  assert.ok(server.includes('handleVirtualStoreMpPaymentUpdate'));
});

console.log(`\ntest-carteira-segura: ${passed}/${passed} testes passaram.`);
