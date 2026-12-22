// Testes locais da loja completa (V2): motor de preço configurável, arte,
// add-ons de cliente, modelos por segmento e relatórios. Sem rede, sem
// banco, sem dinheiro real — helpers puros extraídos de server.js (mesma
// abordagem de test-loja.mjs) + contrato das rotas/migrações no código-fonte.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildPreapprovalPayload } from './mp-payments.js';
import { isKnownPublicSeoPath, isStoreDynamicPath } from './seo-routing.js';
import { addonEffectFor as sharedAddonEffectFor } from './site-services.js';

const serverSrc = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');
const acquisitionSrc = fs.readFileSync(new URL('./acquisition-api.js', import.meta.url), 'utf8');
const migration0037 = fs.readFileSync(new URL('./database/migrations/0037_loja_completa.sql', import.meta.url), 'utf8');
const migration0038 = fs.readFileSync(new URL('./database/migrations/0038_modelos_segmentos.sql', import.meta.url), 'utf8');
const migration0042 = fs.readFileSync(new URL('./database/migrations/0042_precos_reais_atualcard.sql', import.meta.url), 'utf8');
const migration0043 = fs.readFileSync(new URL('./database/migrations/0043_atualcard_logado_coberturas.sql', import.meta.url), 'utf8');
const migration0044 = fs.readFileSync(new URL('./database/migrations/0044_precos_reais_umapenca.sql', import.meta.url), 'utf8');
const migration0047 = fs.readFileSync(new URL('./database/migrations/0047_templatemonster_catalogo_real.sql', import.meta.url), 'utf8');
const migration0049 = fs.readFileSync(new URL('./database/migrations/0049_dominios_whois_manual_montink_off.sql', import.meta.url), 'utf8');
const migration0051 = fs.readFileSync(new URL('./database/migrations/0051_link_pedido_fornecedor.sql', import.meta.url), 'utf8');
const migration0052 = fs.readFileSync(new URL('./database/migrations/0052_link_produto_fornecedor.sql', import.meta.url), 'utf8');
const migration0053 = fs.readFileSync(new URL('./database/migrations/0053_servicos_proprios_fiverr.sql', import.meta.url), 'utf8');
const migration0054 = fs.readFileSync(new URL('./database/migrations/0054_configurador_arte_matriz.sql', import.meta.url), 'utf8');
const configuratorSrc = fs.readFileSync(new URL('./src/components/store/ProductConfigurator.tsx', import.meta.url), 'utf8');

function extract(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  if (start < 0) throw new Error(`marker not found: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error(`end marker not found: ${endMarker}`);
  return src.slice(start, end);
}

const v2Block = extract(serverSrc, '// === helpers puros da loja v2 ===', '// === fim dos helpers puros da loja v2 ===');
const v2 = new Function('addonEffectFor', `
  ${v2Block}
  return {
    computeStoreQuote, validateArtSelection, recomputeContractMonthlyCents, validateAddonMargin, computeLicenseSaleCents, computePremiumPrices, computePremiumQuote, validatePremiumConsent, slugifySubdomain, validateDomainName,
    domainRdapUrl, interpretRdapResponse, resolveDomainAvailability, resolveDomainPriceCents, domainAvailabilityNote,
  roundSaleTo90, matrixSaleCents, computePremiumPrices, computePremiumQuote, slugifySubdomain, validateDomainName,
    roundSaleTo90, matrixSaleCents,
    computePlanPeriodBaseCents, extractSelectionAddons, sanitizeStoreSelections, quoteSummaryShort,
    saleDeltaCents, serializeOptionGroups, validateOptionGroupFields, validateOptionFields,
    buildMatrixSalePrices, matrixAdditiveSaleCents, normalizeArtMode, sanitizeArtBriefing, addonEffectFor, addonEffectStatus,
    summaryMatchesSelections, buildStoredSelections,
    serializeStoreSegment, validateStoreSegmentFields, serializeStoreAddon, validateStoreAddonFields,
    serializeClientAddon, buildPlansDetail, validateTemplatePalette, serializeSiteTemplate,
    validateSiteTemplateFields, validateTemplateForSegment, resolveSiteSource,
    normalizeSiteContentView, validateSiteContent, mergeSiteContent, aggregateReportSeries,
    STORE_EVENT_TYPES, STORE_ART_MIME_TYPES,
    OWN_SERVICE_CATEGORIES, OWN_SERVICE_STATUSES, OWN_SERVICE_CYCLE_STATUSES,
    ownServiceNetCents, ownServiceMarginCheck, validateOwnServiceFields,
    sanitizeOwnServiceBriefing, ownServiceBriefingSummary, ownServiceOrderTotal,
    validateOwnServiceTransition, validateOwnServiceCycleTransition,
    validateOwnServiceDeliveryPayload, serializeOwnService, serializeOwnServiceOrder,
    serializeOwnServiceCycle, serializeOwnServiceSubscription, ownServiceTimeline,
    nextOwnServiceCycleWindow, ownSubscriptionTransition, ownSubscriptionWebhookDecision, ownServiceRevenueCents,
  };
`)(sharedAddonEffectFor);
const {
  computeStoreQuote, validateArtSelection, recomputeContractMonthlyCents, validateAddonMargin, computeLicenseSaleCents, computePremiumPrices, computePremiumQuote, validatePremiumConsent, slugifySubdomain, validateDomainName,
  domainRdapUrl, interpretRdapResponse, resolveDomainAvailability, resolveDomainPriceCents, domainAvailabilityNote,
  roundSaleTo90, matrixSaleCents,
  computePlanPeriodBaseCents, extractSelectionAddons, sanitizeStoreSelections, quoteSummaryShort,
  saleDeltaCents, serializeOptionGroups, validateOptionGroupFields, validateOptionFields,
  buildMatrixSalePrices, matrixAdditiveSaleCents, normalizeArtMode, sanitizeArtBriefing,
  summaryMatchesSelections, buildStoredSelections,
  serializeStoreSegment, validateStoreSegmentFields, serializeStoreAddon, validateStoreAddonFields,
  serializeClientAddon, buildPlansDetail, validateTemplatePalette, serializeSiteTemplate,
  validateSiteTemplateFields, validateTemplateForSegment, resolveSiteSource,
  normalizeSiteContentView, validateSiteContent, mergeSiteContent, aggregateReportSeries,
  STORE_EVENT_TYPES, STORE_ART_MIME_TYPES,
  OWN_SERVICE_CATEGORIES, OWN_SERVICE_STATUSES, OWN_SERVICE_CYCLE_STATUSES,
  ownServiceNetCents, ownServiceMarginCheck, validateOwnServiceFields,
  sanitizeOwnServiceBriefing, ownServiceBriefingSummary, ownServiceOrderTotal,
  validateOwnServiceTransition, validateOwnServiceCycleTransition,
  validateOwnServiceDeliveryPayload, serializeOwnService, serializeOwnServiceOrder,
  serializeOwnServiceCycle, serializeOwnServiceSubscription, ownServiceTimeline,
  nextOwnServiceCycleWindow, ownSubscriptionTransition, ownSubscriptionWebhookDecision, ownServiceRevenueCents,
} = v2;

const v1Block = extract(
  serverSrc,
  '// === LOJA (parceiros) — helpers puros (testados em test-loja.mjs) ===',
  '// === fim dos helpers puros da loja ===',
);
const v1 = new Function(`
  ${v1Block}
  return { serializeStoreProduct, serializeSupplierOrder, validateStoreProductFields, validateSupplierOrderUrl, supplierOrdersAreaUrl, supplierKeyFromValue, buildSupplierOrderTimeline };
`)();
const { serializeStoreProduct, serializeSupplierOrder, validateStoreProductFields, validateSupplierOrderUrl, supplierOrdersAreaUrl, supplierKeyFromValue, buildSupplierOrderTimeline } = v1;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Fixtures que espelham os seeds da migração 0037 ---
function opt(key, label, costDeltaCents, extra = {}) {
  return { key, label, costDeltaCents, costScope: 'unit', quantityValue: null, isDefault: false, active: true, ...extra };
}
const uniformeProduct = {
  name: 'Uniforme do salão (camiseta)', costCents: 3200, salePriceCents: 5990,
  pricingMode: 'per_unit', marginPercent: 87, minMarginPercent: 25, baseQuantity: 1,
};
const uniformeGroups = [
  { key: 'modelo', label: 'Modelo', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('camiseta', 'Camiseta', 0, { isDefault: true }), opt('polo', 'Polo', 800), opt('avental', 'Avental', -400)] },
  { key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 20, options: [
    opt('preto', 'Preto', 0, { isDefault: true }), opt('branco', 'Branco', 0), opt('rosa', 'Rosa', 200)] },
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 30, options: [
    opt('P', 'P', 0), opt('M', 'M', 0, { isDefault: true }), opt('GG', 'GG', 300), opt('XG', 'XG', 500)] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity', required: true, sortOrder: 40, minValue: 1, maxValue: 50, options: [] },
  { key: 'personalizacao', label: 'Personalização', inputType: 'select', required: true, sortOrder: 50, options: [
    opt('bordado', 'Bordado', 600, { isDefault: true }), opt('estampa', 'Estampa', 300), opt('sem-personalizacao', 'Sem personalização', 0)] },
  { key: 'posicao-logo', label: 'Posição da logo', inputType: 'select', required: true, sortOrder: 60, options: [
    opt('peito-esquerdo', 'Peito esquerdo', 0, { isDefault: true }), opt('costas', 'Costas', 400), opt('peito-e-costas', 'Peito e costas', 700)] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 70, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('logo-do-site', 'Usar a logo do meu site Nextia (já cadastrada)', 0, { costScope: 'total' }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2000, { costScope: 'total' })] },
];

// Fixtures que espelham as migrações 0042 + 0043 (custos AtualCard
// públicos e logados de 20/12/2026; dimensão composta tamanho+papel).
const cartoesProduct = {
  name: 'Cartões de visita', costCents: 4700, salePriceCents: 8990,
  pricingMode: 'matrix', marginPercent: 85, minMarginPercent: 25, baseQuantity: 500,
  saleRounding: '90', matrixGroupKey: 'tamanho+papel',
  costMatrix: {
    'padrao|couche-250-4x0': { q100: 3900, q250: 4100, q500: 4700, q1000: 6600 },
    'padrao|couche-250-4x4': { q100: 4500, q250: 4900, q500: 6700, q1000: 7600 },
    'padrao|couche-300-4x0': { q100: 5000, q250: 6000, q500: 6900, q1000: 9300 },
    'padrao|couche-300-4x4': { q100: 6000, q250: 7100, q500: 9700, q1000: 11900 },
    'padrao|couche-250-fosca-4x0': { q250: 10600, q500: 13000, q1000: 17000 },
    'padrao|couche-250-fosca-4x4': { q250: 11500, q500: 13600, q1000: 17600 },
    'padrao|couche-250-fosca-uv-4x0': { q250: 11200, q500: 13600, q1000: 17600 },
    'padrao|couche-250-fosca-uv-4x4': { q250: 11800, q500: 14000, q1000: 18100 },
    'padrao|reciclato-240-4x0': { q100: 6000, q250: 6400, q500: 10400, q1000: 12500 },
    'mini|kraft-240-1x0': { q200: 2000, q500: 3600, q1000: 5700 },
    'mini|couche-250-fosca-4x0': { q500: 11900, q1000: 14700 },
  },
};
const cartoesGroups = [
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('padrao', 'Padrão (8,8 cm)', 0, { costScope: 'total', isDefault: true }),
    opt('mini', 'Mini (4,25 cm)', 0, { costScope: 'total' })] },
  { key: 'papel', label: 'Papel', inputType: 'select', required: true, sortOrder: 20, options: [
    opt('couche-250-4x0', 'Couchê 250g · só frente', 0, { costScope: 'total', isDefault: true }),
    opt('couche-250-4x4', 'Couchê 250g · frente e verso', 0, { costScope: 'total' }),
    opt('couche-300-4x0', 'Couchê 300g · só frente', 0, { costScope: 'total' }),
    opt('couche-300-4x4', 'Couchê 300g · frente e verso', 0, { costScope: 'total' }),
    opt('couche-250-fosca-4x0', 'Couchê 250g Laminação Fosca · só frente', 0, { costScope: 'total' }),
    opt('couche-250-fosca-4x4', 'Couchê 250g Laminação Fosca · frente e verso', 0, { costScope: 'total' }),
    opt('couche-250-fosca-uv-4x0', 'Couchê 250g Fosca + UV Localizado · só frente', 0, { costScope: 'total' }),
    opt('couche-250-fosca-uv-4x4', 'Couchê 250g Fosca + UV Localizado · frente e verso', 0, { costScope: 'total' }),
    opt('reciclato-240-4x0', 'Reciclato 240g · só frente', 0, { costScope: 'total' }),
    opt('kraft-240-1x0', 'Kraft 240g · 1 cor (mini)', 0, { costScope: 'total' })] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity_select', required: true, sortOrder: 40, options: [
    opt('q100', '100 un.', 0, { costScope: 'total', quantityValue: 100, marginPercent: 53 }),
    opt('q200', '200 un.', 0, { costScope: 'total', quantityValue: 200, marginPercent: 75 }),
    opt('q250', '250 un.', 0, { costScope: 'total', quantityValue: 250, marginPercent: 85 }),
    opt('q500', '500 un.', 0, { costScope: 'total', quantityValue: 500, marginPercent: 91, isDefault: true }),
    opt('q1000', '1.000 un.', 0, { costScope: 'total', quantityValue: 1000, marginPercent: 81 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 60, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2000, { costScope: 'total' })] },
];

const flyerProduct = {
  name: 'Flyer colorido (Couchê 120g)', costCents: 10500, salePriceCents: 17990,
  pricingMode: 'matrix', marginPercent: 71, minMarginPercent: 25, baseQuantity: 500,
  saleRounding: '90', matrixGroupKey: 'tamanho',
  costMatrix: {
    a6: { q100: 2400, q250: 5600, q500: 10500, q1000: 13900 },
    'a5-4x4': { q250: 17000, q500: 24300 },
  },
};
const flyerGroups = [
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('a6', 'A6 (10×15 cm)', 0, { costScope: 'total', isDefault: true }),
    opt('a5-4x4', 'A5 (15×21 cm) · frente e verso', 0, { costScope: 'total' }),
    opt('a5-4x0', 'A5 (15×21 cm) · só frente — aguardando reverificação', 0, { costScope: 'total', active: false })] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity_select', required: true, sortOrder: 40, options: [
    opt('q100', '100 un.', 0, { costScope: 'total', quantityValue: 100 }),
    opt('q250', '250 un.', 0, { costScope: 'total', quantityValue: 250 }),
    opt('q500', '500 un.', 0, { costScope: 'total', quantityValue: 500, isDefault: true }),
    opt('q1000', '1.000 un.', 0, { costScope: 'total', quantityValue: 1000 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 50, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2000, { costScope: 'total' })] },
];

const sulfiteProduct = {
  name: 'Panfleto sulfite 75g (preto e branco)', costCents: 9400, salePriceCents: 16490,
  pricingMode: 'matrix', marginPercent: 75, minMarginPercent: 25, baseQuantity: 500,
  saleRounding: '90', matrixGroupKey: 'tamanho',
  costMatrix: { a6: { q500: 9400 }, a5: { q500: 14400 }, a4: { q500: 21200, q1000: 25500 } },
};
const sulfiteGroups = [
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('a6', 'A6 (10×14 cm)', 0, { costScope: 'total', isDefault: true }),
    opt('a5', 'A5 (15×21 cm)', 0, { costScope: 'total' }),
    opt('a4', 'A4 (21×30 cm)', 0, { costScope: 'total' })] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity_select', required: true, sortOrder: 20, options: [
    opt('q500', '500 un.', 0, { costScope: 'total', quantityValue: 500, isDefault: true }),
    opt('q1000', '1.000 un. (só A4)', 0, { costScope: 'total', quantityValue: 1000 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 30, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2000, { costScope: 'total' })] },
];

const adesivosProduct = {
  name: 'Adesivos personalizados', costCents: 2600, salePriceCents: 4490,
  pricingMode: 'matrix', marginPercent: 72, minMarginPercent: 25, baseQuantity: 100,
  saleRounding: '90', matrixGroupKey: 'tamanho',
  costMatrix: { '3x3': { q50: 2100, q100: 2600, q500: 5800 }, '5x5': { q50: 2600, q100: 3300, q500: 10300 } },
};
const adesivosGroups = [
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('3x3', 'Redondo 3 × 3 cm', 0, { costScope: 'total', isDefault: true }),
    opt('5x5', 'Redondo 5 × 5 cm', 0, { costScope: 'total', marginPercent: 64.9 })] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity_select', required: true, sortOrder: 20, options: [
    opt('q50', '50 un.', 0, { costScope: 'total', quantityValue: 50 }),
    opt('q100', '100 un.', 0, { costScope: 'total', quantityValue: 100, isDefault: true }),
    opt('q500', '500 un.', 0, { costScope: 'total', quantityValue: 500 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 30, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 1500, { costScope: 'total' })] },
];

const bannerProduct = {
  name: 'Banner / lona personalizada (m²)', costCents: 6500, salePriceCents: 10990,
  pricingMode: 'per_m2', marginPercent: 69, minMarginPercent: 25, baseQuantity: 1,
  saleRounding: '90',
};
const bannerGroups = [
  { key: 'dimensoes', label: 'Medidas (largura × altura em metros)', inputType: 'dimensions', required: true, sortOrder: 10, minValue: 0.3, maxValue: 10, options: [] },
  { key: 'material', label: 'Material', inputType: 'select', required: true, sortOrder: 20, options: [
    opt('lona-280', 'Lona 280g', 0, { isDefault: true }),
    opt('lona-440', 'Lona 440g (mais resistente)', 700, { marginPercent: 66 }),
    opt('lona-440-ilhos', 'Lona 440g com ilhós metálicos', 2000, { marginPercent: 66 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 40, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2500, { costScope: 'total' })] },
];

const bastaoProduct = {
  name: 'Banner com bastão', costCents: 2500, salePriceCents: 4490,
  pricingMode: 'fixed', marginPercent: 79, minMarginPercent: 25, baseQuantity: 1,
  saleRounding: '90',
};
const bastaoGroups = [
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 10, options: [
    opt('40x30', '40 × 30 cm', 0, { isDefault: true }),
    opt('60x90', '60 × 90 cm', 3900, { marginPercent: 71 })] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity', required: true, sortOrder: 20, minValue: 1, maxValue: 20, options: [] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 30, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2500, { costScope: 'total' })] },
];

function breakdownSum(quote) {
  return quote.breakdown.reduce((sum, line) => sum + line.amountCents, 0);
}

// --- Motor de preço: valores calculados à mão ---
check('uniforme polo GG bordado peito-e-costas qty 10 arte criada: custo/venda/breakdown', () => {
  const quote = computeStoreQuote(uniformeProduct, uniformeGroups, {
    modelo: 'polo', cor: 'preto', tamanho: 'GG', personalizacao: 'bordado',
    'posicao-logo': 'peito-e-costas', arte: 'criar-com-minha-logo',
  }, { quantity: 10 });
  assert.equal(quote.ok, true, quote.errors.join('; '));
  // unitDeltas = 800+300+600+700 = 2400; custo = (3200+2400)*10 + 2000 = 58000
  assert.equal(quote.costCents, 58000);
  // venda = ceil(58000 * 1.87) = 108460
  assert.equal(quote.saleCents, 108460);
  assert.equal(quote.units, 10);
  assert.equal(quote.quantity, 10);
  assert.equal(quote.marginPercent, 87);
  assert.equal(breakdownSum(quote), quote.saleCents);
  const byLabel = Object.fromEntries(quote.breakdown.map((line) => [line.label, line.amountCents]));
  assert.equal(byLabel['Uniforme do salão (camiseta) (base)'], 59840); // 3200*10*1.87
  assert.equal(byLabel['Modelo: Polo'], 14960); // 800*10*1.87
  assert.equal(byLabel['Tamanho: GG'], 5610); // 300*10*1.87
  assert.equal(byLabel['Personalização: Bordado'], 11220); // 600*10*1.87
  assert.equal(byLabel['Posição da logo: Peito e costas'], 13090); // 700*10*1.87
  assert.equal(byLabel['Arte: Criar a arte para mim'], 3740); // 2000*1.87
  assert.equal(quote.summary.length, 7);
  assert.ok(quote.summary.some((item) => item.groupKey === 'quantidade' && item.label === '10 un.'));
});

check('uniforme só com defaults e qty 1 usa opções padrão', () => {
  const quote = computeStoreQuote(uniformeProduct, uniformeGroups, {}, { quantity: 1 });
  assert.equal(quote.ok, true, quote.errors.join('; '));
  // custo = 3200 + 600 (bordado default) = 3800; venda = ceil(3800*1.87) = 7106
  assert.equal(quote.costCents, 3800);
  assert.equal(quote.saleCents, 7106);
  assert.equal(breakdownSum(quote), 7106);
});

check('cartões matriz: preços sugeridos 250g frente (100/500/1.000) e demais variações', () => {
  const expected = {
    'couche-250-4x0': { q100: [3900, 5990], q250: [4100, 7590], q500: [4700, 8990], q1000: [6600, 11990] },
    'couche-250-4x4': { q100: [4500, 6890], q250: [4900, 9090], q500: [6700, 12890], q1000: [7600, 13790] },
    'couche-300-4x0': { q100: [5000, 7690], q250: [6000, 11190], q500: [6900, 13190], q1000: [9300, 16890] },
    'couche-300-4x4': { q100: [6000, 9190], q250: [7100, 13190], q500: [9700, 18590], q1000: [11900, 21590] },
  };
  for (const [papel, byQty] of Object.entries(expected)) {
    for (const [quantidade, [cost, sale]] of Object.entries(byQty)) {
      const quote = computeStoreQuote(cartoesProduct, cartoesGroups, { papel, quantidade, arte: 'upload' }, {});
      assert.equal(quote.ok, true, `${papel}/${quantidade}: ${quote.errors.join('; ')}`);
      assert.equal(quote.costCents, cost, `${papel}/${quantidade} custo`);
      assert.equal(quote.saleCents, sale, `${papel}/${quantidade} venda`);
      assert.equal(breakdownSum(quote), quote.saleCents);
      assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25), 'Margin Guard');
      assert.equal(quote.saleCents % 100, 90, 'termina em ,90');
    }
  }
  // Âncora da vitrine: defaults = 250g frente + 500 un.
  const anchor = computeStoreQuote(cartoesProduct, cartoesGroups, {}, {});
  assert.equal(anchor.saleCents, 8990);
  assert.equal(anchor.quantity, 500);
});

check('cartões matriz com arte criada soma o custo da arte e mantém o guard', () => {
  const quote = computeStoreQuote(cartoesProduct, cartoesGroups, {
    papel: 'couche-300-4x4', quantidade: 'q500', arte: 'criar-com-minha-logo',
  }, {});
  assert.equal(quote.ok, true, quote.errors.join('; '));
  assert.equal(quote.costCents, 11700); // 9700 + 2000 (arte)
  // Matriz: parte da combinação (9700 × 1,91 -> 18590) + arte aditiva
  // (2000 × 1,85 = 3700, margem do produto) = 22290 — o mesmo valor que o
  // configurador exibe na opção, sem delta relativo ao padrão.
  assert.equal(quote.saleCents, 22290);
  assert.equal(breakdownSum(quote), quote.saleCents);
  const byLabel = Object.fromEntries(quote.breakdown.map((line) => [line.label, line.amountCents]));
  assert.equal(byLabel['Arte: Criar a arte para mim'], 3700); // 2000 * 1.85
  assert.equal(quote.breakdown[0].amountCents, 18590);
  assert.ok(quote.breakdown[0].label.includes('Couchê 300g · frente e verso'));
  assert.ok(quote.breakdown[0].label.includes('500 un.'));
});

check('cartões 0043: fosca, fosca+UV, reciclato e mini com custos logados', () => {
  const expected = {
    'padrao|couche-250-fosca-4x0': { q250: [10600, 19690], q500: [13000, 24890], q1000: [17000, 30790] },
    'padrao|couche-250-fosca-4x4': { q250: [11500, 21290], q500: [13600, 25990], q1000: [17600, 31890] },
    'padrao|couche-250-fosca-uv-4x0': { q250: [11200, 20790], q500: [13600, 25990], q1000: [17600, 31890] },
    'padrao|couche-250-fosca-uv-4x4': { q250: [11800, 21890], q500: [14000, 26790], q1000: [18100, 32790] },
    'padrao|reciclato-240-4x0': { q100: [6000, 9190], q250: [6400, 11890], q500: [10400, 19890], q1000: [12500, 22690] },
    'mini|kraft-240-1x0': { q200: [2000, 3590], q500: [3600, 6890], q1000: [5700, 10390] },
    'mini|couche-250-fosca-4x0': { q500: [11900, 22790], q1000: [14700, 26690] },
  };
  for (const [combo, byQty] of Object.entries(expected)) {
    const [tamanho, papel] = combo.split('|');
    for (const [quantidade, [cost, sale]] of Object.entries(byQty)) {
      const quote = computeStoreQuote(cartoesProduct, cartoesGroups, { tamanho, papel, quantidade, arte: 'upload' }, {});
      assert.equal(quote.ok, true, `${combo}/${quantidade}: ${quote.errors.join('; ')}`);
      assert.equal(quote.costCents, cost, `${combo}/${quantidade} custo`);
      assert.equal(quote.saleCents, sale, `${combo}/${quantidade} venda`);
      assert.equal(breakdownSum(quote), quote.saleCents);
      assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25), 'Margin Guard');
      assert.equal(quote.saleCents % 100, 90, 'termina em ,90');
    }
  }
  // Combinações fora da tabela logada ficam indisponíveis:
  // fosca começa em 250 un.; kraft é só mini; mini fosca só 500/1.000.
  for (const selections of [
    { tamanho: 'padrao', papel: 'couche-250-fosca-4x0', quantidade: 'q100', arte: 'upload' },
    { tamanho: 'padrao', papel: 'kraft-240-1x0', quantidade: 'q500', arte: 'upload' },
    { tamanho: 'mini', papel: 'couche-250-fosca-4x0', quantidade: 'q250', arte: 'upload' },
    { tamanho: 'mini', papel: 'couche-250-4x0', quantidade: 'q500', arte: 'upload' },
    { tamanho: 'mini', papel: 'kraft-240-1x0', quantidade: 'q100', arte: 'upload' },
  ]) {
    const missing = computeStoreQuote(cartoesProduct, cartoesGroups, selections, {});
    assert.equal(missing.ok, false, JSON.stringify(selections));
    assert.ok(missing.errors.some((e) => e.includes('não está disponível')), JSON.stringify(selections));
  }
});

check('flyer matriz: A6 500 = R$ 179,90; A5 é 4x4 (250/500); A5 4x0 e 1.000 indisponíveis', () => {
  const expected = {
    a6: { q100: [2400, 4190], q250: [5600, 9590], q500: [10500, 17990], q1000: [13900, 23790] },
    'a5-4x4': { q250: [17000, 29090], q500: [24300, 41590] },
  };
  for (const [tamanho, byQty] of Object.entries(expected)) {
    for (const [quantidade, [cost, sale]] of Object.entries(byQty)) {
      const quote = computeStoreQuote(flyerProduct, flyerGroups, { tamanho, quantidade, arte: 'upload' }, {});
      assert.equal(quote.ok, true, `${tamanho}/${quantidade}: ${quote.errors.join('; ')}`);
      assert.equal(quote.costCents, cost);
      assert.equal(quote.saleCents, sale);
      assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25));
    }
  }
  // A5 4x4 sem 100/1.000 confirmados; A5 4x0 desativado (aguardando reverificação).
  for (const quantidade of ['q100', 'q1000']) {
    const missing = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade, arte: 'upload' }, {});
    assert.equal(missing.ok, false, `a5-4x4/${quantidade}`);
    assert.ok(missing.errors.some((e) => e.includes('não está disponível')));
  }
  const reverificar = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x0', quantidade: 'q500', arte: 'upload' }, {});
  assert.equal(reverificar.ok, false);
});

check('panfleto sulfite matriz: A6/A5/A4 500 e A4 1.000; A6 1.000 indisponível', () => {
  const expected = { 'a6/q500': [9400, 16490], 'a5/q500': [14400, 25290], 'a4/q500': [21200, 37190], 'a4/q1000': [25500, 44690] };
  for (const [combo, [cost, sale]] of Object.entries(expected)) {
    const [tamanho, quantidade] = combo.split('/');
    const quote = computeStoreQuote(sulfiteProduct, sulfiteGroups, { tamanho, quantidade, arte: 'upload' }, {});
    assert.equal(quote.ok, true, `${combo}: ${quote.errors.join('; ')}`);
    assert.equal(quote.costCents, cost);
    assert.equal(quote.saleCents, sale);
  }
  const missing = computeStoreQuote(sulfiteProduct, sulfiteGroups, { tamanho: 'a6', quantidade: 'q1000', arte: 'upload' }, {});
  assert.equal(missing.ok, false);
});

check('adesivos matriz: 3×3 100=R$ 44,90, 500=R$ 99,90; 5×5 100=R$ 54,90, 500=R$ 169,90', () => {
  const expected = { '3x3/q50': [2100, 3690], '3x3/q100': [2600, 4490], '3x3/q500': [5800, 9990], '5x5/q50': [2600, 4290], '5x5/q100': [3300, 5490], '5x5/q500': [10300, 16990] };
  for (const [combo, [cost, sale]] of Object.entries(expected)) {
    const [tamanho, quantidade] = combo.split('/');
    const quote = computeStoreQuote(adesivosProduct, adesivosGroups, { tamanho, quantidade, arte: 'upload' }, {});
    assert.equal(quote.ok, true, `${combo}: ${quote.errors.join('; ')}`);
    assert.equal(quote.costCents, cost);
    assert.equal(quote.saleCents, sale);
    assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25));
  }
});

check('banner real: 280g R$ 109,90/m², 440g R$ 119,90/m², 440g com ilhós R$ 141,90/m²', () => {
  const g280 = computeStoreQuote(bannerProduct, bannerGroups, { material: 'lona-280', arte: 'upload' }, { widthM: 1, heightM: 1 });
  assert.equal(g280.ok, true, g280.errors.join('; '));
  assert.equal(g280.costCents, 6500);
  assert.equal(g280.saleCents, 10990);
  const g440 = computeStoreQuote(bannerProduct, bannerGroups, { material: 'lona-440', arte: 'upload' }, { widthM: 1, heightM: 1 });
  assert.equal(g440.costCents, 7200);
  assert.equal(g440.saleCents, 11990);
  // Ilhós metálico só na 440g: custo R$ 85/m² (72 + 13), sem custo por pedido.
  const ilhos = computeStoreQuote(bannerProduct, bannerGroups, { material: 'lona-440-ilhos', arte: 'upload' }, { widthM: 1, heightM: 1 });
  assert.equal(ilhos.costCents, 8500);
  assert.equal(ilhos.saleCents, 14190); // 8500 * 1.66 = 14110 -> ,90
  const big = computeStoreQuote(bannerProduct, bannerGroups, { material: 'lona-440-ilhos', arte: 'upload' }, { widthM: 2, heightM: 1 });
  assert.equal(big.areaM2, 2);
  assert.equal(big.costCents, 17000); // 8500*2
  assert.equal(big.saleCents, 28290); // 17000 * 1.66 = 28220 -> ,90
  assert.equal(breakdownSum(big), big.saleCents);
  const byLabel = Object.fromEntries(big.breakdown.map((line) => [line.label, line.amountCents]));
  assert.equal(byLabel['Material: Lona 440g com ilhós metálicos'], 6640); // 2000*2*1.66
});

check('banner com bastão: 40×30 R$ 44,90 e 60×90 R$ 109,90, quantidade escala', () => {
  const small = computeStoreQuote(bastaoProduct, bastaoGroups, { tamanho: '40x30', arte: 'upload' }, { quantity: 1 });
  assert.equal(small.costCents, 2500);
  assert.equal(small.saleCents, 4490);
  const large = computeStoreQuote(bastaoProduct, bastaoGroups, { tamanho: '60x90', arte: 'upload' }, { quantity: 1 });
  assert.equal(large.costCents, 6400);
  assert.equal(large.saleCents, 10990);
  const three = computeStoreQuote(bastaoProduct, bastaoGroups, { tamanho: '60x90', arte: 'upload' }, { quantity: 3 });
  assert.equal(three.costCents, 19200);
  assert.equal(three.saleCents, 32890); // 19200 * 1.71 = 32832 -> ,90
  assert.equal(breakdownSum(three), three.saleCents);
});

check('arredondamento ,90 só sobe e nunca fura o Margin Guard', () => {
  assert.equal(roundSaleTo90(7215), 7290);
  assert.equal(roundSaleTo90(7290), 7290);
  assert.equal(roundSaleTo90(7295), 7390);
  assert.equal(roundSaleTo90(100), 190);
  // Margem abaixo do mínimo + arredondamento: piso continua custo + 25%.
  const quote = computeStoreQuote(
    { name: 'Teste', costCents: 1000, salePriceCents: 2000, pricingMode: 'fixed', marginPercent: 10, minMarginPercent: 25, baseQuantity: 1, saleRounding: '90' },
    [{ key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 10, options: [opt('a', 'A', 0, { isDefault: true })] }],
    {}, {},
  );
  assert.equal(quote.saleCents, 1290); // piso 1250 -> ,90
  assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25));
});

check('Margin Guard com custo real do uniforme (R$ 66) bloqueia venda abaixo do custo', () => {
  // Custo provisório da Uma Penca aguarda cadastro; ao lançar o custo real
  // (ex.: camiseta AtualCard R$ 66), a venda nunca fica abaixo de custo+25%.
  const quote = computeStoreQuote(
    { ...uniformeProduct, costCents: 6600 },
    uniformeGroups, {}, { quantity: 1 },
  );
  assert.equal(quote.ok, true, quote.errors.join('; '));
  assert.equal(quote.costCents, 7200); // 6600 + 600 (bordado default)
  assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25));
  assert.ok(quote.saleCents > 5990, 'venda provisória de R$ 59,90 não sobrevive ao custo real');
});

check('serializeOptionGroups matriz: dimensão/quantidade sem delta; arte com delta aditivo', () => {
  const serialized = serializeOptionGroups(cartoesGroups, 85, {
    pricing: { pricingMode: 'matrix', costMatrix: cartoesProduct.costMatrix, matrixGroupKey: 'tamanho+papel', saleRounding: '90', minMarginPercent: 25 },
  });
  // Antonio (21/12/2026): nada de "- R$ 138,00" — opção de matriz não tem
  // delta; o preço final da combinação vai em matrixPrices.
  for (const groupKey of ['tamanho', 'papel', 'quantidade']) {
    for (const option of serialized.find((g) => g.key === groupKey).options) {
      assert.equal(option.saleDeltaCents, 0, `${groupKey}/${option.key} sem delta`);
    }
  }
  const arte = Object.fromEntries(serialized.find((g) => g.key === 'arte').options.map((o) => [o.key, o.saleDeltaCents]));
  assert.equal(arte.upload, 0);
  assert.equal(arte['criar-com-minha-logo'], 3700); // ceil(2000 × 1,85)
  assert.equal(matrixAdditiveSaleCents(2000, null, 85, 25), 3700);
  assert.equal(matrixSaleCents(4700, 91, 25, '90'), 8990);
});

check('buildMatrixSalePrices: preço exato por combinação, ausente = indisponível', () => {
  const cartoes = buildMatrixSalePrices(cartoesGroups, 85, {
    pricingMode: 'matrix', costMatrix: cartoesProduct.costMatrix, matrixGroupKey: 'tamanho+papel', saleRounding: '90', minMarginPercent: 25,
  });
  assert.deepEqual(cartoes.dimGroupKeys, ['tamanho', 'papel']);
  assert.equal(cartoes.quantityGroupKey, 'quantidade');
  assert.equal(cartoes.prices['padrao|couche-250-4x0|q500'], 8990);
  assert.equal(cartoes.prices['padrao|couche-250-4x0|q100'], 5990);
  assert.equal(cartoes.prices['padrao|couche-300-4x4|q500'], 18590);
  assert.equal(cartoes.prices['mini|kraft-240-1x0|q200'], 3590);
  assert.equal(cartoes.prices['padrao|couche-250-fosca-4x0|q100'], undefined); // fosca não existe em 100 un.
  assert.equal(cartoes.prices['mini|couche-250-4x0|q500'], undefined); // mini só kraft/fosca
  // Cada preço público bate com a cotação do servidor da mesma combinação.
  for (const [key, price] of Object.entries(cartoes.prices)) {
    const [tamanho, papel, quantidade] = key.split('|');
    const quote = computeStoreQuote(cartoesProduct, cartoesGroups, { tamanho, papel, quantidade, arte: 'upload' }, {});
    assert.equal(quote.ok, true, key);
    assert.equal(quote.saleCents, price, `preço público = cotação (${key})`);
  }
  assert.equal(buildMatrixSalePrices(cartoesGroups, 85, { pricingMode: 'fixed' }), null);
});

check('panfletos (exemplo do Antonio): A5 frente e verso + 250 un. = R$ 290,90, sem deltas', () => {
  const quote = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade: 'q250', arte: 'upload' }, {});
  assert.equal(quote.ok, true, quote.errors.join('; '));
  assert.equal(quote.saleCents, 29090);
  assert.equal(breakdownSum(quote), 29090);
  assert.equal(quote.breakdown.length, 1);
  assert.ok(quote.breakdown[0].label.includes('A5 (15×21 cm) · frente e verso'));
  assert.ok(quote.breakdown[0].label.includes('250 un.'));
  const prices = buildMatrixSalePrices(flyerGroups, 71, {
    pricingMode: 'matrix', costMatrix: flyerProduct.costMatrix, matrixGroupKey: 'tamanho', saleRounding: '90', minMarginPercent: 25,
  });
  assert.equal(prices.prices['a5-4x4|q250'], 29090);
  assert.equal(prices.prices['a6|q100'], 4190);
  assert.equal(prices.prices['a6|q250'], 9590);
  assert.equal(prices.prices['a6|q500'], 17990);
  assert.equal(prices.prices['a6|q1000'], 23790);
  assert.equal(prices.prices['a5-4x4|q500'], 41590);
});

check('matriz: troca de seleção recalcula da combinação atual, sem resíduo', () => {
  const a6 = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a6', quantidade: 'q500', arte: 'upload' }, {});
  assert.equal(a6.saleCents, 17990);
  const a5 = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade: 'q250', arte: 'upload' }, {});
  assert.equal(a5.saleCents, 29090); // não 17990 + 23600 − 8400
  const back = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a6', quantidade: 'q500', arte: 'upload' }, {});
  assert.equal(back.saleCents, 17990);
  // Item desmarcado nunca entra: resumo só com a combinação atual.
  assert.deepEqual(
    a5.summary.map((line) => `${line.groupKey}:${line.optionKey}`),
    ['tamanho:a5-4x4', 'quantidade:q250', 'arte:upload'],
  );
});

check('matriz: combinação indisponível não tem total nem linhas de preço', () => {
  const quote = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade: 'q100', arte: 'upload' }, {});
  assert.equal(quote.ok, false);
  assert.equal(quote.unavailable, true);
  assert.equal(quote.saleCents, 0);
  assert.deepEqual(quote.breakdown, []);
  assert.ok(quote.errors.some((error) => error.includes('não está disponível')));
  // O resumo ainda identifica a combinação escolhida (orientação de troca).
  assert.ok(quote.summary.some((line) => line.groupKey === 'tamanho' && line.optionKey === 'a5-4x4'));
  const mini100 = computeStoreQuote(cartoesProduct, cartoesGroups, { tamanho: 'mini', papel: 'kraft-240-1x0', quantidade: 'q100', arte: 'upload' }, {});
  assert.equal(mini100.unavailable, true);
  assert.equal(mini100.saleCents, 0);
});

check('matriz: delta legado em opção de quantidade/dimensão é ignorado (staging 21/12)', () => {
  // O seed antigo gravou deltas nas opções de quantidade dos cartões
  // (q500: 2600). Na matriz eles não podem inflar custo nem o Margin Guard:
  // 250g frente + 500 un. continua R$ 89,90, não R$ 91,25.
  const legacyGroups = cartoesGroups.map((group) => ({
    ...group,
    options: group.options.map((option) => (
      group.key === 'quantidade' && option.key === 'q500' ? { ...option, costDeltaCents: 2600 }
        : group.key === 'papel' && option.key === 'couche-250-4x0' ? { ...option, costDeltaCents: 900 }
          : option
    )),
  }));
  const quote = computeStoreQuote(cartoesProduct, legacyGroups, { papel: 'couche-250-4x0', quantidade: 'q500', arte: 'upload' }, {});
  assert.equal(quote.ok, true, quote.errors.join('; '));
  assert.equal(quote.costCents, 4700);
  assert.equal(quote.saleCents, 8990);
  assert.equal(breakdownSum(quote), 8990);
});

check('matriz com arte criada: total = combinação + aditivo exibido na opção', () => {
  const prices = buildMatrixSalePrices(flyerGroups, 71, {
    pricingMode: 'matrix', costMatrix: flyerProduct.costMatrix, matrixGroupKey: 'tamanho', saleRounding: '90', minMarginPercent: 25,
  });
  const serialized = serializeOptionGroups(flyerGroups, 71, {
    pricing: { pricingMode: 'matrix', costMatrix: flyerProduct.costMatrix, matrixGroupKey: 'tamanho', saleRounding: '90', minMarginPercent: 25 },
  });
  const artDelta = serialized.find((g) => g.key === 'arte').options.find((o) => o.key === 'criar-com-minha-logo').saleDeltaCents;
  assert.equal(artDelta, 3420); // ceil(2000 × 1,71)
  const quote = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade: 'q250', arte: 'criar-com-minha-logo' }, {});
  assert.equal(quote.saleCents, prices.prices['a5-4x4|q250'] + artDelta);
  assert.equal(breakdownSum(quote), quote.saleCents);
});

check('arte: 2 opções claras + logo do site só com elegibilidade', () => {
  const artGroup = flyerGroups.find((group) => group.inputType === 'art');
  const artGroupComSite = {
    ...artGroup,
    options: [...artGroup.options, opt('logo-do-site', 'Usar a logo do meu site Nextia (já cadastrada)', 0, { costScope: 'total' })],
  };
  // Upload exige arquivo válido.
  assert.equal(validateArtSelection({ mode: 'upload' }, artGroup).ok, false);
  assert.equal(validateArtSelection({ mode: 'upload', fileName: 'arte.png', mime: 'image/png', dataBase64: 'aGVsbG8=' }, artGroup).ok, true);
  // Criar a arte: sem logo e sem briefing não passa; com briefing passa; com logo passa.
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo' }, artGroup).ok, false);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo', businessName: 'Salão da Maria', colors: 'rosa e dourado', textInfo: 'Agende pelo WhatsApp' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo', textInfo: 'Cortes a partir de R$ 40' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo', fileName: 'logo.svg', mime: 'image/svg+xml', dataBase64: 'aGVsbG8=' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo', fileName: 'logo.exe', mime: 'application/octet-stream', dataBase64: 'aGVsbG8=' }, artGroup).ok, false);
  // Logo do site: só com site Nextia + logo cadastrada.
  assert.equal(validateArtSelection({ mode: 'logo-do-site' }, artGroupComSite, { siteLogoEligible: false }).ok, false);
  assert.equal(validateArtSelection({ mode: 'logo-do-site' }, artGroupComSite, { siteLogoEligible: true }).ok, true);
  // Chaves antigas do cliente são normalizadas.
  assert.equal(normalizeArtMode('site-logo'), 'logo-do-site');
  assert.equal(normalizeArtMode('create-with-logo'), 'criar-com-minha-logo');
  assert.equal(validateArtSelection({ mode: 'create-with-logo', businessName: 'Loja X' }, artGroup).ok, true);
  // Briefing saneado e limitado.
  assert.deepEqual(
    sanitizeArtBriefing({ businessName: '  Salão da Maria  ', colors: 'rosa', textInfo: 'Agende já' }),
    { businessName: 'Salão da Maria', colors: 'rosa', textInfo: 'Agende já' },
  );
  assert.equal(sanitizeArtBriefing({}), null);
  assert.equal(sanitizeArtBriefing({ businessName: 'x'.repeat(200) }).businessName.length, 120);
});

check('resumo = pedido: seleções gravadas derivam do resumo da cotação', () => {
  const quote = computeStoreQuote(flyerProduct, flyerGroups, { tamanho: 'a5-4x4', quantidade: 'q250', arte: 'criar-com-minha-logo' }, {});
  const stored = buildStoredSelections(quote, {});
  assert.deepEqual(stored, { tamanho: 'a5-4x4', quantidade: 'q250', arte: 'criar-com-minha-logo', quantity: 250 });
  assert.equal(summaryMatchesSelections(quote.summary, stored), true);
  assert.equal(summaryMatchesSelections(quote.summary, { ...stored, quantidade: 'q500' }), false);
  // Defaults resolvidos entram no pedido (nada de seleção vazia divergente).
  const defaults = computeStoreQuote(cartoesProduct, cartoesGroups, {}, {});
  const storedDefaults = buildStoredSelections(defaults, {});
  assert.equal(storedDefaults.tamanho, 'padrao');
  assert.equal(storedDefaults.papel, 'couche-250-4x0');
  assert.equal(storedDefaults.quantidade, 'q500');
  assert.equal(storedDefaults.arte, 'upload');
  assert.equal(summaryMatchesSelections(defaults.summary, storedDefaults), true);
});

check('migração 0054: briefing da arte, rótulos claros e logo-do-site em todo grupo de arte', () => {
  assert.ok(migration0054.includes('ADD COLUMN IF NOT EXISTS art_briefing JSONB'), 'coluna art_briefing');
  assert.ok(migration0054.includes("label = 'Enviar minha arte pronta'"), 'rótulo upload');
  assert.ok(migration0054.includes("label = 'Criar a arte para mim'"), 'rótulo criar');
  assert.ok(migration0054.includes("label = 'Usar a logo do meu site Nextia (já cadastrada)'"), 'rótulo logo do site');
  assert.ok(migration0054.includes('ON CONFLICT (group_id, option_key) DO NOTHING'), 'inserção idempotente');
  // Servidor grava arquivo também no modo criar e rejeita divergência de total.
  assert.ok(serverSrc.includes('artFileData'), 'arquivo gravado nos modos upload e criar');
  assert.ok(serverSrc.includes('expectedTotalCents'), 'trava de divergência resumo × pedido');
  assert.ok(serverSrc.includes('buildStoredSelections(quote'), 'pedido grava seleções do resumo do servidor');
  assert.ok(serverSrc.includes('clientSiteLogoUrl'), 'elegibilidade da logo verificada no servidor');
});

check('configurador (contrato no código): matriz sem deltas, indisponível sem total, arte clara', () => {
  assert.ok(configuratorSrc.includes('matrixComboPrice'), 'preço da combinação por opção');
  assert.ok(configuratorSrc.includes('indisponível nesta combinação'), 'opção indisponível rotulada');
  assert.ok(configuratorSrc.includes('Esta combinação não está disponível'), 'aviso sem total');
  assert.ok(configuratorSrc.includes('availableQuantities'), 'orientação com quantidades disponíveis');
  assert.ok(configuratorSrc.includes('Enviar minha logo (opcional)'), 'logo opcional ao criar arte');
  assert.ok(configuratorSrc.includes('Nome do negócio') && configuratorSrc.includes('Texto que deve aparecer na arte'), 'briefing da arte');
  assert.ok(configuratorSrc.includes('siteLogoEligible'), 'logo do site só com elegibilidade');
  assert.ok(!configuratorSrc.includes("mode: 'site-logo'"), 'sem padrão site-logo (chave inexistente)');
  assert.ok(!configuratorSrc.includes("selections[group.key] = 'site-logo'"), 'sem default de arte inválido');
  assert.ok(configuratorSrc.includes('serverResult.key === quoteKey'), 'resposta de seleção antiga descartada');
});

check('produto sem grupos: venda = catálogo × quantidade', () => {
  const quote = computeStoreQuote(
    { name: 'Modelo premium de salão', costCents: 0, salePriceCents: 14900, pricingMode: 'fixed', marginPercent: 40, minMarginPercent: 25, baseQuantity: 1 },
    [], {}, { quantity: 2 },
  );
  assert.equal(quote.ok, true);
  assert.equal(quote.saleCents, 29800);
  assert.equal(quote.costCents, 0);
  assert.equal(quote.quantity, 2);
});

check('Margin Guard: venda nunca abaixo de custo + margem mínima nem de R$ 1,00', () => {
  const product = { name: 'Teste', costCents: 1000, salePriceCents: 2000, pricingMode: 'fixed', marginPercent: 10, minMarginPercent: 25, baseQuantity: 1 };
  const groups = [{ key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 10, options: [opt('a', 'A', 0, { isDefault: true })] }];
  const quote = computeStoreQuote(product, groups, {}, {});
  assert.equal(quote.ok, true);
  assert.equal(quote.saleCents, 1250); // ceil(1000*1.25), não 1100 (margem 10%)
  assert.ok(quote.saleCents >= Math.ceil(quote.costCents * 1.25));

  const tiny = computeStoreQuote(
    { ...product, costCents: 10, marginPercent: 40 },
    groups, {}, {},
  );
  assert.equal(tiny.saleCents, 100); // piso de R$ 1,00
});

check('erros: largura 0, área mínima, quantidade 0 e 999, opção inválida, grupo sem default', () => {
  const zeroWidth = computeStoreQuote(bannerProduct, bannerGroups, {}, { widthM: 0, heightM: 1 });
  assert.equal(zeroWidth.ok, false);
  assert.ok(zeroWidth.errors.some((e) => e.includes('largura')));

  const tinyArea = computeStoreQuote(bannerProduct, bannerGroups, {}, { widthM: 0.5, heightM: 0.5 });
  assert.equal(tinyArea.ok, false);
  assert.ok(tinyArea.errors.some((e) => e.includes('0,50 m²')));

  const qtyZero = computeStoreQuote(uniformeProduct, uniformeGroups, {}, { quantity: 0 });
  assert.equal(qtyZero.ok, false);
  assert.ok(qtyZero.errors.some((e) => e.includes('Quantidade')));

  const qty999 = computeStoreQuote(uniformeProduct, uniformeGroups, {}, { quantity: 999 });
  assert.equal(qty999.ok, false);
  assert.ok(qty999.errors.some((e) => e.includes('entre 1 e 50')));

  const invalidOption = computeStoreQuote(uniformeProduct, uniformeGroups, { modelo: 'inexistente' }, { quantity: 1 });
  assert.equal(invalidOption.ok, false);
  assert.ok(invalidOption.errors.some((e) => e.includes('Opção inválida')));

  const noDefaultGroups = [{ key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 10, options: [opt('a', 'A', 0)] }];
  const missing = computeStoreQuote(uniformeProduct, noDefaultGroups, {}, { quantity: 1 });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some((e) => e.includes('Selecione uma opção')));
});

check('custo negativo por desconto maior que a base é erro', () => {
  const product = { name: 'Teste', costCents: 100, salePriceCents: 500, pricingMode: 'fixed', marginPercent: 40, minMarginPercent: 25, baseQuantity: 1 };
  const groups = [{ key: 'modelo', label: 'Modelo', inputType: 'select', required: true, sortOrder: 10, options: [opt('x', 'X', -500, { isDefault: true })] }];
  const quote = computeStoreQuote(product, groups, {}, {});
  assert.equal(quote.ok, false);
  assert.ok(quote.errors.some((e) => e.includes('negativo')));
});

// --- Arte ---
const artGroup = uniformeGroups.find((group) => group.key === 'arte');
check('arte: upload sem arquivo é erro; com PNG ok; GIF e arquivo gigante são erro', () => {
  assert.equal(validateArtSelection({ mode: 'upload' }, artGroup).ok, false);
  assert.match(validateArtSelection({ mode: 'upload' }, artGroup).error, /Envie o arquivo/);
  assert.equal(validateArtSelection({ mode: 'upload', fileName: 'logo.png', mime: 'image/png', dataBase64: 'aGVsbG8=' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'upload', fileName: 'logo.gif', mime: 'image/gif', dataBase64: 'aGVsbG8=' }, artGroup).ok, false);
  assert.equal(validateArtSelection({ mode: 'upload', fileName: 'logo.png', mime: 'image/png', dataBase64: 'A'.repeat(6700001) }, artGroup).ok, false);
  assert.equal(validateArtSelection({ mode: 'upload', fileName: 'logo.svg', mime: 'image/svg+xml', dataBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, artGroup).ok, true);
});

check('arte: logo-do-site elegível ok; criar exige logo ou briefing; modo inválido é erro', () => {
  assert.equal(validateArtSelection({ mode: 'logo-do-site' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'logo-do-site' }, artGroup, { siteLogoEligible: false }).ok, false);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo' }, artGroup).ok, false);
  assert.equal(validateArtSelection({ mode: 'criar-com-minha-logo', businessName: 'Salão da Maria' }, artGroup).ok, true);
  assert.equal(validateArtSelection({ mode: 'modo-estranho' }, artGroup).ok, false);
  assert.equal(validateArtSelection(null, null).ok, true);
  assert.deepEqual(STORE_ART_MIME_TYPES, ['image/png', 'image/jpeg', 'image/svg+xml', 'application/pdf']);
});

// --- Add-ons de cliente e contrato ---
check('recomputeContractMonthlyCents: mensal soma 1×, anual soma 12×', () => {
  assert.equal(recomputeContractMonthlyCents({ planPeriodAmountCents: 9900, billingCycle: 'monthly', activeMonthlyAddonsCents: 4900 }), 14800);
  assert.equal(recomputeContractMonthlyCents({ planPeriodAmountCents: 98400, billingCycle: 'annual', activeMonthlyAddonsCents: 4900 }), 157200);
  assert.equal(recomputeContractMonthlyCents({ planPeriodAmountCents: 9900, billingCycle: 'monthly', activeMonthlyAddonsCents: 0 }), 9900);
});

check('validateAddonMargin bloqueia abaixo de custo + 25%', () => {
  assert.equal(validateAddonMargin(4900, 1500), null);
  assert.equal(validateAddonMargin(1875, 1500), null); // limite exato ceil(1500*1.25)
  assert.match(validateAddonMargin(1874, 1500), /Margin Guard/);
  assert.match(validateAddonMargin(1000, 1500), /Margin Guard/);
  assert.equal(validateAddonMargin(9900, 0), null);
  assert.match(validateAddonMargin(0, 0), /inválido/);
});

check('computePlanPeriodBaseCents deriva a base sem add-ons (mensal e anual)', () => {
  const monthly = computePlanPeriodBaseCents({
    periodAmountCents: 14800, periodMonths: 1,
    monthlyItems: [
      { code: 'plan-pro', amountCents: 9900, billingCycle: 'monthly' },
      { code: 'addon-bot-whatsapp', amountCents: 4900, billingCycle: 'monthly' },
    ],
  });
  assert.equal(monthly.baseCents, 9900);
  assert.equal(monthly.monthlyAddonsCents, 4900);

  const annual = computePlanPeriodBaseCents({
    periodAmountCents: 157200, periodMonths: 12,
    monthlyItems: [
      { code: 'plan-pro-annual', amountCents: 98400, billingCycle: 'annual' },
      { code: 'addon-bot-whatsapp', amountCents: 4900, billingCycle: 'monthly' },
    ],
  });
  assert.equal(annual.baseCents, 98400);
});

check('extractSelectionAddons ignora plano, ativação e domínio', () => {
  const addons = extractSelectionAddons({
    monthlyItems: [
      { code: 'plan-pro', name: 'Plano', amountCents: 9900, billingCycle: 'monthly' },
      { code: 'addon-agendamento', name: 'Agendamento', amountCents: 2900, billingCycle: 'monthly' },
    ],
    oneTimeItems: [
      { code: 'activation-pro', name: 'Ativação', amountCents: 24700, billingCycle: 'one_time' },
      { code: 'domain-registration', name: 'Domínio', amountCents: 5000, billingCycle: 'one_time' },
      { code: 'addon-logo-profissional', name: 'Logo', amountCents: 9990, billingCycle: 'one_time' },
    ],
  });
  assert.deepEqual(addons.map((a) => a.code), ['addon-agendamento', 'addon-logo-profissional']);
});

// --- Serialização de opções: público sem custo ---
check('serializeOptionGroups público expõe delta de venda, nunca custo', () => {
  const serialized = serializeOptionGroups(uniformeGroups, 87);
  const modelo = serialized.find((group) => group.key === 'modelo');
  const polo = modelo.options.find((option) => option.key === 'polo');
  assert.equal(polo.saleDeltaCents, 1496); // round(800*1.87)
  assert.equal('costDeltaCents' in polo, false);
  assert.equal('id' in modelo, false);
  const quantidade = serialized.find((group) => group.key === 'quantidade');
  assert.equal(quantidade.inputType, 'quantity');
  assert.equal(quantidade.minValue, 1);
  assert.equal(quantidade.maxValue, 50);
});

check('serializeOptionGroups Admin expõe custo, ids e inativos', () => {
  const groups = [{ ...uniformeGroups[0], id: 'g1', options: uniformeGroups[0].options.map((o, i) => ({ ...o, id: `o${i}`, active: i !== 2 })) }];
  const serialized = serializeOptionGroups(groups, 87, { includeCost: true });
  assert.equal(serialized[0].id, 'g1');
  assert.equal(serialized[0].options.length, 3);
  assert.equal(serialized[0].options[1].costDeltaCents, 800);
  assert.equal(serialized[0].options[2].active, false);
  assert.equal(saleDeltaCents(800, 87), 1496);
  assert.equal(saleDeltaCents(-400, 87), -748);
});

check('validações de grupo/opção do Admin', () => {
  assert.equal(validateOptionGroupFields({ groupKey: 'cor', label: 'Cor', inputType: 'select', sortOrder: 10, minValue: null, maxValue: null }), null);
  assert.match(validateOptionGroupFields({ groupKey: 'Cor!', label: 'Cor', inputType: 'select', sortOrder: 10 }), /Chave do grupo/);
  assert.match(validateOptionGroupFields({ groupKey: 'cor', label: 'Cor', inputType: 'texto', sortOrder: 10 }), /Tipo de campo/);
  assert.match(validateOptionGroupFields({ groupKey: 'qtd', label: 'Qtd', inputType: 'quantity', sortOrder: 10, minValue: 10, maxValue: 5 }), /mínimo/);
  assert.equal(validateOptionFields({ optionKey: 'GG', label: 'GG', costDeltaCents: 300, costScope: 'unit', quantityValue: null, sortOrder: 10 }, 'select'), null);
  assert.match(validateOptionFields({ optionKey: 'q500', label: '500', costDeltaCents: 0, costScope: 'total', quantityValue: null, sortOrder: 10 }, 'quantity_select'), /quantityValue/);
  assert.match(validateOptionFields({ optionKey: 'x', label: 'X', costDeltaCents: 1.5, costScope: 'unit', quantityValue: null, sortOrder: 10 }, 'select'), /Delta de custo/);
});

// --- Segmentos, add-ons e planos ---
check('segmento: serialização e validação', () => {
  const segment = serializeStoreSegment({
    id: 's1', slug: 'saloes', label: 'Salão de Beleza', hero_title: 'Modernize!', hero_subtitle: 'Agenda cheia',
    accent_color: '#EC4899', icon_name: 'scissors', demo_path: '/demo/salao-elegance', template_slug: 'salao-elegance',
    offer_monthly_cents: 4900, offer_activation_cents: 19700, sort_order: 10, texts: { highlights: ['a'] }, active: true,
  });
  assert.equal(segment.offerMonthlyCents, 4900);
  assert.equal(segment.templateSlug, 'salao-elegance');
  assert.equal('active' in segment, false);
  assert.equal(validateStoreSegmentFields({ slug: 'saloes', label: 'Salão', accentColor: '#EC4899', sortOrder: 10 }), null);
  assert.match(validateStoreSegmentFields({ slug: 'Salões', label: 'Salão', sortOrder: 10 }), /Slug/);
  assert.match(validateStoreSegmentFields({ slug: 'saloes', label: 'Salão', accentColor: 'rosa', sortOrder: 10 }), /Cor/);
});

check('add-on da loja: serialização pública sem custo e validação com Margin Guard', () => {
  const row = {
    code: 'addon-bot-whatsapp', name: 'Bot de WhatsApp', description: 'Atendimento 24h',
    amount_cents: 4900, billing_cycle: 'monthly', cost_cents: 1500, icon_name: 'message-circle',
    sort_order: 10, active: true, service_slug: 'sites-prontos', eligible_segments: ['saloes'],
  };
  const publicAddon = serializeStoreAddon(row);
  assert.equal(publicAddon.amountCents, 4900);
  assert.equal('costCents' in publicAddon, false);
  const adminAddon = serializeStoreAddon(row, { includeCost: true });
  assert.equal(adminAddon.costCents, 1500);
  assert.equal(validateStoreAddonFields({ code: 'addon-x', name: 'X', amountCents: 4900, costCents: 1500, billingCycle: 'monthly', sortOrder: 10 }), null);
  assert.match(validateStoreAddonFields({ code: 'addon-x', name: 'X', amountCents: 1000, costCents: 1500, billingCycle: 'monthly', sortOrder: 10 }), /Margin Guard/);
});

check('buildPlansDetail monta colunas e matriz com defaults', () => {
  const detail = buildPlansDetail(
    [
      { id: 'salao', name: 'Site de Salão', monthlyCents: 4900, activationCents: 19700, badge: 'Oferta do segmento' },
      { id: 'start', name: 'Nextia Start', monthlyCents: 5900, activationCents: 19700, badge: null },
    ],
    [
      { plan_id: 'salao', feature_key: 'agendamento-online', label: 'Agendamento online', included: true, note: null, sort_order: 30 },
      { plan_id: 'start', feature_key: 'agendamento-online', label: 'Agendamento online', included: false, note: 'Add-on', sort_order: 30 },
      { plan_id: 'salao', feature_key: 'paginas', label: 'Páginas e seções', included: true, note: 'Até 5 seções', sort_order: 20 },
    ],
  );
  assert.equal(detail.columns[0].badge, 'Oferta do segmento');
  assert.equal(detail.features[0].key, 'paginas'); // ordenado por sortOrder
  assert.equal(detail.features[0].values.start.included, false); // default quando falta linha
  assert.equal(detail.features[1].values.salao.included, true);
  assert.equal(detail.features[1].values.start.note, 'Add-on');
});

check('serializeClientAddon público não expõe custo', () => {
  const addon = serializeClientAddon({
    id: 'a1', addon_code: 'addon-blog', addon_name: 'Blog no site', billing_cycle: 'monthly',
    amount_cents: 3900, cost_cents: 1000, status: 'active', order_id: null, contract_id: 'c1',
    started_at: '2026-12-20T00:00:00Z', created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z',
  });
  assert.equal(addon.status, 'active');
  assert.equal('costCents' in addon, false);
  assert.equal(serializeClientAddon({ id: 'a1', addon_code: 'x', billing_cycle: 'monthly', amount_cents: 1, cost_cents: 5, status: 'active', user_id: 'u1' }, { admin: true }).costCents, 5);
});

// --- Modelos por segmento e site do cliente ---
const validPalette = {
  primary: '#1E3A8A', secondary: '#0F172A', accent: '#BFDBFE',
  background: '#F4F7FD', surface: '#FFFFFF', text: '#16233F',
};
check('paleta: válida passa; cor faltando ou fora do formato é rejeitada', () => {
  assert.equal(validateTemplatePalette(validPalette), null);
  assert.match(validateTemplatePalette({ ...validPalette, primary: 'azul' }), /primary/);
  const { text, ...withoutText } = validPalette;
  assert.match(validateTemplatePalette(withoutText), /text/);
  assert.match(validateTemplatePalette(null), /Paleta inválida/);
});

check('modelo: validação completa e troca para outro segmento é erro', () => {
  const fields = {
    slug: 'advocacia-classico-juridico', segmentSlug: 'advocacia', name: 'Clássico Jurídico',
    palette: validPalette, cardLayout: 'lista', iconSet: 'classico', heroStyle: 'foto', sortOrder: 10,
  };
  assert.equal(validateSiteTemplateFields(fields), null);
  assert.match(validateSiteTemplateFields({ ...fields, cardLayout: 'carrossel' }), /Layout/);
  const template = { slug: fields.slug, segmentSlug: 'advocacia', active: true };
  assert.equal(validateTemplateForSegment(template, 'advocacia'), null);
  assert.match(validateTemplateForSegment(template, 'saloes'), /outro segmento/);
  assert.match(validateTemplateForSegment({ ...template, active: false }, 'advocacia'), /não está disponível/);
  assert.match(validateTemplateForSegment(null, 'advocacia'), /não encontrado/);
});

check('resolveSiteSource prioriza site ativo, depois demo, depois site inativo', () => {
  const preview = { id: 'p1' };
  assert.equal(resolveSiteSource({ lifecycle_status: 'active' }, preview), 'site');
  assert.equal(resolveSiteSource({ lifecycle_status: 'demo' }, preview), 'preview');
  assert.equal(resolveSiteSource(null, preview), 'preview');
  assert.equal(resolveSiteSource({ lifecycle_status: 'suspended' }, null), 'site');
  assert.equal(resolveSiteSource(null, null), null);
});

check('conteúdo do site: limites validados e normalização mapeia a prévia', () => {
  const ok = validateSiteContent({
    headline: 'Salão da Ana', about: 'Beleza com carinho',
    services: [{ name: 'Corte', price: 'R$ 60', description: 'Corte feminino' }],
    hours: [{ day: 'Segunda', open: '09:00', close: '18:00' }],
    phone: '(14) 99999-0000', whatsapp: '14999990000', address: 'Rua A, 100',
    photos: ['/loja/hero.jpg'], primaryColorOverride: '#EC4899',
  });
  assert.equal(ok.ok, true, ok.errors.join('; '));
  assert.equal(ok.content.services[0].name, 'Corte');

  const tooMany = validateSiteContent({ services: Array.from({ length: 21 }, (_, i) => ({ name: `S${i}` })) });
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.errors.some((e) => e.includes('20 serviços')));

  const badPhoto = validateSiteContent({ photos: ['javascript:alert(1)'] });
  assert.equal(badPhoto.ok, false);

  const badColor = validateSiteContent({ primaryColorOverride: 'rosa' });
  assert.equal(badColor.ok, false);

  const view = normalizeSiteContentView({
    headline: 'Oi', aboutText: 'Sobre nós',
    services: [{ title: 'Corte', description: 'desc' }],
    phone: '123', whatsapp: '(14) 98888-7777',
  }, { primaryColor: '#123456' });
  assert.equal(view.about, 'Sobre nós');
  assert.equal(view.services[0].name, 'Corte');
  assert.equal(view.whatsapp, '14988887777');
  assert.equal(view.primaryColorOverride, '#123456');

  const merged = mergeSiteContent(
    { headline: 'Antigo', aboutText: 'Antigo', eyebrow: 'Beleza', services: [] },
    ok.content,
  );
  assert.equal(merged.eyebrow, 'Beleza'); // preserva chaves da demo
  assert.equal(merged.aboutText, 'Beleza com carinho');
  assert.equal(merged.services[0].title, 'Corte');
});

check('aggregateReportSeries preenche dias sem eventos e preserva somas', () => {
  const series = aggregateReportSeries([
    { date: '2026-12-20', visitas: 10, agendamentos: 2, pedidos: 1, contatos: 3 },
    { date: '2026-12-18', visitas: 5, agendamentos: 0, pedidos: 0, contatos: 1 },
  ], 5, '2026-12-20');
  assert.equal(series.length, 5);
  assert.deepEqual(series.map((day) => day.date), ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(series[0].visitas, 0);
  assert.equal(series[2].visitas, 5);
  assert.equal(series[4].agendamentos, 2);
  assert.equal(series.reduce((sum, day) => sum + day.visitas, 0), 15);
  assert.deepEqual(STORE_EVENT_TYPES, ['visita', 'agendamento', 'pedido', 'contato', 'whatsapp_click']);
});

// --- Compatibilidade V1/V2 nos serializers existentes ---
check('serializeSupplierOrder com quote usa total configurado (não multiplica)', () => {
  const order = v1.serializeSupplierOrder({
    id: 'o1', public_code: 'LOJA-0010', product_slug: 'uniforme-salao',
    product_name_snapshot: 'Uniforme do salão (camiseta)', photo_url: '/loja/uniforme.jpg',
    sale_price_cents: 108460, cost_cents: 58000, quantity: 10, status: 'recebido',
    payment_status: 'pago', delivery_address: {}, status_history: [],
    selections: { modelo: 'polo', quantity: 10 },
    quote: { saleCents: 108460, costCents: 58000, summary: [{ groupKey: 'modelo', groupLabel: 'Modelo', optionKey: 'polo', label: 'Polo' }], breakdown: [{ label: 'base', amountCents: 108460 }] },
    art_mode: 'criar-com-minha-logo', art_filename: null, area_m2: null,
    created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z',
  }, { admin: true });
  assert.equal(order.totalCents, 108460);
  assert.equal(order.costCents, 58000);
  assert.equal(order.marginCents, 50460);
  assert.equal(order.summary[0].label, 'Polo');
  assert.equal(order.artMode, 'criar-com-minha-logo');
  assert.equal(order.selections.modelo, 'polo');
});

check('serializeStoreProduct V2: público com pricingMode/baseQuantity, Admin com margens', () => {
  const row = {
    id: 'p1', slug: 'banner-lona', name: 'Banner', category: 'grafica', description: '',
    sale_price_cents: 7990, cost_cents: 4500, supplier: 'AtualCard', photo_url: '/loja/banner.jpg',
    delivery_days: 6, kind: 'produto', recurring: false, badge: null, active: true, sort_order: 30,
    pricing_mode: 'per_m2', margin_percent: 78, min_margin_percent: 25, base_quantity: 1,
  };
  const publicProduct = v1.serializeStoreProduct(row);
  assert.equal(publicProduct.pricingMode, 'per_m2');
  assert.equal(publicProduct.baseQuantity, 1);
  assert.equal('marginPercent' in publicProduct, false);
  // Vitrine nunca recebe nome de fornecedor nem fonte do modelo (Antonio, 20/12/2026).
  assert.equal('supplier' in publicProduct, false);
  assert.equal('source' in publicProduct, false);
  assert.equal(publicProduct.deliveryByCep, false);
  assert.equal(publicProduct.defectExchangeDays, null);
  const adminProduct = v1.serializeStoreProduct(row, { includeCost: true });
  assert.equal(adminProduct.marginPercent, 78);
  assert.equal(adminProduct.minMarginPercent, 25);
  assert.equal(adminProduct.supplier, 'AtualCard');
  // Personalizados: flags neutras de prazo/garantia sem nomear o fornecedor.
  const podPublic = v1.serializeStoreProduct({ ...row, supplier: 'Uma Penca', production_days: 6 });
  assert.equal(podPublic.deliveryByCep, true);
  assert.equal(podPublic.defectExchangeDays, 30);
  assert.equal('supplier' in podPublic, false);
});

check('Margin Guard na gravação do produto (Admin)', () => {
  const base = {
    slug: 'teste', name: 'Teste', category: 'grafica', kind: 'produto',
    salePriceCents: 3990, costCents: 1900, deliveryDays: 5, sortOrder: 10,
    pricingMode: 'fixed', marginPercent: 110, minMarginPercent: 25, baseQuantity: 100,
  };
  assert.equal(v1.validateStoreProductFields(base), null);
  assert.match(v1.validateStoreProductFields({ ...base, marginPercent: 10 }), /Margin Guard/);
  assert.match(v1.validateStoreProductFields({ ...base, salePriceCents: 2000 }), /Margin Guard: preço abaixo/);
  assert.match(v1.validateStoreProductFields({ ...base, pricingMode: 'por-peso' }), /Modo de preço/);
});

check('sanitizeStoreSelections e resumo curto', () => {
  assert.deepEqual(sanitizeStoreSelections({ modelo: ' polo ', qtd: 3, ruim: { a: 1 }, nulo: null }), { modelo: 'polo', qtd: 3 });
  assert.equal(quoteSummaryShort([{ label: 'Polo' }, { label: 'GG' }]), 'Polo · GG');
  assert.ok(quoteSummaryShort([{ label: 'x'.repeat(200) }]).length <= 120);
});

// --- Contrato das rotas em server.js ---
check('ensureStoreSchema aplica 0036 + 0037 + 0038 + 0042 + 0043 + 0044 + 0045 + 0046', () => {
  for (const migration of ["'0036_loja_parceiros.sql'", "'0037_loja_completa.sql'", "'0038_modelos_segmentos.sql'", "'0042_precos_reais_atualcard.sql'", "'0043_atualcard_logado_coberturas.sql'", "'0044_precos_reais_umapenca.sql'", "'0045_prazo_umapenca_6_dias.sql'", "'0046_umapenca_restantes.sql'"]) {
    assert.ok(serverSrc.includes(migration), `migração não aplicada: ${migration}`);
  }
});

check('rotas V2 registradas', () => {
  for (const route of [
    "'/api/store/quote'", "'/api/store/segments'", "'/api/store/addons'", "'/api/store/plans-detail'",
    "'/api/store/templates'", "'/api/store/my-addons'", "'/api/store/addons/activate'",
    "'/api/store/my-site'", "'/api/store/site-events'", "'/api/store/my-reports'",
    "'/api/admin/store/segments'", "'/api/admin/store/addons'", "'/api/admin/store/plan-features'",
    "'/api/admin/store/templates'", "'/api/admin/store/reports'", "'/api/admin/store/client-addons'",
    'adminProductOptionsMatch', 'adminOptionGroupsMatch', 'adminOptionGroupMatch',
    'adminGroupOptionsMatch', 'adminOptionMatch', 'adminSupplierArtMatch',
    'myAddonActionMatch', 'adminClientAddonActionMatch', 'adminPlanFeatureMatch',
    'storeTemplateMatch', 'adminTemplateMatch', 'adminSegmentMatch', 'adminAddonMatch',
  ]) {
    assert.ok(serverSrc.includes(route), `rota ausente: ${route}`);
  }
});

check('cotação pública não expõe custo; custo só com sessão Admin', () => {
  const quoteRoute = extract(serverSrc, "if (url.pathname === '/api/store/quote'", "if (url.pathname === '/api/store/product-orders'");
  assert.ok(quoteRoute.includes("sessionProfile?.role === 'admin'"));
  assert.ok(quoteRoute.includes('publicQuote.costCents = quote.costCents'));
  assert.ok(quoteRoute.includes('computeStoreQuote(product, groups, selections'));
});

check('pedido configurado recalcula no servidor e grava selections/quote/arte', () => {
  const createOrder = extract(serverSrc, "if (url.pathname === '/api/store/product-orders' && req.method === 'POST')", "if (url.pathname === '/api/store/my-orders'");
  assert.ok(createOrder.includes('validateArtSelection(art || { mode: selections[artGroup.group_key] }, artGroup, { siteLogoEligible })'));
  assert.ok(createOrder.includes('const totalCents = quote.saleCents'));
  assert.ok(createOrder.includes('selections, quote, art_mode, art_filename, art_mime, art_data_base64, area_m2'));
  assert.ok(createOrder.includes('quantity: 1,'));
  assert.ok(createOrder.includes('unit_price: totalCents / 100'));
});

check('pedido de plano grava base sem add-ons e client_addons pendentes', () => {
  assert.ok(serverSrc.includes('plan_period_amount_cents'));
  assert.ok(serverSrc.includes('computePlanPeriodBaseCents({'));
  assert.ok(serverSrc.includes('extractSelectionAddons(selection)'));
  assert.ok(serverSrc.includes("ON CONFLICT (user_id, addon_code) WHERE status IN ('pendente', 'active', 'paused', 'aguardando_autorizacao', 'suspenso') DO NOTHING"));
});

check('processOrderPayment: branch de add-on avulso e ativação/cancelamento de pendentes', () => {
  assert.ok(serverSrc.includes('addonStandaloneOrder'));
  assert.ok(serverSrc.includes("SET status = 'active', started_at = COALESCE(started_at, NOW())"));
  assert.ok(serverSrc.includes("['rejected', 'cancelled', 'refunded', 'charged_back']"));
  assert.ok(serverSrc.includes('recalcContractAddons(client, targetContractId'));
  assert.ok(serverSrc.includes('syncContractSubscriptionAmount(addonRecalcInfo.contract'));
});

check('recálculo de contrato sincroniza preapproval do MP sem bloquear', () => {
  assert.ok(serverSrc.includes('${mpApiBaseUrl()}/preapproval/${encodeURIComponent(contract.subscription_id)}'));
  assert.ok(serverSrc.includes("method: 'PUT'"));
  assert.ok(serverSrc.includes("'sem_assinatura'"));
  assert.ok(serverSrc.includes("'falhou'"));
});

check('ativação de add-on: mensal só ativa com autorização; senão checkout', () => {
  const activate = extract(serverSrc, "if (url.pathname === '/api/store/addons/activate'", '// ===== Loja V2: site do cliente =====');
  assert.ok(activate.includes("addon.billing_cycle === 'monthly' && contract"));
  assert.ok(activate.includes('aguardando_autorizacao'));
  assert.ok(activate.includes('awaitingAuthorization'));
  assert.ok(activate.includes('activated: activatedNow'));
  assert.ok(activate.includes("item_type, item_id, item_name"));
  assert.ok(activate.includes("'service',$3,$4,$5,$5,$5,'BRL'"));
  assert.ok(activate.includes('checkoutUrl, orderId: commercialOrderId'));
  assert.ok(activate.includes("status = 'cancelled', cancelled_at = NOW()"));
});

check('my-site resolve demo/site e valida troca de segmento', () => {
  assert.ok(serverSrc.includes('resolveClientSite(client, sessionProfile.id)'));
  assert.ok(serverSrc.includes("code: 'NO_SITE'"));
  assert.ok(serverSrc.includes('validateTemplateForSegment(template, effectiveSegment)'));
  assert.ok(serverSrc.includes('revision = revision + 1'));
  assert.ok(serverSrc.includes('content_revision = COALESCE(content_revision, 0) + 1'));
});

check('eventos do site com rate-limit e visita registrada na demo pública', () => {
  assert.ok(serverSrc.includes('storeEventLimiter.allow'));
  assert.ok(serverSrc.includes('INSERT INTO public.site_events (site_key, user_id, event_type, metadata)'));
  assert.ok(acquisitionSrc.includes("'visita'"));
  assert.ok(acquisitionSrc.includes("to_regclass('public.site_events')"));
});

check('relatórios usam site_events, supplier_orders e receita de commercial_orders', () => {
  assert.ok(serverSrc.includes('aggregateReportSeries(seriesResult.rows, days)'));
  assert.ok(serverSrc.includes("(quote->>'saleCents')::int"));
  assert.ok(serverSrc.includes("status IN ('paid', 'active')"));
  assert.ok(serverSrc.includes('byClient.slice(0, 50)'));
});

check('Admin baixa a arte como binário com Content-Disposition', () => {
  assert.ok(serverSrc.includes("Buffer.from(String(order.art_data_base64), 'base64')"));
  assert.ok(serverSrc.includes('attachment; filename='));
  assert.ok(serverSrc.includes('Este pedido não tem arte enviada pelo cliente.'));
});

// --- Migração 0037 ---
check('0037 cria tabelas/colunas da loja completa', () => {
  for (const fragment of [
    "ADD COLUMN IF NOT EXISTS pricing_mode TEXT NOT NULL DEFAULT 'fixed'",
    "CHECK (pricing_mode IN ('fixed', 'per_unit', 'per_m2'))",
    'margin_percent INTEGER NOT NULL DEFAULT 40',
    'min_margin_percent INTEGER NOT NULL DEFAULT 25',
    'base_quantity INTEGER NOT NULL DEFAULT 1',
    'CREATE TABLE IF NOT EXISTS public.partner_product_option_groups',
    'CREATE TABLE IF NOT EXISTS public.partner_product_options',
    "CHECK (input_type IN ('select', 'quantity', 'quantity_select', 'dimensions', 'art', 'toggle'))",
    "CHECK (cost_scope IN ('unit', 'total'))",
    'UNIQUE (product_id, group_key)',
    'UNIQUE (group_id, option_key)',
    'ADD COLUMN IF NOT EXISTS selections JSONB',
    'ADD COLUMN IF NOT EXISTS quote JSONB',
    'ADD COLUMN IF NOT EXISTS art_data_base64 TEXT',
    'ADD COLUMN IF NOT EXISTS area_m2 NUMERIC',
    'CREATE TABLE IF NOT EXISTS public.store_segments',
    'CREATE TABLE IF NOT EXISTS public.client_addons',
    "CHECK (status IN ('pendente', 'active', 'paused', 'cancelled'))",
    'WHERE status IN (\'pendente\', \'active\', \'paused\')',
    'ADD COLUMN IF NOT EXISTS plan_period_amount_cents INTEGER',
    'CREATE TABLE IF NOT EXISTS public.plan_features',
    'UNIQUE (plan_id, feature_key)',
    'ADD COLUMN IF NOT EXISTS cost_cents INTEGER NOT NULL DEFAULT 0',
    'ADD COLUMN IF NOT EXISTS eligible_segments TEXT[]',
  ]) {
    assert.ok(migration0037.includes(fragment), `fragmento ausente na 0037: ${fragment}`);
  }
});

check('0037 atualiza margens/modos dos produtos semeados', () => {
  for (const fragment of [
    "SET margin_percent = 110, base_quantity = 100 WHERE slug = 'cartoes-visita-100' AND margin_percent = 40",
    "SET margin_percent = 210, base_quantity = 500 WHERE slug = 'panfletos-500' AND margin_percent = 40",
    "SET pricing_mode = 'per_m2', margin_percent = 78 WHERE slug = 'banner-lona' AND margin_percent = 40",
    "SET pricing_mode = 'per_unit', margin_percent = 87 WHERE slug = 'uniforme-salao' AND margin_percent = 40",
    "SET pricing_mode = 'per_unit', margin_percent = 133 WHERE slug = 'caneca-personalizada' AND margin_percent = 40",
    "SET pricing_mode = 'per_unit', margin_percent = 149 WHERE slug = 'ecobag-personalizada' AND margin_percent = 40",
  ]) {
    assert.ok(migration0037.includes(fragment), `update ausente: ${fragment}`);
  }
});

check('0037 semeia opções com deltas e escopos esperados', () => {
  for (const fragment of [
    "('uniforme-salao', 'modelo', 'polo', 'Polo', 800, 'unit'",
    "('uniforme-salao', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2000, 'total'",
    "('cartoes-visita-100', 'quantidade', 'q500', '500 un.', 2600, 'total', 500",
    "('panfletos-500', 'quantidade', 'q5000', '5.000 un.', 5600, 'total', 5000",
    "('banner-lona', 'material', 'lona-blackout', 'Lona blackout (não passa luz)', 1200, 'unit'",
    "('banner-lona', 'ilhos', 'com-ilhos', 'Com ilhós', 300, 'total'",
    "('caneca-personalizada', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 1500, 'total'",
    "('uniforme-salao', 'quantidade', 'Quantidade', 'quantity', 40, 1, 50)",
    "('banner-lona', 'dimensoes', 'Medidas (largura × altura em metros)', 'dimensions', 10, 0.3, 10)",
  ]) {
    assert.ok(migration0037.includes(fragment), `seed de opção ausente: ${fragment}`);
  }
});

check('0037 semeia 12 segmentos, oferta do salão e 10 add-ons elegíveis', () => {
  const segmentSlugs = ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'contabilidade', 'advocacia',
    'floricultura', 'restaurantes', 'lojas-varejo', 'clinicas-saude', 'pet-shops', 'academias'];
  for (const slug of segmentSlugs) {
    assert.ok(migration0037.includes(`('${slug}',`), `segmento ausente: ${slug}`);
  }
  assert.ok(migration0037.includes("'Modernize seu salão com um clique!'"));
  assert.ok(migration0037.includes("'salao-elegance', 4900, 19700, 10"));
  for (const code of ['addon-bot-whatsapp', 'addon-loja-virtual', 'addon-agendamento', 'addon-google-meu-negocio',
    'addon-logo-profissional', 'addon-redes-sociais', 'addon-email-profissional', 'addon-seguranca-extra',
    'addon-pagina-extra', 'addon-blog']) {
    assert.ok(migration0037.includes(`('${code}',`), `add-on ausente: ${code}`);
  }
  assert.ok(migration0037.includes("'sites-prontos', TRUE, 1500, 'message-circle', 10"));
  assert.ok(migration0037.includes("('salao', 'agendamento-online', 'Agendamento online', TRUE"));
  assert.ok(migration0037.includes("('business', 'loja-virtual', 'Loja virtual / catálogo digital', TRUE"));
});

// --- Migração 0038 ---
check('0038 cria site_templates/site_events e colunas do site ativo', () => {
  for (const fragment of [
    'CREATE TABLE IF NOT EXISTS public.site_templates',
    "CHECK (card_layout IN ('grade', 'lista', 'destaque', 'mosaico'))",
    "CHECK (icon_set IN ('classico', 'moderno', 'minimalista', 'premium'))",
    "CHECK (hero_style IN ('foto', 'gradiente', 'dividido', 'centralizado'))",
    'CREATE TABLE IF NOT EXISTS public.site_events',
    "CHECK (event_type IN ('visita', 'agendamento', 'pedido', 'contato', 'whatsapp_click'))",
    '(user_id, event_type, created_at)',
    "to_regclass('public.site_instances')",
    'ADD COLUMN IF NOT EXISTS template_slug TEXT',
    'ADD COLUMN IF NOT EXISTS content JSONB',
  ]) {
    assert.ok(migration0038.includes(fragment), `fragmento ausente na 0038: ${fragment}`);
  }
});

check('0038 semeia 49 modelos com a contagem por segmento pedida', () => {
  const expected = {
    saloes: 5, barbearia: 4, 'clinica-estetica': 5, 'unhas-design': 3, contabilidade: 5,
    advocacia: 5, floricultura: 3, restaurantes: 5, 'lojas-varejo': 5, 'clinicas-saude': 3,
    'pet-shops': 3, academias: 3,
  };
  const matches = [...migration0038.matchAll(/\('([a-z0-9-]+)', '(saloes|barbearia|clinica-estetica|unhas-design|contabilidade|advocacia|floricultura|restaurantes|lojas-varejo|clinicas-saude|pet-shops|academias)'/g)];
  assert.equal(matches.length, 49);
  const counts = {};
  for (const match of matches) counts[match[2]] = (counts[match[2]] || 0) + 1;
  assert.deepEqual(counts, expected);
  for (const slug of ['advocacia-classico-juridico', 'advocacia-moderno-corporativo', 'advocacia-premium-escuro',
    'advocacia-minimalista-claro', 'advocacia-institucional-azul']) {
    assert.ok(migration0038.includes(`('${slug}', 'advocacia'`), `modelo ausente: ${slug}`);
  }
  // Toda paleta semeada tem as 6 cores em #RRGGBB.
  const palettes = [...migration0038.matchAll(/'\{"primary":"(#[0-9A-Fa-f]{6})","secondary":"(#[0-9A-Fa-f]{6})","accent":"(#[0-9A-Fa-f]{6})","background":"(#[0-9A-Fa-f]{6})","surface":"(#[0-9A-Fa-f]{6})","text":"(#[0-9A-Fa-f]{6})"\}'::jsonb/g)];
  assert.equal(palettes.length, 49);
});

check('licença Personal: US$ 59 × 6,05 + 60% já descontando a taxa MP = R$ 601,90', () => {
  const result = computeLicenseSaleCents({ costUsdCents: 5900, usdBrlRate: 6.05, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90' });
  assert.equal(result.costBrlCents, 35695);
  assert.equal(result.saleCents, 60190);
  assert.equal(result.feeCents, 3003); // 60190 × 4,99%
  assert.equal(result.netProfitCents, 21492); // 60190 − 3003 − 35695
  assert.equal(result.guardApplied, false);
});

check('licença Personal: tabela por faixa de custo confere (câmbio 6,05, margem 60%, taxa 4,99%)', () => {
  const tiers = [
    [3200, 19360, 32690], [4100, 24805, 41790], [4900, 29645, 49990], [5100, 30855, 51990],
    [5900, 35695, 60190], [6100, 36905, 62190], [7100, 42955, 72390], [8500, 51425, 86690],
  ];
  for (const [usd, cost, sale] of tiers) {
    const result = computeLicenseSaleCents({ costUsdCents: usd, usdBrlRate: 6.05, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90' });
    assert.equal(result.costBrlCents, cost, `custo US$ ${usd / 100}`);
    assert.equal(result.saleCents, sale, `preço US$ ${usd / 100}`);
    assert.equal(result.saleCents % 100, 90, 'preço termina em ,90');
    // Lucro líquido após a taxa fica acima da margem mínima de 25% do custo.
    assert.ok(result.netProfitCents >= Math.ceil(cost * 0.25), `lucro líquido US$ ${usd / 100}`);
    assert.ok(result.saleCents > result.costBrlCents, 'nunca vende abaixo do custo');
  }
});

check('licença Personal: Margin Guard eleva margem abaixo do mínimo (líquido da taxa)', () => {
  const result = computeLicenseSaleCents({ costUsdCents: 4900, usdBrlRate: 6.05, marginPercent: 10, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90' });
  assert.equal(result.costBrlCents, 29645);
  assert.equal(result.guardFloorCents, 39003); // ceil(29645 × 1,25 ÷ 0,9501)
  assert.equal(result.saleCents, 39090); // piso arredondado ,90 para cima
  assert.equal(result.guardApplied, true);
  assert.ok(result.netProfitCents >= Math.ceil(29645 * 0.25));
});

check('licença Personal: fórmula antiga (sem taxa, sem arredondamento) continua reproduzível', () => {
  const result = computeLicenseSaleCents({ costUsdCents: 5900, usdBrlRate: 5.4, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 0, taxReservePercent: 0, saleRounding: 'none' });
  assert.equal(result.costBrlCents, 31860);
  assert.equal(result.saleCents, 50976);
});

check('licença Personal: câmbio editável recalcula do dólar e nunca vende abaixo do custo', () => {
  const result = computeLicenseSaleCents({ costUsdCents: 8500, usdBrlRate: 6.5, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90' });
  assert.equal(result.costBrlCents, 55250);
  assert.equal(result.saleCents, 93090);
  assert.ok(result.saleCents > result.costBrlCents);
  const withReserve = computeLicenseSaleCents({ costUsdCents: 8500, usdBrlRate: 6.5, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 6, saleRounding: '90' });
  assert.ok(withReserve.saleCents > result.saleCents, 'reserva de imposto entra no preço');
  assert.ok(withReserve.netProfitCents >= Math.ceil(55250 * 0.25));
});

check('premium 2 modos: com instalação soma o tempo do Antonio; só o modelo não soma', () => {
  const product = { costUsdCents: 5900, usdBrlRate: 6.05, marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90', installFeeCents: 19900, installFeePercent: 0 };
  const prices = computePremiumPrices(product);
  assert.equal(prices.licenseSaleCents, 60190);
  assert.equal(prices.installFeeCents, 19900);
  assert.equal(prices.withInstallCents, 80090);
  assert.equal(prices.netProfitCents, 21492);
  const withInstall = computePremiumQuote(product, 'com-instalacao');
  assert.equal(withInstall.saleCents, 80090);
  assert.equal(withInstall.breakdown.reduce((sum, line) => sum + line.amountCents, 0), 80090);
  assert.equal(withInstall.summary[0].label, 'Modelo + instalação Nextia');
  const licenseOnly = computePremiumQuote(product, 'so-modelo');
  assert.equal(licenseOnly.saleCents, 60190);
  assert.equal(licenseOnly.breakdown.length, 1);
  assert.equal(licenseOnly.summary[0].label, 'Só o modelo — na sua conta TemplateMonster');
  assert.ok(licenseOnly.breakdown[0].label.includes('licença Personal na sua conta'));
});

check('premium: taxa de instalação percentual e Margin Guard nos dois modos', () => {
  const product = { costUsdCents: 4900, usdBrlRate: 6.05, marginPercent: 10, minMarginPercent: 25, mpFeePercent: 4.99, taxReservePercent: 0, saleRounding: '90', installFeeCents: 19900, installFeePercent: 30 };
  const prices = computePremiumPrices(product);
  assert.equal(prices.licenseSaleCents, 39090); // guard líquido da taxa
  assert.equal(prices.installFeeCents, 11727); // ceil(39090 × 30%)
  assert.equal(prices.withInstallCents, 50817);
});

check('premium: consentimento da conta do cliente é exigido no pedido', () => {
  const product = { source: 'templatemonster' };
  assert.ok(validatePremiumConsent(product, {}), 'sem consentimento bloqueia');
  assert.ok(validatePremiumConsent(product, { tmConsent: false }), 'consentimento falso bloqueia');
  assert.equal(validatePremiumConsent(product, { tmConsent: true }), null);
  assert.equal(validatePremiumConsent(product, { tmConsent: true, tmAccountEmail: 'cliente@email.com' }), null);
  assert.ok(validatePremiumConsent(product, { tmConsent: true, tmAccountEmail: 'invalido' }), 'e-mail inválido bloqueia');
  assert.equal(validatePremiumConsent({ source: null }, {}), null, 'produto comum não exige consentimento');
  assert.ok(serverSrc.includes('validatePremiumConsent(product, body)'), 'rota de pedidos valida o consentimento');
  assert.ok(serverSrc.includes("'conta_criada'"), 'fluxo registra a etapa conta_criada');
});

check('migração 0047: 24 modelos reais TemplateMonster com preço Personal', () => {
  const slugs = [
    'premium-salao-gracell', 'premium-salao-durand', 'premium-salao-stylone',
    'premium-barbearia-jericho', 'premium-barbearia-barlabs', 'premium-barbearia-clip-cut',
    'premium-estetica-soothery', 'premium-estetica-espero', 'premium-estetica-skinfair',
    'premium-restaurante-la-food', 'premium-restaurante-ricardo', 'premium-restaurante-come-eat',
    'premium-loja-woostroid2', 'premium-loja-mania', 'premium-loja-paletto',
    'premium-clinica-dentalcare', 'premium-clinica-dental', 'premium-clinica-beclinic',
    'premium-contabilidade-cost-accountant', 'premium-contabilidade-calcue', 'premium-contabilidade-investero',
    'premium-advocacia-respes', 'premium-advocacia-lawboss', 'premium-advocacia-legalor',
  ];
  for (const slug of slugs) assert.ok(migration0047.includes(`('${slug}'`), `modelo ausente: ${slug}`);
  // Preços da tabela Personal (câmbio efetivo 6,05, margem 60%, taxa 4,99%, ,90).
  assert.ok(migration0047.includes("'premium-salao-gracell'"), 'gracell presente');
  assert.ok(migration0047.includes('60190, 35695'), 'faixa US$ 59 confere');
  assert.ok(migration0047.includes('32690, 19360'), 'faixa US$ 32 confere');
  assert.ok(migration0047.includes('86690, 51425'), 'faixa US$ 85 confere');
  assert.ok(migration0047.includes('ON CONFLICT (slug) DO NOTHING'), 'idempotente');
  // Modelo Personal na conta do cliente: consentimento + etapas, sem reuso.
  assert.ok(migration0047.includes('tm_consent'), 'consentimento registrado');
  assert.ok(migration0047.includes("'conta_criada'"), 'etapa conta_criada');
  assert.ok(migration0047.includes("DEFAULT 'Personal'"), 'licença Personal');
  assert.ok(!migration0047.includes('premium_license_uses'), 'sem contador de reuso');
  assert.ok(!migration0047.includes('CREATE TABLE IF NOT EXISTS public.premium_licenses'), 'sem tabela de licenças de revenda');
  // Seed estimado desativado uma única vez (guardado por fx_updated_at).
  assert.ok(migration0047.includes("'premium-salao-beleza-1'"), 'seed desativado');
  assert.ok(migration0047.includes('AND fx_updated_at IS NULL'), 'desativação guardada');
  assert.ok(serverSrc.includes("'0047_templatemonster_catalogo_real.sql'"), '0047 registrada no boot');
});

check('subdomínio: slug do nome do negócio com acentos e espaços', () => {
  assert.equal(slugifySubdomain('Salão Elegância & Cia'), 'salao-elegancia-cia');
  assert.equal(slugifySubdomain(''), 'meu-site');
});

check('domínio: validação, preço por extensão e extensão recusada', () => {
  const br = validateDomainName('MeuNegocio.com.br');
  assert.equal(br.ok, true);
  assert.equal(br.domain, 'meunegocio.com.br');
  assert.equal(br.priceCents, 5990);
  assert.equal(validateDomainName('meunegocio.com').priceCents, 7990);
  assert.equal(validateDomainName('meunegocio.xyz').ok, false);
  assert.equal(validateDomainName('sem-dominio').ok, false);
});

check('domínio WHOIS/RDAP: URL por extensão e interpretação das respostas simuladas', () => {
  assert.equal(domainRdapUrl('meunegocio.com.br'), 'https://rdap.registro.br/domain/meunegocio.com.br');
  assert.equal(domainRdapUrl('meunegocio.net.br'), 'https://rdap.registro.br/domain/meunegocio.net.br');
  assert.equal(domainRdapUrl('meunegocio.com'), 'https://rdap.org/domain/meunegocio.com');
  // Respostas simuladas do RDAP: 404 disponível, 200 registrado, resto indefinido.
  assert.equal(interpretRdapResponse(404), 'disponivel');
  assert.equal(interpretRdapResponse(200), 'registrado');
  assert.equal(interpretRdapResponse(429), 'indefinido');
  assert.equal(interpretRdapResponse(500), 'indefinido');
  assert.equal(interpretRdapResponse(undefined), 'indefinido');
});

check('domínio WHOIS/RDAP: disponibilidade final combina RDAP e base interna', () => {
  assert.equal(resolveDomainAvailability({ whoisStatus: 'disponivel', takenInternally: false }), 'disponivel');
  assert.equal(resolveDomainAvailability({ whoisStatus: 'registrado', takenInternally: false }), 'registrado');
  assert.equal(resolveDomainAvailability({ whoisStatus: 'indefinido', takenInternally: false }), 'indefinido');
  // Domínio já usado por outro cliente Nextia barra mesmo se o RDAP falhar.
  assert.equal(resolveDomainAvailability({ whoisStatus: 'disponivel', takenInternally: true }), 'registrado');
  assert.equal(resolveDomainAvailability({ whoisStatus: 'indefinido', takenInternally: true }), 'registrado');
  assert.ok(domainAvailabilityNote('disponivel', 3).includes('equipe Nextia em seu nome'));
  assert.ok(domainAvailabilityNote('indefinido', 5).includes('Não foi possível confirmar'));
  assert.ok(domainAvailabilityNote('registrado', 3).includes('já está registrado'));
});

check('domínio: preço de referência vem da configuração do Admin com fallback', () => {
  assert.equal(resolveDomainPriceCents(null, 'com.br'), 5990);
  assert.equal(resolveDomainPriceCents({ pricesCents: { 'com.br': 6490 } }, 'com.br'), 6490);
  assert.equal(resolveDomainPriceCents({ pricesCents: { 'com.br': 0 } }, 'com.br'), 5990);
  assert.equal(resolveDomainPriceCents({ pricesCents: {} }, 'com'), 7990);
});

check('0049: WHOIS + fila manual de registro, sem registrador automático', () => {
  for (const fragment of [
    'CREATE TABLE IF NOT EXISTS public.domain_settings',
    "'aguardando_registro'",
    'ADD COLUMN IF NOT EXISTS whois_status TEXT',
    'ADD COLUMN IF NOT EXISTS whois_checked_at TIMESTAMPTZ',
    'ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ',
    'ADD COLUMN IF NOT EXISTS manual_notes TEXT',
    'client_domains_manual_queue_idx',
  ]) {
    assert.ok(migration0049.includes(fragment), `fragmento ausente na 0049: ${fragment}`);
  }
  assert.ok(serverSrc.includes("'0049_dominios_whois_manual_montink_off.sql'"), '0049 registrada no boot');
  assert.ok(serverSrc.includes('rdap.registro.br/domain/'), 'RDAP do Registro.br no checador');
  assert.ok(serverSrc.includes('checkDomainWhois'), 'checador WHOIS presente');
  assert.ok(serverSrc.includes("domain_status = 'aguardando_registro'"), 'pagamento confirmado vira tarefa manual');
  assert.ok(serverSrc.includes("whois.status === 'registrado'"), 'pedido barra domínio já registrado');
  assert.ok(serverSrc.includes('/api/admin/store/domain-settings'), 'configuração de domínios no Admin');
  assert.ok(!serverSrc.includes('registerDomainWithRegistrar'), 'nenhum registro automático de domínio');
});

check('0049: Montink desativada com nota histórica e sem produtos dependentes', () => {
  assert.ok(migration0049.includes("WHERE source = 'montink'"), 'Montink localizada');
  assert.ok(migration0049.includes('Não utilizada — decisão do Antonio em 20/12/2026'), 'nota histórica da decisão');
  assert.ok(migration0049.includes('active = FALSE'), 'fornecedor desativado');
  assert.ok(migration0049.includes("UPDATE public.partner_products"), 'trava de produtos Montink');
  // A desativação é guardada pela nota original do seed (Admin preservado).
  assert.ok(migration0049.includes("notes = 'Print on demand; catálogo oficial da plataforma.'"), 'guard idempotente');
});

// --- Migração 0042 (preços reais AtualCard) ---
check('0042 cria campos de matriz/prazo/custo pendente e margem por opção', () => {
  for (const fragment of [
    'ADD COLUMN IF NOT EXISTS production_days INTEGER',
    'ADD COLUMN IF NOT EXISTS cost_pending BOOLEAN',
    "ADD COLUMN IF NOT EXISTS sale_rounding TEXT NOT NULL DEFAULT 'none'",
    'ADD COLUMN IF NOT EXISTS cost_matrix JSONB',
    'ADD COLUMN IF NOT EXISTS matrix_group_key TEXT',
    "CHECK (pricing_mode IN ('fixed', 'per_unit', 'per_m2', 'matrix'))",
    'ADD COLUMN IF NOT EXISTS margin_percent NUMERIC(6,2)',
  ]) {
    assert.ok(migration0042.includes(fragment), `fragmento ausente na 0042: ${fragment}`);
  }
});

check('0042 grava custos reais e preços âncora dos produtos gráficos', () => {
  for (const fragment of [
    '"couche-250-4x0":{"q100":3900,"q250":4100,"q500":4700,"q1000":6600}',
    '"couche-300-4x4":{"q100":6000,"q250":7100,"q500":9700,"q1000":11900}',
    'sale_price_cents = 8990, cost_cents = 4700',
    "WHEN 'q100' THEN 53 WHEN 'q250' THEN 85 WHEN 'q500' THEN 91 WHEN 'q1000' THEN 81 END",
    '"a6":{"q100":2400,"q250":5600,"q500":10500,"q1000":13900}',
    'sale_price_cents = 17990, cost_cents = 10500',
    "('panfleto-sulfite', 'Panfleto sulfite 75g (preto e branco)'",
    '"a4":{"q500":21200,"q1000":25500}',
    'sale_price_cents = 10990, cost_cents = 6500',
    "('banner-bastao', 'Banner com bastão'",
    "('adesivos-personalizados', 'Adesivos personalizados'",
    '"5x5":{"q50":2600,"q500":10300}',
    'production_days = 1, delivery_days = 4',
    'production_days = 2, delivery_days = 5',
    "supplier = 'Uma Penca', cost_pending = TRUE",
    'Camiseta personalizada R$ 66/un',
  ]) {
    assert.ok(migration0042.includes(fragment), `fragmento ausente na 0042: ${fragment}`);
  }
});

check('0042 é idempotente por marcador (não sobrescreve edição do Admin)', () => {
  for (const fragment of [
    "slug = 'cartoes-visita-100' AND cost_matrix IS NULL",
    "slug = 'panfletos-500' AND cost_matrix IS NULL",
    "slug = 'banner-lona' AND production_days = 0",
    'AND cost_pending = FALSE',
    'ON CONFLICT (slug) DO NOTHING',
  ]) {
    assert.ok(migration0042.includes(fragment), `marcador ausente na 0042: ${fragment}`);
  }
});

// --- Migração 0043 (comparação logada AtualCard) ---
check('0043 grava coberturas, mini, reciclato, A5 4x4, ilhós 440g e adesivo 5x5 100', () => {
  for (const fragment of [
    "matrix_group_key = 'tamanho+papel'",
    '"padrao|couche-250-fosca-4x0":{"q250":10600,"q500":13000,"q1000":17000}',
    '"padrao|couche-250-fosca-uv-4x4":{"q250":11800,"q500":14000,"q1000":18100}',
    '"padrao|reciclato-240-4x0":{"q100":6000,"q250":6400,"q500":10400,"q1000":12500}',
    '"mini|kraft-240-1x0":{"q200":2000,"q500":3600,"q1000":5700}',
    '"mini|couche-250-fosca-4x0":{"q500":11900,"q1000":14700}',
    "('a5-4x4', 'A5 (15×21 cm) · frente e verso', 20, TRUE)",
    "('a5-4x0', 'A5 (15×21 cm) · só frente — aguardando reverificação', 21, FALSE)",
    '\'{"a5-4x4":{"q250":17000,"q500":24300}}\'::jsonb',
    "'lona-440-ilhos', 'Lona 440g com ilhós metálicos', 2000, 'unit'",
    "jsonb_set(cost_matrix, '{5x5,q100}', '3300'::jsonb)",
    'preços logados = públicos (sem desconto automático de revendedor)',
    'bônus de 0,5% a 2,5%',
    'Agente Oficial (10% de comissão)',
  ]) {
    assert.ok(migration0043.includes(fragment), `fragmento ausente na 0043: ${fragment}`);
  }
  // Quadrado não existe na AtualCard: a opção antiga é desativada, nunca reativada.
  assert.ok(migration0043.includes("'quadrado-5x5'"), '0043 deve tratar o quadrado');
  assert.ok(!migration0043.includes("('quadrado'"), 'quadrado não pode ser criado como opção ativa');
});

check('0043 é idempotente por marcador (não sobrescreve edição do Admin)', () => {
  for (const fragment of [
    "slug = 'cartoes-visita-100' AND matrix_group_key = 'papel'",
    "slug = 'panfletos-500' AND cost_matrix ? 'a5'",
    "o.option_key = 'lona-440-ilhos'",
    "NOT (cost_matrix -> '5x5' ? 'q100')",
    "notes NOT LIKE '%Comparação logada 20/12/2026%'",
  ]) {
    assert.ok(migration0043.includes(fragment), `marcador ausente na 0043: ${fragment}`);
  }
});

check('motor aceita matrix, margem por opção e arredondamento no código-fonte', () => {
  for (const fragment of [
    "const STORE_PRICING_MODES = ['fixed', 'per_unit', 'per_m2', 'matrix'];",
    'function roundSaleTo90(saleCents)',
    'function storeV2MatrixCostCents(matrix, dimKey, qtyKey)',
    'const effectiveMarginPercent = marginOverride !== null ? marginOverride : marginPercent;',
    'productionDays: Number(row.production_days || 0)',
    'product.costPending = Boolean(row.cost_pending);',
  ]) {
    assert.ok(serverSrc.includes(fragment), `fragmento ausente em server.js: ${fragment}`);
  }
});


// --- Migração 0044 (preços-base reais Uma Penca + taxa sobre o lucro) ---
// Fixtures que espelham a 0044: base + 18% sobre o lucro + R$ 1,00/peça.
const podFee = { supplierFeePercent: 18, supplierFeeFixedCents: 100 };
const uniforme0044 = {
  name: 'Uniforme do salão (camiseta)', costCents: 4990, salePriceCents: 8990,
  pricingMode: 'per_unit', marginPercent: 80, minMarginPercent: 25, baseQuantity: 1,
  saleRounding: '90', ...podFee,
};
const uniforme0044Groups = [
  { key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 20, options: [
    opt('preto', 'Preto', 0, { isDefault: true }), opt('azul-marinho', 'Azul marinho', 0), opt('vinho', 'Vinho', 0)] },
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 30, options: [
    opt('P', 'P', 0), opt('M', 'M', 0, { isDefault: true }), opt('XG', 'XG', 0)] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity', required: true, sortOrder: 40, minValue: 1, maxValue: 50, options: [] },
  { key: 'tecnica', label: 'Técnica', inputType: 'select', required: true, sortOrder: 50, options: [
    opt('estampa-tradicional', 'Estampa tradicional', 0, { isDefault: true }),
    opt('frente-e-costas', 'Estampa frente e costas', 1000, { marginPercent: 66.7 }),
    opt('estampa-a3', 'Estampa grande (A3)', 1000, { marginPercent: 66.7 }),
    opt('bordado', 'Bordado tradicional', 1500, { marginPercent: 69.3 }),
    opt('oversized', 'Oversized', 2000, { marginPercent: 71.5 })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 70, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 2000, { costScope: 'total' })] },
];
function podProduct(name, costCents, marginPercent) {
  return {
    name, costCents, salePriceCents: 0, pricingMode: 'per_unit',
    marginPercent, minMarginPercent: 25, baseQuantity: 1, saleRounding: '90', ...podFee,
  };
}
const podGroups = [
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity', required: true, sortOrder: 10, minValue: 1, maxValue: 100, options: [] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 20, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true })] },
];

check('0044 uniforme: técnicas com custos reais, vendas e lucro líquido após taxa', () => {
  const esperado = {
    'estampa-tradicional': { cost: 4990, sale: 8990, fee: 820, net: 3180 },
    'frente-e-costas': { cost: 5990, sale: 9990, fee: 820, net: 3180 },
    'estampa-a3': { cost: 5990, sale: 9990, fee: 820, net: 3180 },
    bordado: { cost: 6490, sale: 10990, fee: 910, net: 3590 },
    oversized: { cost: 6990, sale: 11990, fee: 1000, net: 4000 },
  };
  for (const [tecnica, exp] of Object.entries(esperado)) {
    const quote = computeStoreQuote(uniforme0044, uniforme0044Groups, { tecnica }, { quantity: 1 });
    assert.equal(quote.ok, true, `${tecnica}: ${quote.errors.join(' ')}`);
    assert.equal(quote.costCents, exp.cost, `${tecnica} custo`);
    assert.equal(quote.saleCents, exp.sale, `${tecnica} venda`);
    assert.equal(quote.supplierFeeCents, exp.fee, `${tecnica} taxa (18% do lucro + R$ 1)`);
    assert.equal(quote.netProfitCents, exp.net, `${tecnica} líquido`);
    assert.ok(quote.netProfitCents >= Math.ceil(exp.cost * 0.25), `${tecnica} líquido cobre a margem mínima`);
  }
  // Quantidade escala custo, taxa fixa por peça e líquido.
  const q10 = computeStoreQuote(uniforme0044, uniforme0044Groups, { tecnica: 'bordado' }, { quantity: 10 });
  assert.equal(q10.costCents, 64900);
  // O arredondamento ,90 vale sobre o total (109890 = 10 peças a 10989).
  assert.equal(q10.saleCents, 109890);
  assert.equal(q10.supplierFeeCents, 9098);
  assert.equal(q10.netProfitCents, 35892);
});

check('0044 POD: caneca/ecobag corrigidas e novos itens com líquido provado', () => {
  const itens = [
    ['Caneca personalizada', 4790, 66.7, 7990, 676, 2524],
    ['Caneca térmica personalizada', 7290, 64.4, 11990, 946, 3754],
    ['Ecobag personalizada', 3990, 62.6, 6490, 550, 1950],
    ['Boné personalizado', 4990, 70, 8490, 730, 2770],
    ['Boné trucker personalizado', 5490, 63.7, 8990, 730, 2770],
    ['Azulejo personalizado', 3990, 62.6, 6490, 550, 1950],
    ['Quadro personalizado', 6990, 57.2, 10990, 820, 3180],
    ['Garrafa personalizada', 7990, 62.5, 12990, 1000, 4000],
    ['Copo térmico personalizado', 9990, 60, 15990, 1180, 4820],
  ];
  for (const [name, cost, margin, sale, fee, net] of itens) {
    const quote = computeStoreQuote(podProduct(name, cost, margin), podGroups, {}, { quantity: 1 });
    assert.equal(quote.ok, true, `${name}: ${quote.errors.join(' ')}`);
    assert.equal(quote.costCents, cost, `${name} custo`);
    assert.equal(quote.saleCents, sale, `${name} venda`);
    assert.equal(quote.supplierFeeCents, fee, `${name} taxa`);
    assert.equal(quote.netProfitCents, net, `${name} líquido`);
    assert.ok(quote.saleCents > quote.costCents, `${name} nunca abaixo do custo`);
  }
});

check('Margin Guard com taxa Uma Penca bloqueia venda que não cobre base + taxa + margem', () => {
  // Margem bruta de 25% NÃO basta com a taxa: líquido ficaria abaixo do mínimo.
  const apertado = computeStoreQuote(
    { ...podProduct('Caneca personalizada', 4790, 25) }, podGroups, {}, { quantity: 1 },
  );
  const pisoLiquido = Math.ceil(4790 + (4790 * 0.25 + 100) / 0.82);
  // Arredondamento ,90 sobe a partir do piso, nunca abaixo dele.
  assert.equal(apertado.saleCents, Math.max(roundSaleTo90(pisoLiquido), pisoLiquido));
  assert.ok(apertado.saleCents >= pisoLiquido);
  assert.ok(apertado.saleCents > Math.ceil(4790 * 1.25), 'piso com taxa é maior que o piso simples');
  assert.ok(apertado.netProfitCents >= Math.ceil(4790 * 0.25), 'líquido cobre a margem mínima');
  // Validação do Admin rejeita preço de catálogo abaixo do piso líquido.
  const erro = validateStoreProductFields({
    slug: 'caneca-personalizada', name: 'Caneca', category: 'personalizados', kind: 'produto',
    salePriceCents: 5990, costCents: 4790, deliveryDays: 7, sortOrder: 50,
    pricingMode: 'per_unit', marginPercent: 25, minMarginPercent: 25,
    supplierFeePercent: 18, supplierFeeFixedCents: 100,
  });
  assert.ok(erro && erro.includes('taxa do fornecedor'), `Admin deve bloquear: ${erro}`);
  const ok = validateStoreProductFields({
    slug: 'caneca-personalizada', name: 'Caneca', category: 'personalizados', kind: 'produto',
    salePriceCents: 7990, costCents: 4790, deliveryDays: 7, sortOrder: 50,
    pricingMode: 'per_unit', marginPercent: 66.7, minMarginPercent: 25,
    supplierFeePercent: 18, supplierFeeFixedCents: 100,
  });
  assert.equal(ok, null);
});

check('0044 grava custos reais, remove cost_pending e cria os novos itens POD', () => {
  for (const fragment of [
    'supplier_fee_percent NUMERIC(6,2)',
    'supplier_fee_fixed_cents INTEGER',
    "'estampa-tradicional', 'Estampa tradicional', 0",
    "'bordado', 'Bordado tradicional', 1500, 69.3",
    "'oversized', 'Oversized', 2000, 71.5",
    "sale_price_cents = 8990, cost_cents = 4990",
    "sale_price_cents = 7990, cost_cents = 4790",
    "sale_price_cents = 6490, cost_cents = 3990",
    "('caneca-termica', 'Caneca térmica personalizada'",
    "('bone-personalizado', 'Boné personalizado'",
    "('bone-trucker', 'Boné trucker personalizado'",
    "('azulejo-personalizado', 'Azulejo personalizado'",
    "('quadro-personalizado', 'Quadro personalizado'",
    "('garrafa-personalizada', 'Garrafa personalizada'",
    "('copo-termico-personalizado', 'Copo térmico personalizado'",
    '11990, 7290', '8490, 4990', '8990, 5490', '10990, 6990', '12990, 7990', '15990, 9990',
    'supplier_fee_percent = 18, supplier_fee_fixed_cents = 100',
    "('verde-oliva', 'Verde oliva', 70)",
    "('vinho', 'Vinho', 140)",
  ]) {
    assert.ok(migration0044.includes(fragment), `fragmento ausente na 0044: ${fragment}`);
  }
  assert.ok(!/cost_pending = TRUE,/.test(migration0044), '0044 não pode reativar cost_pending (só usa TRUE como marcador de leitura)');
  assert.ok((migration0044.match(/cost_pending = FALSE/g) || []).length >= 3, '0044 deve limpar cost_pending dos 3 itens');
});

check('0044 é idempotente por marcador (não sobrescreve edição do Admin)', () => {
  for (const fragment of [
    "slug = 'uniforme-salao' AND supplier_fee_percent = 0",
    "slug = 'caneca-personalizada' AND supplier_fee_percent = 0",
    "slug = 'ecobag-personalizada' AND supplier_fee_percent = 0",
    "supplier_fee_percent > 0 AND cost_pending = TRUE",
    'ON CONFLICT (slug) DO NOTHING',
    'ADD COLUMN IF NOT EXISTS supplier_fee_percent',
    "notes NOT LIKE '%Preços-base reais capturados%'",
  ]) {
    assert.ok(migration0044.includes(fragment), `marcador ausente na 0044: ${fragment}`);
  }
});

check('motor aplica taxa do fornecedor no Margin Guard (código-fonte)', () => {
  for (const fragment of [
    'const supplierFeeFloorCents = (cost, pieces) => {',
    'const guardFloorCents = supplierFeeFloorCents(costCents, pieces);',
    'netProfitCents: saleCents - costCents - supplierFeeCents',
    'supplierFeePercent: Number(product.supplier_fee_percent || 0)',
    'product.netProfitCents = product.salePriceCents - product.costCents - product.supplierFeeCents;',
  ]) {
    assert.ok(serverSrc.includes(fragment), `fragmento ausente em server.js: ${fragment}`);
  }
});

// --- Migração 0045 (prazo Uma Penca: 6 dias úteis + garantia) ---
const migration0045 = fs.readFileSync(new URL('./database/migrations/0045_prazo_umapenca_6_dias.sql', import.meta.url), 'utf8');
const storeCatalogSrc = fs.readFileSync(new URL('./src/data/storeCatalog.ts', import.meta.url), 'utf8');
const storeItemPageSrc = fs.readFileSync(new URL('./src/pages/store/StoreItemPage.tsx', import.meta.url), 'utf8');
const productOrderPageSrc = fs.readFileSync(new URL('./src/pages/store/ProductOrderPage.tsx', import.meta.url), 'utf8');

check('0045 corrige prazo Uma Penca para 6 dias úteis sem sobrescrever edição do Admin', () => {
  for (const fragment of [
    'SET production_days = 6',
    "WHERE supplier = 'Uma Penca'",
    'AND production_days = 4',
    "notes NOT LIKE '%Prazo verificado em 20/12/2026%'",
    'produção de ~6 dias úteis + entrega conforme o CEP',
    'Defeito de fabricação: troca em até 30 dias com novo produto',
    'Embalagem e remetente ainda não confirmados oficialmente — confirmar no pedido de teste',
  ]) {
    assert.ok(migration0045.includes(fragment), `fragmento ausente na 0045: ${fragment}`);
  }
  // Só toca produtos Uma Penca: nenhum UPDATE sem o filtro de fornecedor.
  assert.ok(!/SET production_days = 6[\s\S]{0,120}WHERE slug/.test(migration0045), '0045 deve filtrar por fornecedor, não por slug solto');
  // A 0042 não pode remarcar production_days=4 depois que a 0044 existe.
  assert.ok(migration0042.includes("column_name = 'supplier_fee_percent'"), '0042 deve guardar a remarcação Uma Penca atrás da existência da coluna da 0044');
});

check('vitrine exibe prazo correto e garantia nos itens Uma Penca', () => {
  for (const fragment of [
    "return (item.supplier || '').trim().toLowerCase() === 'uma penca';",
    "'entrega conforme o CEP'",
    '`Defeito de fabricação: troca em até ${days} dias com novo produto`',
    'deliveryByCep',
    '`Produção em ${days} dia${days === 1 ? \'\' : \'s\'} útil${days === 1 ? \'\' : \'eis\'}`',
  ]) {
    assert.ok(storeCatalogSrc.includes(fragment), `helper ausente em storeCatalog.ts: ${fragment}`);
  }
  for (const [name, src] of [['StoreItemPage', storeItemPageSrc], ['ProductOrderPage', productOrderPageSrc]]) {
    assert.ok(src.includes('productionLabel('), `${name} deve usar productionLabel`);
    assert.ok(src.includes('deliveryLabel('), `${name} deve usar deliveryLabel`);
    assert.ok(src.includes('partnerWarrantyLabel('), `${name} deve exibir a garantia`);
  }
});

// --- Migração 0046 (produtos restantes da Uma Penca) ---
const migration0046 = fs.readFileSync(new URL('./database/migrations/0046_umapenca_restantes.sql', import.meta.url), 'utf8');
const roupa0046Groups = [
  { key: 'cor', label: 'Cor', inputType: 'select', required: true, sortOrder: 20, options: [
    opt('preto', 'Preto', 0, { isDefault: true }), opt('azul-marinho', 'Azul marinho', 0), opt('vinho', 'Vinho', 0)] },
  { key: 'tamanho', label: 'Tamanho', inputType: 'select', required: true, sortOrder: 30, options: [
    opt('P', 'P', 0), opt('M', 'M', 0, { isDefault: true }), opt('G', 'G', 0), opt('GG', 'GG', 0), opt('XG', 'XG', 0)] },
  { key: 'quantidade', label: 'Quantidade', inputType: 'quantity', required: true, sortOrder: 40, minValue: 1, maxValue: 50, options: [] },
  { key: 'tecnica', label: 'Técnica', inputType: 'select', required: true, sortOrder: 50, options: [
    opt('estampa-tradicional', 'Estampa tradicional', 0, { isDefault: true })] },
  { key: 'arte', label: 'Arte', inputType: 'art', required: true, sortOrder: 70, options: [
    opt('upload', 'Enviar minha arte pronta', 0, { costScope: 'total', isDefault: true }),
    opt('criar-com-minha-logo', 'Criar a arte para mim', 1500, { costScope: 'total' })] },
];

check('0046 vestuário restante: líquido provado item a item após taxa Uma Penca', () => {
  const itens = [
    ['Moletom personalizado', 12990, 61.5, 20990, 1540, 6460],
    ['Babylook personalizada', 4990, 70, 8490, 730, 2770],
    ['Cropped personalizado', 4490, 66.7, 7490, 640, 2360],
    ['Camiseta algodão peruano', 9990, 60, 15990, 1180, 4820],
    ['Camiseta infantil personalizada', 3990, 62.6, 6490, 550, 1950],
    ['Body de bebê personalizado', 3990, 62.6, 6490, 550, 1950],
  ];
  for (const [name, cost, margin, sale, fee, net] of itens) {
    const quote = computeStoreQuote(podProduct(name, cost, margin), roupa0046Groups, {}, { quantity: 1 });
    assert.equal(quote.ok, true, `${name}: ${quote.errors.join(' ')}`);
    assert.equal(quote.costCents, cost, `${name} custo`);
    assert.equal(quote.saleCents, sale, `${name} venda`);
    assert.equal(quote.supplierFeeCents, fee, `${name} taxa (18% do lucro + R$ 1)`);
    assert.equal(quote.netProfitCents, net, `${name} líquido`);
    assert.ok(quote.netProfitCents >= Math.ceil(cost * 0.25), `${name} líquido cobre a margem mínima de 25%`);
    assert.equal(quote.saleCents % 100, 90, `${name} venda termina em ,90`);
  }
  // Configurador completo: cor + tamanho + técnica + arte criativa somam sem furar o guard.
  const moletom = podProduct('Moletom personalizado', 12990, 61.5);
  const completo = computeStoreQuote(moletom, roupa0046Groups,
    { cor: 'vinho', tamanho: 'XG', tecnica: 'estampa-tradicional', arte: 'criar-com-minha-logo' }, { quantity: 1 });
  assert.equal(completo.ok, true, completo.errors.join(' '));
  assert.equal(completo.costCents, 14490, 'arte criativa soma R$ 15,00 ao custo');
  assert.ok(completo.netProfitCents >= Math.ceil(completo.costCents * 0.25), 'líquido cobre a margem com arte');
  // Quantidade escala custo, taxa fixa por peça e líquido (arredondamento sobre o total).
  const q10 = computeStoreQuote(moletom, roupa0046Groups, {}, { quantity: 10 });
  assert.equal(q10.costCents, 129900);
  assert.equal(q10.saleCents, 209790);
  assert.equal(q10.supplierFeeCents, 15380);
  assert.equal(q10.netProfitCents, 64510);
});

check('0046 cria os 6 itens com custo real, taxa, prazo de 6 dias e configuradores', () => {
  for (const fragment of [
    "('moletom-personalizado', 'Moletom personalizado'",
    "('babylook-personalizada', 'Babylook personalizada'",
    "('cropped-personalizado', 'Cropped personalizado'",
    "('camiseta-algodao-peruano', 'Camiseta algodão peruano'",
    "('camiseta-infantil-personalizada', 'Camiseta infantil personalizada'",
    "('body-bebe-personalizado', 'Body de bebê personalizado'",
    '20990, 12990', '8490, 4990', '7490, 4490', '15990, 9990', '6490, 3990',
    "'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto'",
    "61.5, 25, 1, '90', 18, 100",
    "('cor', 'Cor', 'select', 20",
    "('tamanho', 'Tamanho', 'select', 30",
    "('quantidade', 'Quantidade', 'quantity', 40, 1, 50)",
    "('tecnica', 'Técnica', 'select', 50",
    "('arte', 'Arte', 'art', 70",
    "('verde-oliva', 'Verde oliva', FALSE, 70)",
    "('vinho', 'Vinho', FALSE, 150)",
    "('XG', 'XG', FALSE, 50)",
    "('8', '8 anos', TRUE, 40)",
    "('M', 'M (3–6 meses)', TRUE, 30)",
    "'estampa-tradicional', 'Estampa tradicional', 0, 'unit', NULL::integer, TRUE, 10",
    "('criar-com-minha-logo', 'Criar arte com a minha logo', 1500, FALSE, 30)",
    "notes NOT LIKE '%Itens restantes capturados%'",
  ]) {
    assert.ok(migration0046.includes(fragment), `fragmento ausente na 0046: ${fragment}`);
  }
  // Nenhum item novo nasce com o prazo antigo de 4 dias.
  assert.ok(!/'Uma Penca', '\/loja\/uniforme\.jpg', 7, 4,/.test(migration0046), '0046 deve nascer com production_days=6');
  // Sem delta inventado: técnica só com a base capturada (sem frente e costas/bordado).
  assert.ok(!migration0046.includes("'frente-e-costas'"), '0046 não pode inventar técnica sem preço-base capturado');
  assert.ok(!migration0046.includes("'bordado'"), '0046 não pode inventar bordado sem preço-base capturado');
});

check('0046 é idempotente (ON CONFLICT DO NOTHING preserva edição do Admin)', () => {
  assert.ok(migration0046.includes('ON CONFLICT (slug) DO NOTHING'), 'produtos novos entram uma única vez');
  assert.ok(migration0046.includes('ON CONFLICT (product_id, group_key) DO NOTHING'), 'grupos entram uma única vez');
  assert.ok(migration0046.includes('ON CONFLICT (group_id, option_key) DO NOTHING'), 'opções entram uma única vez');
  assert.ok(!/UPDATE public\.partner_products\s+SET (sale_price_cents|cost_cents|margin_percent)/.test(migration0046),
    '0046 não pode sobrescrever preço/custo/margem editados no Admin');
  assert.ok(!/DO UPDATE/.test(migration0046), '0046 não pode reativar nem reescrever opção editada no Admin');
});

check('0050 registra BrasiArte como fornecedor de fase 2 inativo, sem produtos', () => {
  const migration0050 = fs.readFileSync(new URL('./database/migrations/0050_brasilarte_fase2.sql', import.meta.url), 'utf8');
  for (const fragment of [
    "'BrasiArte (parceria direta — fase 2)'",
    "'brasilarte'",
    'FALSE',
    'Fase 2 — produtos de artesanato catalogados com informações públicas (sem nome de fornecedor/artesão na vitrine; identificação apenas no Admin); compra sob demanda após a venda; fotos próprias ou autorizadas pelo artesão parceiro.',
    'ON CONFLICT (source) DO NOTHING',
    "WHERE source = 'brasilarte' AND active = TRUE",
  ]) {
    assert.ok(migration0050.includes(fragment), `fragmento ausente na 0050: ${fragment}`);
  }
  // Nenhum produto BrasiArte é criado pela migração (fase 2 sem catálogo).
  assert.ok(!/INSERT INTO public\.partner_products/.test(migration0050), '0050 não pode criar produto BrasiArte');
  // A migração está registrada no servidor.
  assert.ok(serverSrc.includes("'0050_brasilarte_fase2.sql'"), '0050 não registrada no ensureStoreSchema');
});

// --- Fluxos por tipo de serviço: site com demo × serviço único com prévia ---
// Correção 20/12/2026: o Antonio não entendeu a "demonstração" na logomarca.
// Logo e Google Meu Negócio são serviços únicos: nada de demo de site neles.
const logoFlowSrc = fs.readFileSync(new URL('./src/components/store/LogoBriefingFlow.tsx', import.meta.url), 'utf8');
const googleFlowSrc = fs.readFileSync(new URL('./src/components/store/GoogleProfileFlow.tsx', import.meta.url), 'utf8');

function catalogItemBlock(slug) {
  const start = storeCatalogSrc.indexOf(`slug: '${slug}'`);
  assert.ok(start >= 0, `item ausente no catálogo: ${slug}`);
  const nextItem = storeCatalogSrc.indexOf("\n  {\n    slug: '", start);
  const arrayEnd = storeCatalogSrc.indexOf('\n];', start);
  const ends = [nextItem, arrayEnd].filter((value) => value > start);
  const end = ends.length > 0 ? Math.min(...ends) : start + 4000;
  return storeCatalogSrc.slice(start, end);
}

check('classificação de fluxo: sites com demo 7 dias, logo/Google como serviço único', () => {
  for (const slug of ['salao-agendamento', 'bio-agendamento', 'site-start', 'site-pro', 'site-business']) {
    const block = catalogItemBlock(slug);
    assert.ok(block.includes("serviceFlow: 'site-demo'"), `${slug} deve ser site-demo`);
    assert.ok(block.includes('trialHref:'), `${slug} deve manter o teste grátis`);
  }
  for (const slug of ['logo-profissional', 'google-meu-negocio']) {
    const block = catalogItemBlock(slug);
    assert.ok(block.includes("serviceFlow: 'one-off-preview'"), `${slug} deve ser one-off-preview`);
    assert.ok(!block.includes('trialHref:'), `${slug} não pode ter trialHref (demo de site)`);
    assert.ok(!block.includes('7 dias'), `${slug} não pode prometer demonstração de 7 dias`);
    assert.ok(!block.includes('demonstração'), `${slug} não pode falar em demonstração de site`);
  }
  assert.ok(storeCatalogSrc.includes('export function storeItemFlow'), 'storeItemFlow deve existir');
  assert.ok(storeCatalogSrc.includes("'product-configurator'"), 'produtos físicos classificados como configurador');
});

check('página do item: demo só para site-demo; serviço único renderiza fluxo próprio', () => {
  assert.ok(storeItemPageSrc.includes("flow === 'site-demo' && item.trialHref"), 'banner de demo deve ser exclusivo de site-demo');
  assert.ok(storeItemPageSrc.includes('<LogoBriefingFlow'), 'página da logo deve renderizar o fluxo de briefing');
  assert.ok(storeItemPageSrc.includes('<GoogleProfileFlow'), 'página do Google deve renderizar o fluxo do perfil');
  assert.ok(storeItemPageSrc.includes('isOneOffService'), 'CTAs de serviço único devem ser próprios');
  assert.ok(storeItemPageSrc.includes("'Pedir minha logo'"), 'CTA da logo deve ser "Pedir minha logo"');
  assert.ok(storeItemPageSrc.includes("'Ativar meu perfil'"), 'CTA do Google deve ser "Ativar meu perfil"');
  // A Nia não oferece demonstração de site nos serviços únicos.
  assert.ok(storeItemPageSrc.includes('prévia dos conceitos da sua logo'), 'Nia da logo deve falar da prévia de conceitos');
  assert.ok(storeItemPageSrc.includes('prévia do cartão'), 'Nia do Google deve falar da prévia do cartão');
});

check('fluxo da logo: briefing de 3 perguntas, prévia com marca d’água, arquivos + 2 ajustes', () => {
  for (const fragment of [
    'LOGO_BRIEFING_QUESTIONS',
    'Qual é o nome do seu negócio?',
    'Qual estilo combina com você?',
    'Quais cores você gosta?',
    'export function buildLogoConcepts',
    'export function logoMonogram',
    '2 rodadas de ajuste incluídas',
    'PNG, SVG e PDF',
    'LOGO_EXAMPLES',
  ]) {
    assert.ok(storeCatalogSrc.includes(fragment), `fragmento ausente no catálogo: ${fragment}`);
  }
  for (const fragment of [
    'Ver exemplos',
    'Pedir minha logo',
    'Ver prévia dos conceitos (grátis)',
    'Nextia · prévia',
    'Gostei — pedir minha logo por R$ 99,90',
    'ONE_OFF_BRIEFING_KEY',
    'logoBriefingSummary',
  ]) {
    assert.ok(logoFlowSrc.includes(fragment), `fragmento ausente no fluxo da logo: ${fragment}`);
  }
  // Prévia sem custo e pagamento libera os arquivos: texto explícito.
  assert.ok(storeCatalogSrc.includes('O pagamento libera os arquivos finais sem marca'), 'nota da prévia deve explicar o pagamento');
});

check('fluxo do Google: checklist, prévia do cartão e ativação após o pagamento', () => {
  for (const fragment of [
    'GOOGLE_CHECKLIST',
    'Link de avaliação para pedir estrelas aos clientes',
    'GOOGLE_FLOW_STEPS',
    'export function googleProfileSummary',
    'GOOGLE_CATEGORIES',
  ]) {
    assert.ok(storeCatalogSrc.includes(fragment), `fragmento ausente no catálogo: ${fragment}`);
  }
  for (const fragment of [
    'Ativar meu perfil por R$ 149,90',
    'Prévia: como aparece no Google',
    'O que a Nextia faz por você',
    'ONE_OFF_BRIEFING_KEY',
    'googleProfileSummary',
  ]) {
    assert.ok(googleFlowSrc.includes(fragment), `fragmento ausente no fluxo do Google: ${fragment}`);
  }
  assert.ok(storeCatalogSrc.includes('O pagamento ativa a criação do perfil de verdade'), 'nota deve explicar que o pagamento ativa o perfil');
});

check('briefing do serviço único acompanha o pedido (QuoteWizard lê a sessionStorage)', () => {
  const quoteWizardSrc = fs.readFileSync(new URL('./src/components/quote/QuoteWizard.tsx', import.meta.url), 'utf8');
  assert.ok(quoteWizardSrc.includes("'nextia.oneoff.briefing'"), 'QuoteWizard deve ler o briefing salvo na loja');
  assert.ok(quoteWizardSrc.includes('oneOffBriefing'), 'briefing deve entrar na observação do pedido');
  assert.ok(storeCatalogSrc.includes("ONE_OFF_BRIEFING_KEY = 'nextia.oneoff.briefing'"), 'chave do briefing deve ser única e compartilhada');
});

check('link do pedido no fornecedor: validação https, vazio limpa, ausente mantém', () => {
  assert.deepEqual(validateSupplierOrderUrl(undefined), { ok: true, url: undefined });
  assert.deepEqual(validateSupplierOrderUrl(''), { ok: true, url: null });
  assert.deepEqual(validateSupplierOrderUrl('   '), { ok: true, url: null });
  const valid = validateSupplierOrderUrl('  https://www.atualcard.com.br/meus-pedidos/123  ');
  assert.equal(valid.ok, true);
  assert.equal(valid.url, 'https://www.atualcard.com.br/meus-pedidos/123');
  assert.equal(validateSupplierOrderUrl('http://www.atualcard.com.br/pedido').ok, false, 'http sem s é recusado');
  assert.equal(validateSupplierOrderUrl('javascript:alert(1)').ok, false, 'esquema perigoso é recusado');
  assert.equal(validateSupplierOrderUrl('não é url').ok, false, 'texto solto é recusado');
  assert.equal(validateSupplierOrderUrl(`https://exemplo.com/${'a'.repeat(1100)}`).ok, false, 'URL longa demais é recusada');
});

check('atalhos da área de pedidos por fornecedor', () => {
  assert.equal(supplierKeyFromValue('atualcard'), 'atualcard');
  assert.equal(supplierKeyFromValue('AtualCard'), 'atualcard');
  assert.equal(supplierKeyFromValue('Uma Penca'), 'umapenca');
  assert.equal(supplierKeyFromValue('templatemonster'), 'templatemonster');
  assert.equal(supplierOrdersAreaUrl('atualcard'), 'https://www.atualcard.com.br/');
  assert.equal(supplierOrdersAreaUrl('Uma Penca'), 'https://umapenca.com/painel/home');
  assert.equal(supplierOrdersAreaUrl('templatemonster'), 'https://account.templatemonster.com/#/downloads');
  assert.equal(supplierOrdersAreaUrl('fornecedor-desconhecido'), null);
  // URL gravada no fornecedor (orders_area_url) vence o mapa; inválida cai no mapa.
  assert.equal(supplierOrdersAreaUrl('atualcard', 'https://www.atualcard.com.br/conta/pedidos'), 'https://www.atualcard.com.br/conta/pedidos');
  assert.equal(supplierOrdersAreaUrl('atualcard', 'http://inseguro.exemplo'), 'https://www.atualcard.com.br/');
});

check('serializeSupplierOrder: link e linha do tempo só no Admin; cliente nunca vê fornecedor', () => {
  const row = {
    id: '11111111-1111-4111-8111-111111111111', public_code: 'NX-TESTE', product_name_snapshot: 'Cartões',
    sale_price_cents: 8990, cost_cents: 4700, quantity: 1, status: 'producao', payment_status: 'pago',
    customer_name: 'Cliente', delivery_address: {}, status_history: [
      { status: 'recebido', at: '2026-12-20T10:05:00.000Z', by: 'sistema' },
      { status: 'repassado', at: '2026-12-20T11:00:00.000Z', by: 'admin' },
      { status: 'producao', at: '2026-12-20T12:00:00.000Z', by: 'admin' },
    ],
    created_at: '2026-12-20T10:00:00.000Z', updated_at: '2026-12-20T12:00:00.000Z', paid_at: '2026-12-20T10:05:00.000Z',
    supplier: 'AtualCard', product_source: 'atualcard', orders_area_url: null,
    purchase_status: 'comprado', purchase_ref: 'AC-98765', purchase_at: '2026-12-20T11:00:00.000Z',
    supplier_order_url: 'https://www.atualcard.com.br/meus-pedidos/98765',
    product_source_url: 'https://www.atualcard.com.br/cartoes-de-visita/74/75/cartoes-de-visita-couche-250g-4x1-laminacao-fosca-8-8x5-08-cm-500-20773',
  };
  const adminOrder = serializeSupplierOrder(row, { admin: true });
  assert.equal(adminOrder.supplierOrderUrl, 'https://www.atualcard.com.br/meus-pedidos/98765');
  assert.equal(adminOrder.productSourceUrl, 'https://www.atualcard.com.br/cartoes-de-visita/74/75/cartoes-de-visita-couche-250g-4x1-laminacao-fosca-8-8x5-08-cm-500-20773', 'Admin recebe o link direto do produto no fornecedor');
  assert.equal(adminOrder.supplierOrderLink, 'https://www.atualcard.com.br/meus-pedidos/98765');
  assert.equal(adminOrder.supplierOrderLinkIsShortcut, false);
  const labels = adminOrder.timeline.map((entry) => entry.label);
  assert.deepEqual(labels, ['Pedido Nextia criado', 'Pagamento confirmado', 'Pedido recebido (pago)', 'Compra no fornecedor', 'Repassado ao fornecedor', 'Em produção']);
  const compra = adminOrder.timeline.find((entry) => entry.key === 'compra');
  assert.equal(compra.ref, 'AC-98765');
  assert.equal(compra.url, 'https://www.atualcard.com.br/meus-pedidos/98765');
  assert.equal(compra.urlIsShortcut, false);

  // Sem link colado: o atalho da área de pedidos entra como link provisório.
  const semLink = serializeSupplierOrder({ ...row, supplier_order_url: null }, { admin: true });
  assert.equal(semLink.supplierOrderUrl, null);
  assert.equal(semLink.supplierOrderLink, 'https://www.atualcard.com.br/');
  assert.equal(semLink.supplierOrderLinkIsShortcut, true);
  assert.equal(semLink.timeline.find((entry) => entry.key === 'compra').urlIsShortcut, true);

  // Cliente final: nenhum campo de fornecedor, link ou linha do tempo interna.
  const clientOrder = serializeSupplierOrder(row);
  for (const field of ['supplier', 'supplierOrderUrl', 'productSourceUrl', 'supplierOrdersAreaUrl', 'supplierOrderLink', 'timeline', 'purchaseRef', 'purchaseAt']) {
    assert.equal(field in clientOrder, false, `cliente não pode ver ${field}`);
  }
  assert.ok(!JSON.stringify(clientOrder).includes('atualcard.com.br'), 'payload do cliente não pode conter o link do fornecedor');
});

check('linha do tempo: enviado carrega o rastreio e a ordem é cronológica', () => {
  const timeline = buildSupplierOrderTimeline({
    created_at: '2026-12-20T09:00:00.000Z', paid_at: null, tracking_code: 'BR123456789BR',
    status_history: [
      { status: 'enviado', at: '2026-12-22T08:00:00.000Z' },
      { status: 'producao', at: '2026-12-21T08:00:00.000Z' },
    ],
  });
  assert.deepEqual(timeline.map((entry) => entry.key), ['pedido', 'producao', 'enviado']);
  assert.equal(timeline[2].trackingCode, 'BR123456789BR');
  assert.equal(timeline.some((entry) => entry.key === 'compra'), false, 'sem compra registrada não há etapa de compra');
});

check('migração 0051: coluna do link + área de pedidos dos fornecedores, registrada no boot', () => {
  assert.ok(migration0051.includes('ADD COLUMN IF NOT EXISTS supplier_order_url TEXT'), 'coluna do link do pedido');
  assert.ok(migration0051.includes('ADD COLUMN IF NOT EXISTS orders_area_url TEXT'), 'coluna da área de pedidos');
  for (const source of ['atualcard', 'umapenca', 'templatemonster']) {
    assert.ok(migration0051.includes(`WHERE source = '${source}' AND orders_area_url IS NULL`), `atalho semeado: ${source}`);
  }
  assert.ok(serverSrc.includes("'0051_link_pedido_fornecedor.sql'"), '0051 registrada no boot');
  // Endpoints aceitam e validam o link (pedido, compra e licença).
  assert.ok(serverSrc.includes('validateSupplierOrderUrl(body.supplierOrderUrl)'), 'validação do link nos endpoints');
  assert.ok(serverSrc.includes('supplier_order_url = $7'), 'PATCH grava o link');
  assert.ok(serverSrc.includes('supplier_order_url = $5'), 'compra grava o link');
  assert.ok(serverSrc.includes('supplier_order_url = $9'), 'licença grava o link');
  // Telas do Admin: campo do link, botão de abrir e linha do tempo.
  const adminOrdersSrc = fs.readFileSync(new URL('./src/pages/admin/AdminSupplierOrdersPage.tsx', import.meta.url), 'utf8');
  for (const fragment of ['Link do pedido no fornecedor', 'Abrir pedido no fornecedor', 'Linha do tempo do pedido', 'supplierOrderUrl', 'Pedidos no fornecedor']) {
    assert.ok(adminOrdersSrc.includes(fragment), `fragmento ausente no Admin de pedidos: ${fragment}`);
  }
  const adminPremiumSrc = fs.readFileSync(new URL('./src/pages/admin/AdminPremiumModelsPage.tsx', import.meta.url), 'utf8');
  assert.ok(adminPremiumSrc.includes('Link do pedido na conta TemplateMonster do cliente'), 'campo do link na tela premium');
  assert.ok(adminPremiumSrc.includes('supplierOrderUrl: draft.url.trim()'), 'licença envia o link');
});

check('migração 0052: link do produto no fornecedor semeado (AtualCard/Uma Penca), só no Admin', () => {
  // Semeadura guardada por IS NULL (edição do Admin preservada).
  for (const slug of ['cartoes-visita-100', 'panfletos-500', 'panfleto-sulfite', 'banner-lona', 'adesivos-personalizados', 'uniforme-salao', 'caneca-personalizada', 'ecobag-personalizada']) {
    assert.ok(migration0052.includes(`'${slug}'`), `slug semeado: ${slug}`);
  }
  assert.ok(migration0052.includes('AND source_url IS NULL'), 'guarda IS NULL preserva edição do Admin');
  assert.ok(migration0052.includes('https://umapenca.com/painel/produtos/507092'), 'link direto do uniforme na Uma Penca');
  assert.ok(migration0052.includes('https://www.atualcard.com.br/lona-grande-formato/37/4990'), 'link da lona na AtualCard');
  assert.ok(serverSrc.includes("'0052_link_produto_fornecedor.sql'"), '0052 registrada no boot');
  // Consultas do Admin trazem o link do produto; a serialização pública não.
  assert.ok(serverSrc.includes('pp.source_url AS product_source_url'), 'consulta do Admin traz product_source_url');
  assert.ok(serverSrc.includes('order.productSourceUrl = row.product_source_url || null'), 'serialização Admin expõe productSourceUrl');
  // Vitrine pública: sourceUrl só com includeCost (Admin).
  const publicProduct = serializeStoreProduct({
    id: 'x', slug: 'cartoes-visita-100', name: 'Cartões', category: 'grafica', description: '',
    sale_price_cents: 8990, photo_url: '', delivery_days: 5, production_days: 1, supplier: 'AtualCard',
    kind: 'produto', recurring: false, badge: null, sort_order: 10, pricing_mode: 'matrix',
    base_quantity: 500, source_url: 'https://www.atualcard.com.br/cartoes-de-visita/74/75/x',
  });
  assert.equal('sourceUrl' in publicProduct, false, 'vitrine pública não pode expor sourceUrl');
  assert.ok(!JSON.stringify(publicProduct).includes('atualcard.com.br'), 'payload público sem link do fornecedor');
  // Botões nas três telas do Admin.
  const adminPremiumSrc = fs.readFileSync(new URL('./src/pages/admin/AdminPremiumModelsPage.tsx', import.meta.url), 'utf8');
  assert.ok(adminPremiumSrc.includes('Abrir modelo no fornecedor'), 'botão do modelo no Admin premium');
  assert.ok(adminPremiumSrc.includes('order.productSourceUrl'), 'pedido premium usa productSourceUrl');
  const adminOrdersSrc = fs.readFileSync(new URL('./src/pages/admin/AdminSupplierOrdersPage.tsx', import.meta.url), 'utf8');
  assert.ok(adminOrdersSrc.includes('Abrir produto no fornecedor'), 'botão do produto nos pedidos');
  const adminProductsSrc = fs.readFileSync(new URL('./src/pages/admin/AdminStoreProductsPage.tsx', import.meta.url), 'utf8');
  assert.ok(adminProductsSrc.includes('Link do produto no fornecedor (interno'), 'campo do link no Admin de produtos');
  assert.ok(adminProductsSrc.includes('sourceUrl: form.sourceUrl.trim() || null'), 'formulário envia sourceUrl');
});

// ===========================================================================
// Serviços próprios estilo Fiverr (migração 0053) — 22 serviços completos.
// ===========================================================================

// Extrai os serviços semeados da migração (slug, billing, preços, custos)
// para provar margem e totais com os valores reais aprovados pelo Antonio.
function parseOwnServiceSeeds(sql) {
  const seeds = [];
  const rowPattern = /\('([a-z0-9-]+)', '[^']*', '([a-z-]+)',\s*'[^']*',\s*'[^']*',\s*'[^']*', '[^']*', '[^']*', '(one_time|recurring)',\s*(\d+), (\d+), (\d+), (\d+), (\d+), '([a-z-]+)'/g;
  let match;
  while ((match = rowPattern.exec(sql)) !== null) {
    seeds.push({
      slug: match[1],
      category: match[2],
      billingType: match[3],
      priceCents: Number(match[4]),
      monthlyCents: Number(match[5]),
      timeCostCents: Number(match[6]),
      monthlyTimeCostCents: Number(match[7]),
      deliveryDays: Number(match[8]),
      previewKind: match[9],
    });
  }
  return seeds;
}

const ownServiceSeeds = parseOwnServiceSeeds(migration0053);

check('serviços próprios: migração 0053 semeia os 22 serviços aprovados com preços certos', () => {
  assert.equal(ownServiceSeeds.length, 22, `esperava 22 serviços, achou ${ownServiceSeeds.length}`);
  const bySlug = new Map(ownServiceSeeds.map((seed) => [seed.slug, seed]));
  const expected = {
    'posts-instagram': { monthlyCents: 14900, billingType: 'recurring' },
    'gestao-redes-sociais': { monthlyCents: 29900, billingType: 'recurring' },
    'edicao-reels': { monthlyCents: 19900, billingType: 'recurring' },
    'capas-destaques-instagram': { priceCents: 7990, billingType: 'one_time' },
    'miniaturas-youtube': { priceCents: 9990, billingType: 'one_time' },
    'catalogo-whatsapp': { priceCents: 14990, billingType: 'one_time' },
    'bot-atendimento-whatsapp': { monthlyCents: 4900, billingType: 'recurring' },
    'textos-promocao-whatsapp': { priceCents: 7990, billingType: 'one_time' },
    'tabela-precos': { priceCents: 9990, billingType: 'one_time' },
    'cardapio-digital': { priceCents: 14990, monthlyCents: 1990, billingType: 'recurring' },
    'identidade-visual': { priceCents: 29990, billingType: 'one_time' },
    'arte-anuncio': { priceCents: 12990, billingType: 'one_time' },
    'cartao-avaliacao-google': { priceCents: 5990, billingType: 'one_time' },
    'seo-local': { priceCents: 19990, billingType: 'one_time' },
    'respostas-avaliacoes': { monthlyCents: 7990, billingType: 'recurring' },
    'pagina-campanha': { priceCents: 24990, billingType: 'one_time' },
    'loja-instagram-whatsapp': { priceCents: 19990, billingType: 'one_time' },
    'otimizacao-velocidade': { priceCents: 14990, billingType: 'one_time' },
    'atendente-ia-site': { priceCents: 9990, monthlyCents: 3990, billingType: 'recurring' },
    'lembretes-whatsapp': { monthlyCents: 2990, billingType: 'recurring' },
    'anuncio-video-curto': { monthlyCents: 39900, billingType: 'recurring' },
    'organizacao-financeira': { priceCents: 19990, monthlyCents: 7990, billingType: 'recurring' },
  };
  for (const [slug, want] of Object.entries(expected)) {
    const seed = bySlug.get(slug);
    assert.ok(seed, `serviço semeado: ${slug}`);
    assert.equal(seed.billingType, want.billingType, `${slug}: tipo de cobrança`);
    if (want.priceCents !== undefined) assert.equal(seed.priceCents, want.priceCents, `${slug}: preço`);
    if (want.monthlyCents !== undefined) assert.equal(seed.monthlyCents, want.monthlyCents, `${slug}: mensalidade`);
    assert.ok(OWN_SERVICE_CATEGORIES.includes(seed.category), `${slug}: categoria válida (${seed.category})`);
    assert.ok(seed.deliveryDays > 0 && seed.deliveryDays <= 7, `${slug}: prazo plausível`);
  }
  // Modos avulsos dos serviços 21 e 22.
  assert.ok(migration0053.includes("one_time_price_cents = 14990"), 'vídeo avulso R$ 149,90');
  assert.ok(migration0053.includes("one_time_price_cents = 19990"), 'planilha só montagem R$ 199,90');
  assert.ok(migration0053.includes("'addon-bot-whatsapp'"), 'bot ligado ao add-on existente');
  assert.ok(migration0053.includes("CHECK (item_type IN ('service', 'plan', 'partner_product', 'domain', 'own_service'))"), 'constraint de item_type aceita own_service');
  assert.ok(serverSrc.includes("'0053_servicos_proprios_fiverr.sql'"), '0053 registrada no boot');
  assert.ok(serverSrc.includes("'0054_configurador_arte_matriz.sql'"), '0054 registrada no boot');
  // Categorias novas na vitrine.
  for (const category of ['redes-sociais', 'whatsapp', 'design-marca', 'google-avaliacoes', 'ia-automacao', 'gestao-organizacao']) {
    assert.ok(OWN_SERVICE_CATEGORIES.includes(category), `categoria ${category}`);
  }
});

check('serviços próprios: Margin Guard aprova os 22 preços e bloqueia preço abaixo do custo de tempo', () => {
  for (const seed of ownServiceSeeds) {
    const oneTime = seed.slug === 'anuncio-video-curto' ? { oneTimePriceCents: 14990, oneTimeTimeCostCents: 5000 }
      : seed.slug === 'organizacao-financeira' ? { oneTimePriceCents: 19990, oneTimeTimeCostCents: 8000 }
        : {};
    const margin = ownServiceMarginCheck({
      priceCents: seed.priceCents,
      monthlyCents: seed.monthlyCents,
      timeCostCents: seed.timeCostCents,
      monthlyTimeCostCents: seed.monthlyTimeCostCents,
      minMarginPercent: 25,
      mpFeePercent: 4.99,
      ...oneTime,
    });
    assert.ok(margin.ok, `${seed.slug}: margem deveria aprovar (${margin.errors.join('; ')})`);
    if (seed.billingType === 'recurring') assert.ok(margin.profitMonthlyCents > 0, `${seed.slug}: lucro mensal positivo`);
    if (seed.billingType === 'one_time') assert.ok(margin.profitSetupCents > 0, `${seed.slug}: lucro positivo`);
  }
  // Prova conferida à mão: posts R$ 149/mês, custo de tempo R$ 60/mês.
  const posts = ownServiceMarginCheck({ priceCents: 0, monthlyCents: 14900, timeCostCents: 0, monthlyTimeCostCents: 6000, minMarginPercent: 25, mpFeePercent: 4.99 });
  assert.equal(posts.netMonthlyCents, 14156, 'líquido mensal dos posts (14900 × 0,9501)');
  assert.equal(posts.profitMonthlyCents, 8156, 'lucro mensal dos posts');
  // Abaixo do custo: bloqueia com preço mínimo calculado.
  const blocked = ownServiceMarginCheck({ priceCents: 5000, monthlyCents: 0, timeCostCents: 6000, monthlyTimeCostCents: 0, minMarginPercent: 25, mpFeePercent: 4.99 });
  assert.equal(blocked.ok, false, 'preço abaixo do custo de tempo é bloqueado');
  assert.ok(blocked.minPriceCents > 5000, 'preço mínimo calculado');
  assert.equal(ownServiceNetCents(10000, 4.99), 9501, 'líquido após taxa MP');
  // Validação completa do Admin usa a mesma trava.
  const invalid = validateOwnServiceFields({
    slug: 'teste-barato', name: 'Teste', category: 'redes-sociais', billingType: 'one_time',
    priceCents: 1000, monthlyCents: 0, timeCostCents: 9000, monthlyTimeCostCents: 0,
    deliveryDays: 3, briefingSchema: [], minMarginPercent: 25, mpFeePercent: 4.99,
  });
  assert.ok(invalid && invalid.includes('margem mínima'), 'Admin bloqueia serviço sem margem');
});

check('serviços próprios: totais do primeiro pagamento (único, recorrente, avulso × mensal)', () => {
  const oneTime = ownServiceOrderTotal({ billing_type: 'one_time', price_cents: 9990, monthly_cents: 0 });
  assert.deepEqual(oneTime, { setupCents: 9990, monthlyCents: 0, totalCents: 9990, recurring: false, purchaseMode: 'padrao' });
  const recurring = ownServiceOrderTotal({ billing_type: 'recurring', price_cents: 14990, monthly_cents: 1990 });
  assert.equal(recurring.totalCents, 16980, 'cardápio: montagem + 1ª mensalidade');
  assert.equal(recurring.recurring, true);
  const video = { billing_type: 'recurring', price_cents: 0, monthly_cents: 39900, one_time_price_cents: 14990 };
  const videoAvulso = ownServiceOrderTotal(video, 'avulso');
  assert.deepEqual(videoAvulso, { setupCents: 14990, monthlyCents: 0, totalCents: 14990, recurring: false, purchaseMode: 'avulso' });
  const videoMensal = ownServiceOrderTotal(video, 'mensal');
  assert.deepEqual(videoMensal, { setupCents: 0, monthlyCents: 39900, totalCents: 39900, recurring: true, purchaseMode: 'mensal' });
  const sheet = { billing_type: 'recurring', price_cents: 19990, monthly_cents: 7990, one_time_price_cents: 19990 };
  assert.equal(ownServiceOrderTotal(sheet, 'avulso').totalCents, 19990, 'planilha só montagem');
  assert.equal(ownServiceOrderTotal(sheet, 'mensal').totalCents, 27980, 'planilha montagem + atualização');
  assert.equal(ownServiceOrderTotal(sheet, 'mensal').recurring, true);
});

check('serviços próprios: briefing estruturado valida obrigatórios e opções', () => {
  const schema = [
    { key: 'businessName', label: 'Nome do negócio', type: 'text', required: true },
    { key: 'palette', label: 'Cores', type: 'select', required: true, options: ['Roxo e rosa', 'Verde natural'] },
    { key: 'notes', label: 'Observações', type: 'textarea', required: false },
  ];
  const ok = sanitizeOwnServiceBriefing(schema, { businessName: '  Salão Bela  ', palette: 'Roxo e rosa', extra: 'ignorar' });
  assert.equal(ok.ok, true);
  assert.equal(ok.briefing.businessName, 'Salão Bela', 'trim aplicado');
  assert.equal('extra' in ok.briefing, false, 'chave fora do esquema é descartada');
  const missing = sanitizeOwnServiceBriefing(schema, { palette: 'Roxo e rosa' });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors[0].includes('Nome do negócio'), 'erro nomeia o campo obrigatório');
  const badOption = sanitizeOwnServiceBriefing(schema, { businessName: 'X', palette: 'Arco-íris' });
  assert.equal(badOption.ok, false, 'opção fora da lista é recusada');
  const summary = ownServiceBriefingSummary({ briefing_schema: schema }, { businessName: 'Salão Bela', palette: 'Roxo e rosa' });
  assert.ok(summary.includes('Nome do negócio: Salão Bela'), 'resumo do briefing para o Admin');
  assert.ok(summary.includes('Cores: Roxo e rosa'));
});

check('serviços próprios: fluxo de produção completo (único com prévia + ajuste + entrega)', () => {
  // Caminho feliz: briefing → produção → prévia → ajuste → produção → prévia → aprovada → entregue.
  assert.equal(validateOwnServiceTransition('briefing_recebido', 'em_producao'), true);
  assert.equal(validateOwnServiceTransition('em_producao', 'previa_pronta'), true);
  assert.equal(validateOwnServiceTransition('previa_pronta', 'ajuste_solicitado'), true);
  assert.equal(validateOwnServiceTransition('ajuste_solicitado', 'em_producao'), true);
  assert.equal(validateOwnServiceTransition('previa_pronta', 'previa_aprovada'), true);
  assert.equal(validateOwnServiceTransition('previa_aprovada', 'entregue'), true);
  // Atalhos inválidos.
  assert.equal(validateOwnServiceTransition('aguardando_pagamento', 'em_producao'), false, 'produção só após pagamento');
  assert.equal(validateOwnServiceTransition('briefing_recebido', 'entregue'), false, 'não entrega sem prévia');
  assert.equal(validateOwnServiceTransition('entregue', 'em_producao'), false, 'entregue é terminal');
  assert.equal(validateOwnServiceTransition('cancelado', 'em_producao'), false, 'cancelado é terminal');
  assert.equal(validateOwnServiceTransition('em_producao', 'cancelado'), true, 'cancelamento permitido em produção');
  // Linha do tempo do cliente.
  const timeline = ownServiceTimeline({ status: 'previa_pronta', payment_status: 'pago' });
  assert.equal(timeline.length, 4);
  assert.equal(timeline[2].current, true, 'prévia é a etapa atual');
  assert.equal(timeline[3].reached, false, 'entrega ainda não alcançada');
  const delivered = ownServiceTimeline({ status: 'entregue', payment_status: 'pago' });
  assert.ok(delivered.every((step) => step.reached), 'entregue alcança todas as etapas');
  // Ciclo mensal recorrente.
  assert.equal(validateOwnServiceCycleTransition('aguardando_producao', 'em_producao'), true);
  assert.equal(validateOwnServiceCycleTransition('em_producao', 'previa_pronta'), true);
  assert.equal(validateOwnServiceCycleTransition('previa_pronta', 'entregue'), true, 'cliente aprova a prévia do mês e vira entrega');
  assert.equal(validateOwnServiceCycleTransition('previa_pronta', 'ajuste_solicitado'), true);
  assert.equal(validateOwnServiceCycleTransition('entregue', 'em_producao'), false);
  const window = nextOwnServiceCycleWindow('2026-12-20T12:00:00Z');
  assert.equal(window.start, '2026-12-20T12:00:00.000Z');
  assert.equal(window.end, '2027-01-19T12:00:00.000Z', 'ciclo de 30 dias');
});

check('serviços próprios: entrega por arquivo/link validada (mime, tamanho, https)', () => {
  const ok = validateOwnServiceDeliveryPayload({
    message: 'Prévia pronta!',
    links: [{ label: 'Planilha', url: 'https://docs.google.com/spreadsheets/d/abc' }],
    files: [{ name: 'arte.png', mime: 'image/png', dataBase64: 'aGVsbG8=' }],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.files.length, 1);
  assert.equal(validateOwnServiceDeliveryPayload({ files: [{ name: 'x.exe', mime: 'application/octet-stream', dataBase64: 'aA==' }] }).ok, false, 'mime fora da lista é recusado');
  assert.equal(validateOwnServiceDeliveryPayload({ links: [{ label: 'x', url: 'http://inseguro.example' }] }).ok, false, 'link precisa ser https');
  assert.equal(validateOwnServiceDeliveryPayload({}).ok, false, 'prévia vazia é recusada');
  assert.equal(validateOwnServiceDeliveryPayload({}, { required: false }).ok, true, 'entrega final pode reusar a prévia');
  assert.equal(validateOwnServiceDeliveryPayload({ files: [{ name: 'grande.mp4', mime: 'video/mp4', dataBase64: 'A'.repeat(11_534_337) }] }).ok, false, 'arquivo acima do limite é recusado');
});

check('serviços próprios: serialização pública não vaza custo de tempo; Admin vê margem', () => {
  const row = {
    id: 'svc-1', slug: 'posts-instagram', name: 'Pacote de posts', category: 'redes-sociais',
    short_description: 'x', description: 'y', photo_url: '/loja/celular.jpg', icon: 'share-2', badge: null,
    billing_type: 'recurring', price_cents: 0, monthly_cents: 14900, one_time_price_cents: 0, one_time_label: null,
    time_cost_cents: 0, monthly_time_cost_cents: 6000, one_time_time_cost_cents: 0,
    min_margin_percent: 25, mp_fee_percent: 4.99, delivery_days: 5, adjustments_included: 2,
    preview_kind: 'posts-grid', benefits: [], monthly_includes: [], flow_steps: [], briefing_schema: [],
    addon_code: null, active: true, sort_order: 201,
  };
  const publicView = serializeOwnService(row);
  assert.equal('timeCostCents' in publicView, false, 'custo de tempo não vai para a vitrine');
  assert.equal('profitMonthlyCents' in publicView, false, 'lucro não vai para a vitrine');
  const adminView = serializeOwnService(row, { includeCost: true });
  assert.equal(adminView.monthlyTimeCostCents, 6000);
  assert.equal(adminView.profitMonthlyCents, 8156, 'Admin vê o lucro mensal');
  assert.equal(adminView.marginOk, true);
  const orderRow = {
    id: 'ord-1', public_code: 'SRV-TESTE', own_service_id: 'svc-1', service_slug: 'posts-instagram',
    service_name_snapshot: 'Pacote de posts', service_category: 'redes-sociais', photo_url: '/loja/celular.jpg',
    billing_type: 'recurring', purchase_mode: 'mensal', price_cents: 0, monthly_cents: 14900, total_cents: 14900,
    time_cost_cents: 6000, briefing: { businessName: 'Salão Bela' }, briefing_summary: 'Nome: Salão Bela',
    status: 'previa_pronta', payment_status: 'pago', status_history: [], preview: { message: 'oi', links: [], files: [] },
    delivery: null, adjustments_used: 0, adjustments_included: 2, adjustment_notes: [], rating: null,
    rating_comment: null, admin_notes: 'interno', customer_profile_name: 'Maria', customer_email: 'maria@exemplo.com',
    commercial_order_id: 'co-1', paid_at: null, delivered_at: null, created_at: '2026-12-20', updated_at: '2026-12-20',
  };
  const clientOrder = serializeOwnServiceOrder(orderRow);
  assert.equal('adminNotes' in clientOrder, false, 'observação interna não vai ao cliente');
  assert.equal('customerEmail' in clientOrder, false);
  assert.equal(clientOrder.timeline[2].current, true, 'cliente vê a etapa da prévia');
  const adminOrder = serializeOwnServiceOrder(orderRow, { admin: true });
  assert.equal(adminOrder.adminNotes, 'interno');
  assert.equal(adminOrder.timeCostCents, 6000);
  const cycle = serializeOwnServiceCycle({ id: 'c1', order_id: 'ord-1', cycle_number: 2, period_start: '2027-01-01', period_end: '2027-01-31', status: 'previa_pronta', preview: null, delivery: null, adjustments_used: 1, adjustment_notes: [], payment_status: 'pago', delivered_at: null, created_at: '2027-01-01' });
  assert.equal(cycle.cycleNumber, 2);
  const sub = serializeOwnServiceSubscription({ id: 's1', order_id: 'ord-1', status: 'ativa', monthly_cents: 14900, checkout_url: null, current_period_start: null, current_period_end: null, cancel_at_period_end: false, created_at: '2026-12-20' });
  assert.equal(sub.status, 'ativa');
});

check('serviços próprios: rotas cliente/Admin e pagamento registrados no servidor', () => {
  const fragments = [
    "url.pathname === '/api/store/own-services' && req.method === 'GET'",
    "url.pathname === '/api/store/own-service-orders'",
    "url.pathname === '/api/store/my-own-services' && req.method === 'GET'",
    "(approve-preview|request-adjustment|rate)", "action === 'approve-preview'", "(cancel|pause|resume|authorize)",
    "url.pathname === '/api/admin/store/own-services' && req.method === 'GET'",
    "url.pathname === '/api/admin/store/own-services' && req.method === 'POST'",
    "url.pathname === '/api/admin/store/own-service-orders' && req.method === 'GET'",
    "order.item_type === 'own_service'",
    'ensureOwnServiceSubscription(client, { commercialOrderId:',
    "externalReference.startsWith('ownservice:')",
    'syncOwnServiceSubscription',
    'Prévia pronta para aprovar',
    'Serviço entregue',
    'validateOwnServiceDeliveryPayload(body.preview)',
  ];
  for (const fragment of fragments) {
    assert.ok(serverSrc.includes(fragment), `fragmento ausente no servidor: ${fragment}`);
  }
  // Pagamento aprovado entra na fila; recorrente cria assinatura + ciclo 1.
  assert.ok(serverSrc.includes("status = 'briefing_recebido'"), 'pagamento aprovado → briefing recebido');
  assert.ok(serverSrc.includes("INSERT INTO public.own_service_cycles"), 'ciclo mensal criado');
  assert.ok(serverSrc.includes("ownservice:"), 'referência externa da assinatura');
});

check('serviços próprios: vitrine, detalhe, pedido, painel e Admin no frontend', () => {
  const catalogSrc = fs.readFileSync(new URL('./src/data/storeCatalog.ts', import.meta.url), 'utf8');
  for (const fragment of ["'own-service'", "'Redes Sociais'", "'WhatsApp'", "'Design & Marca'", "'Google & Avaliações'", "'IA & Automação'", "'Gestão & Organização'"]) {
    assert.ok(catalogSrc.includes(fragment), `catálogo: ${fragment}`);
  }
  const ownDataSrc = fs.readFileSync(new URL('./src/data/ownServices.ts', import.meta.url), 'utf8');
  for (const slug of ownServiceSeeds.map((seed) => seed.slug)) {
    assert.ok(ownDataSrc.includes(`slug: '${slug}'`), `fallback do frontend: ${slug}`);
  }
  const previewSrc = fs.readFileSync(new URL('./src/components/store/OwnServicePreview.tsx', import.meta.url), 'utf8');
  for (const kind of ['posts-grid', 'price-table', 'menu', 'google-card', 'campaign-page', 'video-ad', 'finance-sheet']) {
    assert.ok(previewSrc.includes(`case '${kind}'`), `prévia: ${kind}`);
  }
  const detailSrc = fs.readFileSync(new URL('./src/pages/store/OwnServiceDetail.tsx', import.meta.url), 'utf8');
  assert.ok(detailSrc.includes('OwnServicePreview'), 'detalhe mostra a prévia ao vivo');
  assert.ok(detailSrc.includes('pedir-servico'), 'detalhe leva ao pedido');
  assert.ok(detailSrc.includes('Como você quer contratar?'), 'modos avulso × mensal');
  const orderSrc = fs.readFileSync(new URL('./src/pages/store/OwnServiceOrderPage.tsx', import.meta.url), 'utf8');
  assert.ok(orderSrc.includes('/api/store/own-service-orders'), 'pedido cria a ordem no servidor');
  const panelSrc = fs.readFileSync(new URL('./src/components/store/OwnServicesPanel.tsx', import.meta.url), 'utf8');
  for (const fragment of ['approve-preview', 'request-adjustment', 'Autorizar mensalidade', 'Enviar avaliação', 'Cancelar assinatura']) {
    assert.ok(panelSrc.includes(fragment), `painel do cliente: ${fragment}`);
  }
  const adminServicesSrc = fs.readFileSync(new URL('./src/pages/admin/AdminOwnServicesPage.tsx', import.meta.url), 'utf8');
  assert.ok(adminServicesSrc.includes('Custo de tempo'), 'Admin registra custo de tempo');
  assert.ok(adminServicesSrc.includes('Abaixo da margem mínima'), 'Admin mostra o Margin Guard');
  const adminOrdersSrc = fs.readFileSync(new URL('./src/pages/admin/AdminOwnServiceOrdersPage.tsx', import.meta.url), 'utf8');
  for (const fragment of ['iniciar_producao', 'enviar_previa', 'entregar', 'Briefing do cliente']) {
    assert.ok(adminOrdersSrc.includes(fragment), `fila de produção: ${fragment}`);
  }
  const appSrc = fs.readFileSync(new URL('./src/App.tsx', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('/loja/:slug/pedir-servico'), 'rota do pedido de serviço');
  assert.ok(appSrc.includes('/admin/loja/producao-servicos'), 'rota da fila de produção');
  const homeSrc = fs.readFileSync(new URL('./src/pages/store/StoreHomePage.tsx', import.meta.url), 'utf8');
  assert.ok(homeSrc.includes('fetchOwnServices'), 'home mescla os serviços próprios');
});

// ===== Demonstração interna da loja (/loja/testar) =====
// O CTA de 7 dias da loja inicia a solicitação interna com o modelo
// escolhido; nenhum CTA da loja aponta para /crie-seu-site (a página
// institucional continua existindo para SEO).

check('demo interna: nenhum CTA da loja aponta para /crie-seu-site', () => {
  const storeFiles = [
    './src/pages/store/StoreHomePage.tsx',
    './src/pages/store/StoreItemPage.tsx',
    './src/pages/store/TemplatePreviewPage.tsx',
    './src/pages/store/HelpPage.tsx',
    './src/pages/store/StoreDemoPage.tsx',
    './src/components/store/StoreShell.tsx',
    './src/components/store/PlanComparison.tsx',
    './src/components/store/TemplateGallery.tsx',
    './src/components/store/StoreCard.tsx',
    './src/hooks/useStoreProducts.ts',
    './src/data/storeCatalog.ts',
    './src/pages/dashboard/MyServicesPage.tsx',
    './src/pages/dashboard/DemoProjectPage.tsx',
    './src/pages/dashboard/MySitePage.tsx',
    './src/pages/dashboard/SiteEditorPage.tsx',
  ];
  for (const file of storeFiles) {
    const src = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    const links = src.match(/(?:to=|href=|navigate\(|trialHref:|activateHref:)\s*['"`][^'"`]*crie-seu-site/g) || [];
    assert.equal(links.length, 0, `${file} ainda aponta para /crie-seu-site: ${links.join(' | ')}`);
  }
  // A página institucional continua registrada (SEO), fora do fluxo da loja.
  const appSrc = fs.readFileSync(new URL('./src/App.tsx', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('<Route path="/crie-seu-site" element={<AcquisitionFunnelPage />} />'), '/crie-seu-site preservada');
  assert.ok(appSrc.includes('<Route path="/loja/testar" element={<StoreDemoPage />} />'), 'rota do fluxo interno registrada');
});

check('demo interna: beginTemplateDemo leva ao fluxo interno com modelo pré-selecionado', () => {
  const hooksSrc = fs.readFileSync(new URL('./src/hooks/useStoreProducts.ts', import.meta.url), 'utf8');
  assert.ok(hooksSrc.includes('export function storeDemoHref'), 'helper da URL interna');
  assert.ok(hooksSrc.includes("`/loja/testar?${suffix}` : '/loja/testar'"), 'base do fluxo interno');
  assert.ok(hooksSrc.includes("query.set('modelo', params.templateSlug)"), 'modelo vai na URL');
  assert.ok(hooksSrc.includes("query.set('segmento', params.segmentSlug)"), 'segmento vai na URL');
  assert.ok(hooksSrc.includes('return storeDemoHref({ segmentSlug: template.segmentSlug, templateSlug: template.slug, addonCodes });'), 'demo nasce do modelo escolhido');
  assert.ok(!hooksSrc.includes("return '/crie-seu-site'"), 'demo não volta ao funil antigo');
});

check('demo interna: página cria a demonstração no motor existente e ativa no checkout interno', () => {
  const demoSrc = fs.readFileSync(new URL('./src/pages/store/StoreDemoPage.tsx', import.meta.url), 'utf8');
  for (const fragment of [
    "'/api/acquisition/sessions'",
    '/preview`',
    '/pricing`',
    '/demo-account`',
    'templateSlug: template.slug',
    'segmentSlug,',
    'createPreviewContent(segmentSlug, businessName.trim())',
    "'/api/acquisition/my-demo'",
    'Ativar agora',
    'Gerenciar no painel',
    '/painel/demonstracao',
    'Usar este modelo',
    'Você pode trocar de modelo depois, no painel',
    "mode === 'contratar'",
  ]) {
    assert.ok(demoSrc.includes(fragment), `StoreDemoPage: ${fragment}`);
  }
  // Modelo pré-selecionado vem da URL/contexto da vitrine.
  assert.ok(demoSrc.includes("searchParams.get('modelo')"), 'modelo da URL');
  assert.ok(demoSrc.includes("searchParams.get('segmento')"), 'segmento da URL');
  assert.ok(demoSrc.includes('readChosenTemplate()'), 'contexto da vitrine');
  // A ativação a partir da demonstração continua no painel → checkout.
  const demoPanelSrc = fs.readFileSync(new URL('./src/pages/dashboard/DemoProjectPage.tsx', import.meta.url), 'utf8');
  assert.ok(demoPanelSrc.includes('proceedToCheckout'), 'painel da demonstração ativa no checkout');
  assert.ok(demoPanelSrc.includes('href="/loja/testar"'), 'estado vazio cria pelo fluxo interno');
});

check('demo interna: backend aceita segmentos da loja e plano de salão', () => {
  const migration0055 = fs.readFileSync(new URL('./database/migrations/0055_demo_interna_loja.sql', import.meta.url), 'utf8');
  for (const slug of ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'floricultura', 'lojas-varejo', 'clinicas-saude', 'pet-shops', 'academias']) {
    assert.ok(migration0055.includes(`"${slug}"`) || migration0055.includes(`'${slug}'`), `allowedSegments: ${slug}`);
  }
  assert.ok(migration0055.includes("INSERT INTO public.commercial_plans (id, name, monthly_amount_cents, activation_amount_cents, sort_order)"), 'plano salao real (FKs do funil/contrato)');
  assert.ok(migration0055.includes("('salao', 'Site de Salão', 4900, 19700, 5)"), 'oferta R$ 49 + R$ 197');
  assert.ok(migration0055.includes('ON CONFLICT (id) DO NOTHING'), 'migração idempotente');
  assert.ok(serverSrc.includes("'0055_demo_interna_loja.sql'"), 'migração registrada no ensureStoreSchema');
  // Preço da demonstração e ativação resolvem o plano de salão.
  assert.ok(acquisitionSrc.includes('resolveAcquisitionPlan'), 'motor de demo resolve o plano de salão');
  assert.ok(acquisitionSrc.includes("const SALON_OFFER_SEGMENTS = ['saloes', 'saloes-de-beleza', 'barbearia', 'unhas-design']"), 'oferta restrita aos segmentos de beleza');
  assert.ok(serverSrc.includes("normalizedPlanId === 'salao'"), 'checkout resolve o plano de salão');
  assert.ok(serverSrc.includes("filter((plan) => plan.id !== 'salao')"), 'comparativo sem coluna duplicada');
  // Presets dos segmentos da loja para o conteúdo inicial da demonstração.
  const presetsSrc = fs.readFileSync(new URL('./src/features/acquisition/acquisitionPresets.ts', import.meta.url), 'utf8');
  for (const fragment of ['storeSegmentPresets', "'unhas-design'", "'pet-shops'", 'FUNNEL_SEGMENT_SLUGS', 'storeSegmentOptions']) {
    assert.ok(presetsSrc.includes(fragment), `presets: ${fragment}`);
  }
  // A demonstração registra modelo (site_templates) e segmento da vitrine.
  assert.ok(acquisitionSrc.includes('template_slug=EXCLUDED.template_slug'), 'preview grava o modelo escolhido');
  const sitePlatformSrc = fs.readFileSync(new URL('./site-platform-api.js', import.meta.url), 'utf8');
  assert.ok(sitePlatformSrc.includes('preview.template_slug'), 'site da demo nasce com o modelo');
  assert.ok(serverSrc.includes('validateTemplateForSegment(template, effectiveSegment)'), 'troca de modelo no painel continua validada por segmento');
});

check('checkout: plano de salão resolve sem esperar a API (sem redirect para /solucoes)', () => {
  const plansSrc = fs.readFileSync(new URL('./src/data/plans.ts', import.meta.url), 'utf8');
  assert.ok(plansSrc.includes('id: "salao"'), 'plano salao no fallback local de planos');
  assert.ok(plansSrc.includes('price: 49') && plansSrc.includes('activationFee: 197'), 'fallback com a oferta R$ 49 + R$ 197');
  const checkoutSrc = fs.readFileSync(new URL('./src/pages/CheckoutPage.tsx', import.meta.url), 'utf8');
  assert.ok(checkoutSrc.includes('catalogGraceElapsed'), 'checkout aguarda os catálogos antes de redirecionar');
  assert.ok(checkoutSrc.includes('if (!catalogGraceElapsed)'), 'loader enquanto o catálogo carrega');
});

check('segmentos da loja: preset próprio por segmento (barbearia não nasce salão nem contabilidade)', () => {
  const presetsSrc = fs.readFileSync(new URL('./src/features/acquisition/acquisitionPresets.ts', import.meta.url), 'utf8');
  assert.ok(!presetsSrc.includes('storeSegmentAliases'), 'sem alias de conteúdo entre segmentos');
  assert.ok(presetsSrc.includes("headline: 'Corte alinhado, sem esperar na fila'"), 'barbearia com texto próprio');
  assert.ok(presetsSrc.includes("cta: 'Agendar horário'"), 'barbearia com botão próprio');
  assert.ok(presetsSrc.includes("templateSlug: 'barbearia-classica'"), 'barbearia com modelo real da loja');
  assert.ok(presetsSrc.includes("templateSlug: 'pet-shops-pet-amigo'"), 'pet shops com modelo real da loja');
  assert.ok(presetsSrc.includes("templateSlug: 'academias-fitness-energia'"), 'academias com modelo real da loja');
  assert.ok(presetsSrc.includes('export const storeSegmentOptions'), 'opções dos 12 segmentos exportadas para o editor');
  for (const slug of ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'contabilidade', 'advocacia', 'floricultura', 'restaurantes', 'lojas-varejo', 'clinicas-saude', 'pet-shops', 'academias']) {
    assert.ok(presetsSrc.includes(`slug: '${slug}'`), `preset do segmento ${slug}`);
  }
  // O funil institucional continua só com os 8 segmentos originais.
  assert.ok(presetsSrc.includes("const FUNNEL_SEGMENT_SLUGS = ['contabilidade', 'advocacia', 'clinicas', 'restaurantes', 'hoteis', 'saloes-de-beleza', 'prestadores-de-servicos', 'lojas']"), 'funil institucional intacto');
});

check('demonstração renderiza o modelo da loja escolhido (SiteRenderer), editor lista os 12 segmentos', () => {
  const previewSrc = fs.readFileSync(new URL('./src/features/acquisition/PreviewSite.tsx', import.meta.url), 'utf8');
  assert.ok(previewSrc.includes('SiteRenderer'), 'PreviewSite usa o renderizador da loja');
  assert.ok(previewSrc.includes('/api/store/templates/'), 'busca o modelo real da loja');
  assert.ok(previewSrc.includes('storeTemplate && <SiteRenderer'), 'modelo da loja renderiza na demonstração');
  const editorSrc = fs.readFileSync(new URL('./src/pages/dashboard/SiteEditorPage.tsx', import.meta.url), 'utf8');
  assert.ok(editorSrc.includes('storeSegmentOptions'), 'editor lista os segmentos da loja');
  assert.ok(editorSrc.includes('useStoreTemplates'), 'editor lista os modelos do segmento');
  assert.ok(editorSrc.includes('changeTemplate'), 'editor troca de modelo mantendo textos');
  assert.ok(!editorSrc.includes('segmentOptions.map'), 'editor sem os 8 segmentos antigos');
  const sitePlatformSrc = fs.readFileSync(new URL('./site-platform-api.js', import.meta.url), 'utf8');
  assert.ok(sitePlatformSrc.includes("'barbearia','clinica-estetica','unhas-design'"), 'change-segment aceita os segmentos da loja');
  assert.ok(sitePlatformSrc.includes('Este modelo não pertence ao segmento escolhido.'), 'modelo validado contra o segmento');
});

check('categoria por segmento: rota /loja/segmentos/:slug com modelos, preço e CTA pré-selecionado', () => {
  const appSrc = fs.readFileSync(new URL('./src/App.tsx', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('/loja/segmentos/:slug'), 'rota da categoria do segmento');
  const segmentPageSrc = fs.readFileSync(new URL('./src/pages/store/StoreSegmentPage.tsx', import.meta.url), 'utf8');
  assert.ok(segmentPageSrc.includes('TemplateGallery'), 'categoria lista os modelos do segmento');
  assert.ok(segmentPageSrc.includes('formatBRL(price.monthlyCents)'), 'categoria mostra o preço do plano');
  const homeSrc = fs.readFileSync(new URL('./src/pages/store/StoreHomePage.tsx', import.meta.url), 'utf8');
  assert.ok(homeSrc.includes('/loja/segmentos/${segment.slug}'), 'vitrine navega para a categoria do segmento');
});

check('add-ons: efeito real no site (módulos ligados, solicitação registrada, demo nasce ativa)', () => {
  assert.deepEqual(v2.addonEffectFor('addon-agendamento').modules, ['booking']);
  assert.deepEqual(v2.addonEffectFor('addon-loja-virtual').modules, ['catalog', 'orders']);
  assert.equal(v2.addonEffectFor('addon-email-profissional').request, 'email');
  assert.equal(v2.addonEffectStatus('addon-agendamento', 'active').applied, true);
  assert.equal(v2.addonEffectStatus('addon-agendamento', 'paused').applied, false);
  assert.ok(v2.addonEffectStatus('addon-bot-whatsapp', 'active').label.includes('Bot de WhatsApp solicitado'));
  assert.ok(serverSrc.includes('async function applyAddonEffect'), 'efeito aplicado no servidor');
  assert.ok(serverSrc.includes('recomputeSiteModules'), 'módulos recomputados plano+add-ons');
  assert.ok(serverSrc.includes('await applyAddonEffect(client, { userId: addon.user_id'), 'pausar/retomar/cancelar aplica efeito');
  assert.ok(serverSrc.includes('aguardando_autorizacao'), 'mensal aguarda autorização');
  assert.ok(serverSrc.includes('Add-ons da demonstração: avulso pago nasce ativo'), 'ativação do site aplica efeitos');
  assert.ok(serverSrc.includes('appliedOnSite'), 'painel recebe o efeito aplicado');
  assert.ok(acquisitionSrc.includes('checkoutOptions'), 'add-ons da demo seguem para o checkout');
  assert.ok(acquisitionSrc.includes("status='selected'"), 'seleção da demo espelhada em site_addons');
  const migration0057 = fs.readFileSync(new URL('./database/migrations/0057_modelos_segmentos_addons_efeito.sql', import.meta.url), 'utf8');
  assert.ok(migration0057.includes("'barbearia'"), 'módulo booking elegível para barbearia');
  assert.ok(migration0057.includes('ADD COLUMN IF NOT EXISTS configuration'), 'site_addons guarda o efeito');
  assert.ok(serverSrc.includes("'0057_modelos_segmentos_addons_efeito.sql'"), 'migração 0057 registrada');
  const panelSrc = fs.readFileSync(new URL('./src/pages/dashboard/MyServicesPage.tsx', import.meta.url), 'utf8');
  assert.ok(panelSrc.includes('addon.effect.label'), 'painel mostra o efeito do add-on');
});

check('checkout aceita o modelo da loja (site_templates) sem preço próprio', () => {
  assert.ok(serverSrc.includes('Modelo da loja (site_templates)'), 'preview resolve modelo da loja');
  assert.ok(serverSrc.includes('storeTemplate: true'), 'modelo da loja marcado');
  assert.ok(serverSrc.includes('!template.storeTemplate'), 'preço continua sendo o do plano');
});


check('imagens: nenhum item compartilha foto; premium com prévia real própria embutida', () => {
  const catalogSrc = fs.readFileSync(new URL('./src/data/storeCatalog.ts', import.meta.url), 'utf8');
  const ownSrc = fs.readFileSync(new URL('./src/data/ownServices.ts', import.meta.url), 'utf8');
  const virtualSrc = fs.readFileSync(new URL('./src/hooks/useVirtualStore.ts', import.meta.url), 'utf8');
  const migration0059 = fs.readFileSync(new URL('./database/migrations/0059_imagens_proprias_itens.sql', import.meta.url), 'utf8');
  const photosData = [1, 2, 3, 4, 5].map((i) => fs.readFileSync(new URL(`./store-photos-data-${i}.js`, import.meta.url), 'utf8')).join('\n');
  const items = [];
  // Digitais + premium (fallback local)
  for (const match of catalogSrc.matchAll(/slug: '(salao-agendamento|bio-agendamento|site-start|site-pro|site-business|google-meu-negocio|logo-profissional)',(?:[^\n]*\n){0,8}?\s*photoUrl: '([^']+)'/g)) {
    items.push([match[1], match[2]]);
  }
  for (const match of catalogSrc.matchAll(/\{ slug: '(premium-[a-z0-9-]+)', name: '[^']+', shortDescription: '[^']+', description: '[^']+', category: 'Modelos Premium', kind: 'produto', photoUrl: '([^']+)'/g)) {
    items.push([match[1], match[2]]);
  }
  // Serviços próprios
  for (const match of ownSrc.matchAll(/slug: '([a-z0-9-]+)', name: '[^']+', category: '[^']+',\s*\n\s*shortDescription: '[^']+',\s*\n\s*description: '[^']+',\s*\n\s*photoUrl: '([^']+)'/g)) {
    items.push([match[1], match[2]]);
  }
  // Produtos de fornecedor + modelos por segmento (migração 0059) e donos naturais das fotos antigas
  for (const match of migration0059.matchAll(/\('([a-z0-9-]+)', '(\/loja\/itens\/[a-z0-9-]+\.jpg)'\)/g)) {
    items.push([match[1], match[2]]);
  }
  items.push(
    ['cartoes-visita-100', '/loja/cartoes.jpg'],
    ['panfletos-500', '/loja/panfletos.jpg'],
    ['banner-lona', '/loja/banner.jpg'],
    ['uniforme-salao', '/loja/uniforme.jpg'],
    ['caneca-personalizada', '/loja/caneca.jpg'],
    ['ecobag-personalizada', '/loja/ecobag.jpg'],
  );
  // Produtos demo da Loja Virtual
  for (const match of virtualSrc.matchAll(/slug: '([a-z0-9-]+)',(?:[^\n]*\n){0,4}?\s*photoUrl: '(\/loja\/itens\/demo-[a-z0-9-]+\.jpg)'/g)) {
    items.push([match[1], match[2]]);
  }
  const bySlug = new Map(items);
  assert.ok(bySlug.size >= 130, `inventário de itens com foto: ${bySlug.size}`);
  const byPhoto = new Map();
  for (const [slug, photo] of bySlug) {
    assert.ok(!byPhoto.has(photo), `foto repetida ${photo}: ${byPhoto.get(photo)} x ${slug}`);
    byPhoto.set(photo, slug);
    if (photo.startsWith('/loja/itens/')) {
      assert.ok(photosData.includes(`'${photo}': 'data:image/jpeg;base64,`), `foto embutida no servidor: ${photo}`);
    }
  }
  const premium = [...bySlug].filter(([slug]) => slug.startsWith('premium-'));
  assert.equal(premium.length, 24, '24 modelos premium');
  for (const [slug, photo] of premium) {
    assert.equal(photo, `/loja/itens/${slug}.jpg`, `prévia real própria: ${slug}`);
  }
  assert.ok(serverSrc.includes("'0059_imagens_proprias_itens.sql'"), 'migração 0059 registrada');
  const migration0060 = fs.readFileSync(new URL('./database/migrations/0060_instalacao_premium_199_299.sql', import.meta.url), 'utf8');
  assert.ok(migration0060.includes('install_fee_cents = 29900'), 'instalação R$ 299 agendamento/loja');
  for (const seg of ['saloes', 'barbearia', 'clinica-estetica', 'clinicas-saude', 'lojas-varejo']) {
    assert.ok(migration0060.includes(`'${seg}'`), `segmento com agendamento/loja: ${seg}`);
  }
  assert.ok(migration0060.includes('install_fee_cents = 19900'), 'preserva edição do Admin (só padrão antigo)');
  assert.ok(serverSrc.includes("'0060_instalacao_premium_199_299.sql'"), 'migração 0060 registrada');
  const storePhotosSrc = fs.readFileSync(new URL('./src/data/storePhotos.ts', import.meta.url), 'utf8');
  assert.ok(!storePhotosSrc.includes('base64'), 'fotos fora do bundle do frontend');
});

// --- Defeito 22/12: compra deslogado escondia o resumo atrás do login ---
check('pedido de produto deslogado mostra o resumo antes de pedir login', () => {
  const src = fs.readFileSync(new URL('./src/pages/store/ProductOrderPage.tsx', import.meta.url), 'utf8');
  assert.ok(!src.includes('if (!authLoading && !user) {\n      navigate(`/login'), 'sem redirecionamento automático para login');
  assert.ok(src.includes('aria-label="Resumo do pedido"'), 'resumo renderizado para visitante');
  assert.ok(src.includes('Entrar para concluir o pedido'), 'login pedido após o resumo, de forma clara');
  assert.ok(src.includes('suas escolhas não se perdem'), 'avisa que o pedido é preservado');
  assert.ok(src.includes("const loginHref = `/login?redirect=${encodeURIComponent(returnPath)}`"), 'login retorna ao resumo');
  assert.ok(src.includes("const registerHref = `/cadastro?redirect=${encodeURIComponent(returnPath)}`"), 'cadastro retorna ao resumo');
  assert.ok(src.includes('{user && (\n        <form'), 'endereço/pagamento só após login');
  const loginSrc = fs.readFileSync(new URL('./src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  assert.ok(loginSrc.includes('/cadastro?redirect=${encodeURIComponent(redirectParam)}'), 'link Cadastre-se preserva o retorno');
  const ownSrc = fs.readFileSync(new URL('./src/pages/store/OwnServiceOrderPage.tsx', import.meta.url), 'utf8');
  assert.ok(ownSrc.includes('Resumo do pedido') && ownSrc.includes('ficam guardados'), 'serviço próprio: resumo visível deslogado com retorno');
});

// --- Decisão 22/12: loja sem página de planos nem links do site antigo ---
check('nenhum link da loja aponta para /planos ou páginas do site antigo', () => {
  const oldPaths = ['/planos', '/solucoes', '/cases', '/portfolio', '/nextia-bio', '/bauru/', '/contato', '/orcamento', '/modelos', '/sites', '/crie-seu-site'];
  const files = [
    'src/components/store/StoreShell.tsx', 'src/components/store/PlanComparison.tsx',
    'src/pages/store/StoreHomePage.tsx', 'src/pages/store/StoreItemPage.tsx',
    'src/pages/store/HelpPage.tsx', 'src/data/storeCatalog.ts', 'visual-agent-api.js',
  ];
  for (const file of files) {
    const src = fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    for (const old of oldPaths) {
      const linkPattern = new RegExp(`(to=|href=|path:|activateHref:|trialHref:|detailsHref:|'|")${old.replace('/', '\\/')}(['"#?/]|$)`);
      assert.ok(!linkPattern.test(src), `${file} ainda linka para ${old}`);
    }
  }
  const shell = fs.readFileSync(new URL('./src/components/store/StoreShell.tsx', import.meta.url), 'utf8');
  assert.ok(!shell.includes("['Planos'"), 'menu sem item Planos');
  assert.ok(shell.includes("['Meus Serviços', '/painel/meus-servicos']"), 'menu dentro da loja/painel');
});

check('páginas legais dentro da loja, sem conteúdo do site antigo', () => {
  const legal = fs.readFileSync(new URL('./src/pages/LegalPages.tsx', import.meta.url), 'utf8');
  assert.ok(legal.includes('StoreShell'), 'termos/privacidade/cookies usam o menu da loja');
  assert.ok(!/TechCare|suporte técnico corporativo|segurança eletrônica/.test(legal), 'sem serviços removidos nos termos');
  const app = fs.readFileSync(new URL('./src/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes("pathname === '/termos'"), 'termos sem cabeçalho/rodapé antigos');
  assert.ok(app.includes('<Route path="/planos" element={<Navigate to="/loja" replace />} />'), '/planos antigo cai na loja');
  for (const file of ['src/pages/dashboard/OverviewPage.tsx', 'src/pages/dashboard/ServicesPage.tsx']) {
    const src = fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.ok(!src.includes('to="/solucoes"'), `${file} sem link para o site antigo`);
  }
});


// --- Defeito 22/12: prévia dos modelos era só conteúdo estático ---
check('prévia dos modelos funciona: agendamento/pedido/orçamento e botões vivos', () => {
  const flows = fs.readFileSync(new URL('./src/components/store/PreviewFlows.tsx', import.meta.url), 'utf8');
  const renderer = fs.readFileSync(new URL('./src/components/store/SiteRenderer.tsx', import.meta.url), 'utf8');
  const previewPage = fs.readFileSync(new URL('./src/pages/store/TemplatePreviewPage.tsx', import.meta.url), 'utf8');
  assert.ok(previewPage.includes('interactive'), 'página de prévia liga o modo interativo');
  assert.ok(renderer.includes('setFlow({ type: \'main\' })'), 'CTA principal abre o fluxo');
  assert.ok(renderer.includes('setFlow({ type: \'main\', serviceIndex: index })'), 'botão do card abre o fluxo no serviço');
  assert.ok(renderer.includes("setFlow({ type: 'whatsapp' })") && renderer.includes("setFlow({ type: 'address' })"), 'WhatsApp e endereço funcionam');
  assert.ok(renderer.includes('scrollToSection(id)'), 'menu âncora rola para as seções');
  assert.ok(renderer.includes('Enviar mensagem') && renderer.includes('Mensagem enviada!'), 'formulário de contato confirma');
  assert.ok(renderer.includes('Depoimentos de clientes'), 'depoimentos e galeria na prévia');
  for (const seg of ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'clinicas-saude', 'academias', 'pet-shops']) {
    assert.ok(flows.includes(`'${seg}'`), `agendamento no segmento ${seg}`);
  }
  assert.ok(flows.includes("segmentSlug === 'restaurantes'") && flows.includes("'menu'"), 'restaurante: cardápio/pedido/reserva');
  assert.ok(flows.includes("'lojas-varejo', 'floricultura'"), 'loja/floricultura: catálogo e carrinho');
  assert.ok(flows.includes("'contabilidade', 'advocacia'"), 'contabilidade/advocacia: orçamento/reunião');
  assert.ok(flows.includes('Confirmar agendamento') && flows.includes('Horário reservado!'), 'agendamento completo até a confirmação');
  assert.ok(flows.includes('nextOpenDays') && flows.includes('slotsFor'), 'dias e horários gerados por segmento');
  assert.ok(flows.includes('Demonstração: teste o fluxo'), 'fluxo rotulado como demonstração');
  assert.ok(flows.includes('chega na hora no seu painel e no seu WhatsApp'), 'confirmação explica o efeito real');
});


// ===== Frente B (auditoria serviços próprios + Nia) =====
const readSrc = (rel) => fs.readFileSync(new URL(`./${rel}`, import.meta.url), 'utf8');
check('B-01: tela envia serviceSlug+slug e backend aceita os dois', () => {
  const orderPage = readSrc('src/pages/store/OwnServiceOrderPage.tsx');
  assert.ok(orderPage.includes('serviceSlug: service!.slug'));
  assert.ok(orderPage.includes('slug: service!.slug'));
  assert.ok(serverSrc.includes('body.serviceSlug || body.slug'));
});
check('B-02: webhook aceita subscription_authorized_payment e reconcilia assinaturas próprias', () => {
  assert.ok(serverSrc.includes('subscription_authorized_payment'));
  assert.ok(serverSrc.includes('/authorized_payments/'));
  assert.ok(serverSrc.includes('ownCyclesOpened'));
  assert.ok(readSrc('mp-mock.cjs').includes('/authorized_payments/'));
});
check('B-03: preapproval começa depois do 1º mês pago (start_date)', () => {
  const payload = buildPreapprovalPayload({
    reason: 'Nextia posts', payerEmail: 'a@b.com',
    terms: { frequency: 1, frequencyType: 'months', periodAmountCents: 14900 },
    backUrl: 'https://x/', externalReference: 'ownservice:1:subscription',
    startDate: '2027-01-22T00:00:00.000Z',
  });
  assert.equal(payload.auto_recurring.start_date, '2027-01-22T00:00:00.000Z');
  assert.ok(serverSrc.includes('startDate: subscription.current_period_end'));
});
check('B-04: link direto /loja/<slug> abre; liga/desliga vale sem fallback local', () => {
  assert.equal(isStoreDynamicPath('/loja/posts-instagram'), true);
  assert.equal(isKnownPublicSeoPath('/loja/posts-instagram'), true);
  assert.equal(isKnownPublicSeoPath('/loja/posts-instagram/pedir-servico'), true);
  assert.equal(isKnownPublicSeoPath('/pagina-que-nao-existe'), false);
  const item = readSrc('src/pages/store/StoreItemPage.tsx');
  assert.ok(item.includes('fetchOwnService'));
  assert.ok(!item.includes('findFallbackOwnService'));
  assert.ok(readSrc('src/hooks/useStoreProducts.ts').includes('response.status === 404'));
});
check('B-05: Nia conhece serviços próprios e não sugere páginas antigas', () => {
  const nia = readSrc('visual-agent-api.js');
  assert.ok(nia.includes('ownServicesCatalog'));
  assert.ok(nia.includes('automacao-whatsapp'));
  assert.ok(nia.includes('OLD_PAGE_PATHS'));
  assert.ok(!nia.includes("'/planos'"));
});
check('B-06: pausar/retomar/cancelar com guarda de estado', () => {
  assert.equal(ownSubscriptionTransition('ativa', 'pause').ok, true);
  assert.equal(ownSubscriptionTransition('pausada', 'pause').ok, false);
  assert.equal(ownSubscriptionTransition('pausada', 'resume').ok, true);
  assert.equal(ownSubscriptionTransition('aguardando_autorizacao', 'resume').ok, false);
  assert.equal(ownSubscriptionTransition('cancelada', 'resume').ok, false);
  assert.equal(ownSubscriptionTransition('cancelada', 'cancel').ok, false);
  assert.equal(ownSubscriptionWebhookDecision('cancelada', 'authorized').apply, false);
  assert.equal(ownSubscriptionWebhookDecision('pausada', 'authorized').apply, true);
});
check('B-07: bot sem cobrança dupla, exige site, cancelar desliga add-on', () => {
  assert.ok(serverSrc.includes("COALESCE(billing_source, 'contract') <> 'own_service'"));
  assert.ok(serverSrc.includes('REQUIRES_NEXTIA_SITE'));
  assert.ok(serverSrc.includes('syncOwnServiceAddons'));
  const migration = readSrc('database/migrations/0061_servicos_proprios_correcoes.sql');
  assert.ok(migration.includes('requires_site'));
  assert.ok(migration.includes("billing_source = 'own_service'"));
});
check('B-09/B-10: cancelar pedido com estorno, pagar agora, avaliação por ciclo', () => {
  assert.ok(serverSrc.includes('(cancel-order|retry-payment)'));
  assert.ok(serverSrc.includes('refundOwnServiceOrder'));
  assert.ok(serverSrc.includes('pendente_manual'));
  const panel = readSrc('src/components/store/OwnServicesPanel.tsx');
  assert.ok(panel.includes('Pagar agora'));
  assert.ok(panel.includes('cancel-order'));
  assert.ok(panel.includes('Autorizar mensalidade'));
});
check('B-11: receita sem cancelados + MRR no Admin', () => {
  assert.equal(ownServiceRevenueCents({
    entregue: { revenueCents: 14900 },
    cancelado: { revenueCents: 4900 },
    aguardando_pagamento: { revenueCents: 9900 },
  }), 14900);
  assert.ok(serverSrc.includes('mrrCents'));
  assert.ok(readSrc('src/pages/admin/AdminOwnServicesPage.tsx').includes('MRR'));
});
check('B-12/B-13/B-18: fila com prazo/busca, arquivos no briefing, idempotência', () => {
  assert.ok(serverSrc.includes('promised_delivery_at'));
  assert.ok(serverSrc.includes('cycleStatus'));
  assert.ok(serverSrc.includes('briefingFiles'));
  assert.ok(serverSrc.includes('idempotency_key'));
  assert.ok(serverSrc.includes('salvar_nota'));
  assert.ok(readSrc('src/pages/store/OwnServiceDetail.tsx').includes('briefingFiles'));
  const orders = readSrc('src/pages/admin/AdminOwnServiceOrdersPage.tsx');
  assert.ok(orders.includes('Prazo:'));
  assert.ok(orders.includes('Salvar observação'));
});
check('B-14/B-15/B-16: falha de renovação, avaliação pública, FAQ', () => {
  assert.ok(serverSrc.includes('last_payment_status'));
  assert.ok(serverSrc.includes('avgRating'));
  assert.ok(readSrc('src/pages/store/OwnServiceDetail.tsx').includes('Avaliações de clientes'));
  const help = readSrc('src/pages/store/HelpPage.tsx');
  assert.ok(help.includes('bot de WhatsApp funciona sem site'));
  assert.ok(help.includes('pausar ou cancelar'));
});
check('0061 registrada no boot (ensureStoreSchema)', () => {
  assert.ok(serverSrc.includes('0061_servicos_proprios_correcoes.sql'));
});



// ===== Interface desktop/menu/cards/planos + Nia (Antonio 22/12) =====
check('menu: Modelos Premium ao lado de Sites, segmentos no dropdown/lista', () => {
  const shell = readSrc('src/components/store/StoreShell.tsx');
  assert.ok(shell.includes('>Sites<') || shell.includes('Sites\n'));
  assert.ok(shell.includes('Modelos Premium'));
  assert.ok(shell.indexOf('Sites') < shell.indexOf('Modelos Premium'));
  assert.ok(shell.includes('/loja/segmentos/${segment.slug}'));
  assert.ok(shell.includes('aria-expanded={sitesOpen}'), 'dropdown abre no clique');
  assert.ok(shell.includes('Menu da loja'), 'lista acessível no mobile');
  assert.ok(shell.includes('Abrir menu'), 'hambúrguer mobile');
});
check('menu/vitrine: sem Start/Pro/Business como item de menu', () => {
  const shell = readSrc('src/components/store/StoreShell.tsx');
  assert.ok(!/Start|Business/.test(shell.replace(/Planos \(Start\/Pro\/Business\)[^\n]*/, '')));
  const home = readSrc('src/pages/store/StoreHomePage.tsx');
  assert.ok(home.includes("PLAN_ITEM_SLUGS = ['site-start', 'site-pro', 'site-business']"));
  const catalog = readSrc('src/data/storeCatalog.ts');
  const cats = catalog.slice(catalog.indexOf('STORE_CATEGORIES'), catalog.indexOf('] as const', catalog.indexOf('STORE_CATEGORIES')));
  assert.ok(cats.indexOf("'Sites'") < cats.indexOf("'Modelos Premium'"));
  assert.ok(cats.indexOf("'Modelos Premium'") < cats.indexOf("'Redes Sociais'"), 'Modelos Premium ao lado de Sites');
});
check('modelo: botão único que abre a prévia viva com teste de 7 dias', () => {
  const gallery = readSrc('src/components/store/TemplateGallery.tsx');
  assert.ok(gallery.includes('Ver prévia e testar grátis 7 dias'));
  assert.ok(!gallery.includes('Testar este modelo'));
  assert.ok(!gallery.includes('> Ver prévia<'));
  assert.ok(gallery.includes('/loja/modelos/${template.slug}'));
  const lv = readSrc('src/pages/loja-virtual/LojaVirtualHomePage.tsx');
  assert.equal((lv.match(/Criar minha loja com este modelo/g) || []).length, 1, 'loja virtual sem botão duplicado');
});
check('planos: inclusos na demonstração e no checkout, com comparativo', () => {
  const comparison = readSrc('src/components/store/PlanComparison.tsx');
  assert.ok(comparison.includes('export function PlanIncludedList'));
  assert.ok(comparison.includes('O que está incluso no'));
  assert.ok(comparison.includes('hideCtas'));
  const demo = readSrc('src/pages/store/StoreDemoPage.tsx');
  assert.ok(demo.includes('<PlanIncludedList'));
  assert.ok(demo.includes('Comparar todos os planos'));
  const checkout = readSrc('src/pages/CheckoutPage.tsx');
  assert.ok(checkout.includes('<PlanIncludedList'));
  assert.ok(checkout.includes('Comparar todos os planos'));
  assert.ok(!checkout.includes('benefits.slice(0, 4)'), 'benefícios completos, sem corte');
});
check('carrossel: 1 item por visualização com setas anterior/próximo', () => {
  const carousel = readSrc('src/components/store/CardCarousel.tsx');
  assert.ok(carousel.includes('min-w-full'), 'um item ocupa a visualização inteira');
  assert.ok(carousel.includes(': anterior') && carousel.includes(': próximo'));
  assert.ok(carousel.includes('snap-mandatory'));
  assert.ok(carousel.includes('export function ScrollRow'), 'fileiras de chips com setas no desktop');
  for (const file of ['src/pages/store/StoreHomePage.tsx', 'src/components/store/TemplateGallery.tsx', 'src/pages/store/StoreDemoPage.tsx', 'src/pages/loja-virtual/LojaVirtualHomePage.tsx']) {
    assert.ok(readSrc(file).includes('CardCarousel'), `${file} usa o carrossel`);
  }
  const home = readSrc('src/pages/store/StoreHomePage.tsx');
  assert.ok(!home.includes('grid-cols-2 gap-4 md:grid-cols-3'), 'vitrine sem grade espremida');
});
check('desktop: header antigo abre dropdown no clique', () => {
  const header = readSrc('src/components/layout/Header.tsx');
  assert.ok(header.includes('onClick={() => setOpenGroup(openGroup === group.label ? null : group.label)}'));
});
check('nia: fora de prévia/demo/site de cliente, dentro da loja', () => {
  const visibility = readSrc('src/lib/niaVisibility.ts');
  for (const route of ["'/loja/testar'", "'/loja/modelos/'", "'/demonstracao/'", "'/demo/'", "'/modelos/'", "'/bio/'", "'/loja-virtual/'"]) {
    assert.ok(visibility.includes(route), `rota de cliente sem Nia: ${route}`);
  }
  assert.ok(visibility.includes('NEXTIA_HOSTS'), 'subdomínio de cliente sem Nia');
  const app = readSrc('src/App.tsx');
  assert.ok(app.includes('isClientSiteRoute(pathname, window.location.hostname)'), 'montagem da Nia por rota');
  const popup = readSrc('src/components/marketing/MarketingPopup.tsx');
  assert.ok(popup.includes('isClientSiteRoute'), 'popup também fora do site do cliente');
  // A loja continua montando a Nia (sem exclusão de /loja ou /).
  assert.ok(!visibility.includes("pathname === '/loja'"));
});


console.log(`\n${passed} testes passaram.`);
