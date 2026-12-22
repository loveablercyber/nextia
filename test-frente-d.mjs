// Testes Frente D — Loja Virtual/carteira: funções puras, sem rede/banco.
// Cobre gate (constantes), variação multi-grupo + combinação, foto sem
// truncar, frete grátis fonte única, cupom com limite de usos e pedido
// não pago que não avança.
import assert from 'node:assert/strict';
import {
  STORE_GATE_ADDON_CODE,
  STORE_GATE_PLAN_IDS,
  cleanPhotoUrl,
  combinationKey,
  computeStoreOrderTotals,
  effectiveFreeAboveCents,
  normalizeVariationCombinations,
  parseVariationSelections,
  resolveStoreFee,
  resolveVariations,
  validateStoreOrderTransition,
} from './loja-virtual-api.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const product = {
  id: 'p1',
  name: 'Camiseta',
  price_cents: 10000,
  stock: 20,
  variations: [
    {
      name: 'Tamanho',
      options: [
        { label: 'M', priceDeltaCents: 0, stock: 5 },
        { label: 'G', priceDeltaCents: 1000, stock: 5 },
      ],
    },
    {
      name: 'Cor',
      options: [
        { label: 'Azul', priceDeltaCents: 0, stock: 4 },
        { label: 'Preta', priceDeltaCents: 500, stock: 4 },
      ],
    },
  ],
  variation_combinations: [
    {
      selections: [
        { group: 'Tamanho', label: 'M' },
        { group: 'Cor', label: 'Azul' },
      ],
      stock: 2,
      priceDeltaCents: 300,
    },
    {
      selections: [
        { group: 'Tamanho', label: 'G' },
        { group: 'Cor', label: 'Preta' },
      ],
      stock: 0,
      priceDeltaCents: 0,
    },
  ],
};

check('gate: add-on loja virtual ou plano business', () => {
  assert.equal(STORE_GATE_ADDON_CODE, 'addon-loja-virtual');
  assert.deepEqual(STORE_GATE_PLAN_IDS, ['business']);
});

check('variação multi-grupo pela tela (seleções estruturadas)', () => {
  const resolved = resolveVariations(product, [
    { group: 'Tamanho', label: 'M' },
    { group: 'Cor', label: 'Azul' },
  ]);
  assert.equal(resolved.variationLabel, 'Tamanho: M · Cor: Azul');
  // base 10000 + M 0 + Azul 0 + combinação 300
  assert.equal(resolved.unitPriceCents, 10300);
  assert.equal(resolved.variationStock, 2); // estoque da combinação manda
});

check('variação: preço soma deltas dos grupos', () => {
  const noCombo = { ...product, variation_combinations: [] };
  const resolved = resolveVariations(noCombo, [
    { group: 'Tamanho', label: 'G' },
    { group: 'Cor', label: 'Preta' },
  ]);
  assert.equal(resolved.unitPriceCents, 11500);
  assert.equal(resolved.variationStock, 4); // menor estoque entre opções
});

check('variação: label legado da tela antiga continua comprando', () => {
  const parsed = parseVariationSelections(product, null, 'Tamanho: M · Cor: Azul');
  assert.equal(parsed.length, 2);
  const resolved = resolveVariations(product, null, 'Tamanho: M · Cor: Azul');
  assert.equal(resolved.unitPriceCents, 10300);
});

check('variação: combinação esgotada tem estoque 0 (pedido barra)', () => {
  const resolved = resolveVariations(product, [
    { group: 'Tamanho', label: 'G' },
    { group: 'Cor', label: 'Preta' },
  ]);
  assert.equal(resolved.variationStock, 0);
});

check('variação: grupo faltando ou opção inválida barra', () => {
  assert.throws(() => resolveVariations(product, [{ group: 'Tamanho', label: 'M' }]), /escolha/i);
  assert.throws(
    () => resolveVariations(product, [
      { group: 'Tamanho', label: 'XXL' },
      { group: 'Cor', label: 'Azul' },
    ]),
    /não existe/i,
  );
});

check('combinações normalizadas com chave estável', () => {
  const combos = normalizeVariationCombinations(product.variation_combinations, product.variations);
  assert.equal(combos.length, 2);
  assert.equal(combos[0].key, combinationKey(combos[0].selections));
  assert.throws(() => normalizeVariationCombinations([{ selections: [{ group: 'X', label: 'Y' }] }], product.variations), /combinação/i);
});

check('foto upload não trunca: data URL completa passa, inválida erra', () => {
  const dataUrl = `data:image/jpeg;base64,${'A'.repeat(60000)}`;
  assert.equal(cleanPhotoUrl(dataUrl), dataUrl);
  assert.equal(cleanPhotoUrl('https://exemplo.com/foto.jpg'), 'https://exemplo.com/foto.jpg');
  assert.throws(() => cleanPhotoUrl('data:text/html;base64,AAAA'), /inválida/i);
  assert.throws(() => cleanPhotoUrl(`data:image/png;base64,${'A'.repeat(3_000_000)}`), /2 MB/);
  assert.throws(() => cleanPhotoUrl(`https://exemplo.com/${'a'.repeat(600)}`), /inválida/i);
});

check('frete grátis: fonte única é o add-on ligado', () => {
  assert.equal(effectiveFreeAboveCents({
    'frete-gratis': { enabled: true, config: { freeAboveCents: 19900 } },
  }), 19900);
  assert.equal(effectiveFreeAboveCents({
    'frete-gratis': { enabled: false, config: { freeAboveCents: 19900 } },
  }), null);
  assert.equal(effectiveFreeAboveCents({}), null);
});

check('cupom: desconto no total e limite de usos respeitado', () => {
  const items = [{ qty: 2, unitPriceCents: 10000 }];
  const coupon = { code: 'BEMVINDO10', discount_type: 'percent', value: 10, min_order_cents: 0, max_uses: 1, used_count: 0, active: true };
  const totals = computeStoreOrderTotals({ items, deliveryFeeCents: 1500, coupon, freeAboveCents: 19900, deliveryMode: 'entrega' });
  assert.equal(totals.subtotalCents, 20000);
  assert.equal(totals.discountCents, 2000);
  // 20000-2000=18000 < 19900: frete cobra
  assert.equal(totals.deliveryFeeCents, 1500);
  assert.equal(totals.totalCents, 19500);
  const exhausted = computeStoreOrderTotals({ items, deliveryFeeCents: 0, coupon: { ...coupon, used_count: 1 }, deliveryMode: 'retirada' });
  assert.ok(exhausted.errors.some((message) => /limite de usos/i.test(message)));
  assert.equal(exhausted.discountCents, 0);
});

check('pedido não pago não avança; rastreio em enviado é permitido', () => {
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'recebido'), false);
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'separando'), false);
  assert.equal(validateStoreOrderTransition('aguardando_pagamento', 'cancelado'), true);
  // 'salvar rastreio' em enviado é mesmo-status (rota aceita), não transição
  assert.equal(validateStoreOrderTransition('enviado', 'entregue'), true);
  assert.equal(validateStoreOrderTransition('recebido', 'separando'), true);
});

check('taxa padrão decisão Antonio: 8% flat + D+7 sem regras', () => {
  const fee = resolveStoreFee({
    grossCents: 20000,
    settings: { default_fee_percent: 8, min_fee_cents: 199, release_days: 7 },
    rules: [],
    planId: 'business',
    businessType: 'alimentos-delivery',
  });
  assert.equal(fee.feePercent, 8);
  assert.equal(fee.feeCents, 1600);
  assert.equal(fee.releaseDays, 7);
});

console.log(`\n${passed} testes Frente D passaram.`);
