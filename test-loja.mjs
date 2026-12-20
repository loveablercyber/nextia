// Testes locais da loja Nextia (parceiros): sem rede, sem banco, sem dinheiro real.
// server.js não é importável como módulo; os helpers puros são extraídos do
// bloco marcado (mesma abordagem de test-seguranca.mjs) e o contrato das
// rotas/migração é conferido no código-fonte.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const serverSrc = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');
const migrationSrc = fs.readFileSync(new URL('./database/migrations/0036_loja_parceiros.sql', import.meta.url), 'utf8');

function extract(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  if (start < 0) throw new Error(`marker not found: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error(`end marker not found: ${endMarker}`);
  return src.slice(start, end);
}

const helpersBlock = extract(
  serverSrc,
  '// === LOJA (parceiros) — helpers puros (testados em test-loja.mjs) ===',
  '// === fim dos helpers puros da loja ===',
);
const helpers = new Function(`
  ${helpersBlock}
  return {
    formatPublicCode, marginCents, storeOrderTotalCents, validateSupplierTransition,
    normalizeStoreAddress, validateStoreProductFields, serializeStoreProduct,
    serializeSupplierOrder, STORE_PRODUCT_CATEGORIES, STORE_PRODUCT_KINDS, STORE_SUPPLIER_STATUSES,
  };
`)();
const {
  formatPublicCode, marginCents, storeOrderTotalCents, validateSupplierTransition,
  normalizeStoreAddress, validateStoreProductFields, serializeStoreProduct,
  serializeSupplierOrder, STORE_PRODUCT_CATEGORIES, STORE_PRODUCT_KINDS, STORE_SUPPLIER_STATUSES,
} = helpers;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Código público do pedido ---
check('código público LOJA-0001 sequencial com 4 dígitos', () => {
  assert.equal(formatPublicCode(1), 'LOJA-0001');
  assert.equal(formatPublicCode(42), 'LOJA-0042');
  assert.equal(formatPublicCode(9999), 'LOJA-9999');
  assert.equal(formatPublicCode(10000), 'LOJA-10000');
});

check('código público inválido retorna null', () => {
  assert.equal(formatPublicCode(0), null);
  assert.equal(formatPublicCode(-3), null);
  assert.equal(formatPublicCode(1.5), null);
  assert.equal(formatPublicCode('abc'), null);
});

// --- Margem e total ---
check('margem unitária = venda - custo', () => {
  assert.equal(marginCents(3990, 1900), 2090);
  assert.equal(marginCents(14900, 0), 14900);
  assert.equal(marginCents(1000, 1500), -500);
});

check('total do pedido = preço unitário × quantidade', () => {
  assert.equal(storeOrderTotalCents(3990, 2), 7980);
  assert.equal(storeOrderTotalCents(2990, 20), 59800);
  assert.equal(storeOrderTotalCents(3490, 1), 3490);
});

// --- Transições de status do fornecedor ---
check('"recebido" só via pagamento, nunca pelo Admin', () => {
  assert.equal(validateSupplierTransition('aguardando_pagamento', 'recebido'), false);
  assert.equal(validateSupplierTransition('aguardando_pagamento', 'recebido', true), true);
});

check('fluxo feliz recebido→repassado→producao→enviado→entregue', () => {
  assert.equal(validateSupplierTransition('recebido', 'repassado'), true);
  assert.equal(validateSupplierTransition('repassado', 'producao'), true);
  assert.equal(validateSupplierTransition('producao', 'enviado'), true);
  assert.equal(validateSupplierTransition('enviado', 'entregue'), true);
});

check('pular etapa é inválido', () => {
  assert.equal(validateSupplierTransition('recebido', 'producao'), false);
  assert.equal(validateSupplierTransition('aguardando_pagamento', 'repassado'), false);
  assert.equal(validateSupplierTransition('producao', 'entregue'), false);
  assert.equal(validateSupplierTransition('enviado', 'recebido'), false);
});

check('cancelado de qualquer status exceto entregue', () => {
  for (const from of ['aguardando_pagamento', 'recebido', 'repassado', 'producao', 'enviado']) {
    assert.equal(validateSupplierTransition(from, 'cancelado'), true, `${from} → cancelado`);
  }
  assert.equal(validateSupplierTransition('entregue', 'cancelado'), false);
  assert.equal(validateSupplierTransition('cancelado', 'recebido'), false);
});

check('mesmo status é no-op válido; status desconhecido é inválido', () => {
  assert.equal(validateSupplierTransition('producao', 'producao'), true);
  assert.equal(validateSupplierTransition('entregue', 'entregue'), true);
  assert.equal(validateSupplierTransition('foo', 'recebido'), false);
  assert.equal(validateSupplierTransition('recebido', 'foo'), false);
});

// --- Endereço de entrega ---
const completeAddress = {
  cep: '17000000', street: 'Rua das Flores', number: '123', complement: 'Sala 2',
  neighborhood: 'Centro', city: 'Bauru', state: 'sp',
};

check('endereço completo normaliza CEP e UF', () => {
  const result = normalizeStoreAddress(completeAddress);
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
  assert.equal(result.address.cep, '17000-000');
  assert.equal(result.address.state, 'SP');
  assert.equal(result.address.street, 'Rua das Flores');
});

check('endereço sem número/cidade é recusado com os campos faltantes', () => {
  const result = normalizeStoreAddress({ ...completeAddress, number: ' ', city: '' });
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes('número'));
  assert.ok(result.missing.includes('cidade'));
});

check('CEP e UF inválidos são recusados', () => {
  assert.equal(normalizeStoreAddress({ ...completeAddress, cep: '123' }).ok, false);
  assert.equal(normalizeStoreAddress({ ...completeAddress, state: 'São Paulo' }).ok, false);
  assert.equal(normalizeStoreAddress(null).ok, false);
});

// --- Validação de produto (Admin) ---
const validProduct = {
  slug: 'cartoes-visita-100', name: 'Cartões de visita (100 un.)', category: 'grafica',
  kind: 'produto', salePriceCents: 3990, costCents: 1900, deliveryDays: 5, sortOrder: 10,
};

check('produto válido passa; inválidos retornam erro pt-BR', () => {
  assert.equal(validateStoreProductFields(validProduct), null);
  assert.match(validateStoreProductFields({ ...validProduct, slug: 'Cartões!' }), /Slug inválido/);
  assert.match(validateStoreProductFields({ ...validProduct, salePriceCents: 0 }), /Preço de venda inválido/);
  assert.match(validateStoreProductFields({ ...validProduct, costCents: -1 }), /Custo inválido/);
  assert.match(validateStoreProductFields({ ...validProduct, category: 'roupas' }), /Categoria inválida/);
  assert.match(validateStoreProductFields({ ...validProduct, kind: 'digital' }), /Tipo inválido/);
});

// --- Serialização: público sem custo, Admin com custo/margem ---
const productRow = {
  id: '00000000-0000-4000-8000-000000000001', slug: 'cartoes-visita-100', name: 'Cartões de visita (100 un.)',
  category: 'grafica', description: 'Sua marca na mão da cliente.', sale_price_cents: 3990, cost_cents: 1900,
  supplier: 'AtualCard', photo_url: '/loja/cartoes.jpg', delivery_days: 5, kind: 'produto',
  recurring: false, badge: 'Produção parceira · entrega discreta', active: true, sort_order: 10,
  created_at: '2026-12-20T00:00:00.000Z', updated_at: '2026-12-20T00:00:00.000Z',
};

check('produto público não expõe custo nem margem', () => {
  const product = serializeStoreProduct(productRow);
  assert.equal(product.salePriceCents, 3990);
  assert.equal(product.photoUrl, '/loja/cartoes.jpg');
  assert.equal(product.deliveryDays, 5);
  assert.equal(product.badge, 'Produção parceira · entrega discreta');
  assert.equal('costCents' in product, false);
  assert.equal('marginCents' in product, false);
  assert.equal('active' in product, false);
});

check('produto do Admin expõe custo, margem e ativo', () => {
  const product = serializeStoreProduct(productRow, { includeCost: true });
  assert.equal(product.costCents, 1900);
  assert.equal(product.marginCents, 2090);
  assert.equal(product.active, true);
});

const supplierOrderRow = {
  id: '00000000-0000-4000-8000-000000000002', public_code: 'LOJA-0007',
  product_slug: 'cartoes-visita-100', product_name_snapshot: 'Cartões de visita (100 un.)',
  photo_url: '/loja/cartoes.jpg', delivery_days: 5, sale_price_cents: 3990, cost_cents: 1900,
  quantity: 3, status: 'producao', payment_status: 'pago', tracking_code: null,
  customer_name: 'Maria', delivery_address: { city: 'Bauru', state: 'SP' }, notes: null,
  status_history: [{ status: 'aguardando_pagamento', at: '2026-12-20T00:00:00.000Z', by: 'cliente' }],
  created_at: '2026-12-20T00:00:00.000Z', updated_at: '2026-12-20T01:00:00.000Z', paid_at: '2026-12-20T00:05:00.000Z',
  supplier: 'AtualCard', supplier_reference: 'AT-123', commercial_order_id: 'ord-1', user_id: 'usr-1',
  customer_profile_name: 'Maria Silva', customer_email: 'maria@exemplo.com',
};

check('pedido do cliente: total calculado, sem custo/margem/dados internos', () => {
  const order = serializeSupplierOrder(supplierOrderRow);
  assert.equal(order.publicCode, 'LOJA-0007');
  assert.equal(order.productSlug, 'cartoes-visita-100');
  assert.equal(order.totalCents, 11970);
  assert.equal(order.statusHistory.length, 1);
  assert.equal('costCents' in order, false);
  assert.equal('marginCents' in order, false);
  assert.equal('supplierReference' in order, false);
  assert.equal('customerEmail' in order, false);
});

check('pedido do Admin: margem total = (venda - custo) × quantidade', () => {
  const order = serializeSupplierOrder(supplierOrderRow, { admin: true });
  assert.equal(order.costCents, 1900);
  assert.equal(order.marginCents, 6270);
  assert.equal(order.customerEmail, 'maria@exemplo.com');
  assert.equal(order.supplierReference, 'AT-123');
});

check('constantes da loja completas', () => {
  assert.deepEqual(STORE_PRODUCT_CATEGORIES, ['grafica', 'personalizados', 'modelos']);
  assert.deepEqual(STORE_PRODUCT_KINDS, ['produto', 'servico']);
  assert.equal(STORE_SUPPLIER_STATUSES.length, 7);
  assert.ok(STORE_SUPPLIER_STATUSES.includes('aguardando_pagamento'));
});

// --- Contrato das rotas em server.js ---
check('rotas da loja registradas e roteadas', () => {
  for (const route of [
    "'/api/store/products'", "'/api/store/product-orders'", "'/api/store/my-orders'",
    "'/api/admin/store/products'", "'/api/admin/store/supplier-orders'",
    "url.pathname.startsWith('/api/store/')", "url.pathname.startsWith('/api/admin/store')",
  ]) {
    assert.ok(serverSrc.includes(route), `rota ausente: ${route}`);
  }
});

check('Admin da loja usa a mesma autorização role=admin das rotas /api/admin/*', () => {
  assert.ok(serverSrc.includes("sessionProfile?.role !== 'admin'"));
  assert.ok(serverSrc.includes("const isAdminRoute = url.pathname.startsWith('/api/admin/')"));
});

check('listagem pública não seleciona custo', () => {
  const publicList = extract(serverSrc, "if (url.pathname === '/api/store/products' && req.method === 'GET')", 'const storeProductMatch');
  assert.equal(publicList.includes('cost_cents'), false);
  assert.ok(publicList.includes('active = TRUE'));
});

check('criação de pedido exige login e e-mail verificado', () => {
  const createOrder = extract(serverSrc, "if (url.pathname === '/api/store/product-orders' && req.method === 'POST')", "if (url.pathname === '/api/store/my-orders'");
  assert.ok(createOrder.includes('requireVerifiedEmail(res, sessionProfile)'));
  assert.ok(createOrder.includes("product.kind !== 'produto'"));
  assert.ok(createOrder.includes('quantity > 20'));
});

check('pedido cria commercial_orders partner_product + supplier_orders com snapshots', () => {
  const createOrder = extract(serverSrc, "if (url.pathname === '/api/store/product-orders' && req.method === 'POST')", "if (url.pathname === '/api/store/my-orders'");
  assert.ok(createOrder.includes("'partner_product'"));
  assert.ok(createOrder.includes("'payment_pending'"));
  assert.ok(createOrder.includes('INSERT INTO public.supplier_orders'));
  assert.ok(createOrder.includes("'aguardando_pagamento','aguardando'"));
  assert.ok(createOrder.includes('Number(product.cost_cents || 0)'));
});

check('preferência MP: external_reference order:<id>, webhook e retorno meus-servicos', () => {
  const createOrder = extract(serverSrc, "if (url.pathname === '/api/store/product-orders' && req.method === 'POST')", "if (url.pathname === '/api/store/my-orders'");
  assert.ok(createOrder.includes('external_reference: `order:${commercialOrderId}`'));
  assert.ok(createOrder.includes('notification_url: `${baseUrl}/api/commerce/webhook`'));
  assert.ok(createOrder.includes('/painel/meus-servicos?pedido=${supplierOrderId}'));
  assert.ok(createOrder.includes("auto_return: 'approved'"));
  assert.ok(createOrder.includes('pickCheckoutUrl(providerData, mpConfig.sandbox)'));
});

check('MP não configurado → 503; preferência falhou → pedido cancelado e 502', () => {
  const createOrder = extract(serverSrc, "if (url.pathname === '/api/store/product-orders' && req.method === 'POST')", "if (url.pathname === '/api/store/my-orders'");
  assert.ok(createOrder.includes('json(res, 503, { error: mpConfig.configError })'));
  assert.ok(createOrder.includes("payment_status = 'falhou', status = 'cancelado'"));
  assert.ok(createOrder.includes("SET status = 'failed'"));
  assert.ok(createOrder.includes('json(res, 502,'));
  assert.ok(createOrder.includes('json(res, 201,'));
});

check('PATCH do Admin valida transição e registra histórico by=admin', () => {
  const adminPatch = extract(serverSrc, 'const adminSupplierOrderMatch', "if (url.pathname === '/api/commerce/webhook'");
  assert.ok(adminPatch.includes('validateSupplierTransition(current.status, nextStatus)'));
  assert.ok(adminPatch.includes("by: 'admin'"));
  assert.ok(adminPatch.includes('só é aplicado após a confirmação do pagamento'));
});

check('ensureStoreSchema aplica a migração 0036 nas rotas da loja', () => {
  assert.ok(serverSrc.includes("async function ensureStoreSchema(client)"));
  assert.ok(serverSrc.includes("'0036_loja_parceiros.sql'"));
  assert.ok(serverSrc.includes('if (isStoreRoute) await ensureStoreSchema(client);'));
});

// --- Branch do webhook em processOrderPayment ---
check('webhook: partner_product confirma fornecedor sem criar engagement', () => {
  const branchIdx = serverSrc.indexOf("if (order.item_type === 'partner_product')");
  const engagementIdx = serverSrc.indexOf('INSERT INTO public.service_engagements');
  assert.ok(branchIdx > 0, 'branch partner_product ausente');
  assert.ok(engagementIdx > branchIdx, 'branch deve vir antes do bloco de engagement');
  const branch = serverSrc.slice(branchIdx, engagementIdx);
  assert.ok(branch.includes("payment_status = 'pago', status = 'recebido'"));
  assert.ok(branch.includes("by: 'pagamento'"));
  assert.ok(branch.includes("payment_status = 'falhou'"));
  assert.ok(branch.includes('paid_at = COALESCE(paid_at, NOW())'));
  assert.equal(branch.includes('service_engagements'), false);
});

// --- Migração 0036 ---
check('migração cria tabelas, sequência e constraints da loja', () => {
  for (const fragment of [
    'CREATE TABLE IF NOT EXISTS public.partner_products',
    'CREATE TABLE IF NOT EXISTS public.supplier_orders',
    'CREATE SEQUENCE IF NOT EXISTS public.supplier_orders_public_code_seq',
    "'LOJA-' || lpad(nextval('public.supplier_orders_public_code_seq')::text, 4, '0')",
    "CHECK (category IN ('grafica', 'personalizados', 'modelos'))",
    "CHECK (kind IN ('produto', 'servico'))",
    "'aguardando_pagamento', 'recebido', 'repassado', 'producao', 'enviado', 'entregue', 'cancelado'",
    "CHECK (payment_status IN ('aguardando', 'pago', 'falhou'))",
    'status_history JSONB NOT NULL DEFAULT',
    'REFERENCES public.commercial_orders(id)',
    'REFERENCES public.partner_products(id)',
    'REFERENCES public.profiles(id)',
  ]) {
    assert.ok(migrationSrc.includes(fragment), `fragmento ausente na migração: ${fragment}`);
  }
});

check('migração aceita item_type partner_product de forma idempotente', () => {
  assert.ok(migrationSrc.includes("CHECK (item_type IN ('service', 'plan', 'partner_product'))"));
  assert.ok(migrationSrc.includes('pg_get_constraintdef(oid) ILIKE'));
  assert.ok(migrationSrc.includes('commercial_orders_item_type_check'));
});

check('seed idempotente com os 8 produtos, preços e fotos /loja/*.jpg', () => {
  assert.ok(migrationSrc.includes('ON CONFLICT (slug) DO NOTHING'));
  const seeds = [
    ['cartoes-visita-100', 3990, 1900, '/loja/cartoes.jpg'],
    ['panfletos-500', 8990, 2900, '/loja/panfletos.jpg'],
    ['banner-lona', 7990, 4500, '/loja/banner.jpg'],
    ['uniforme-salao', 5990, 3200, '/loja/uniforme.jpg'],
    ['caneca-personalizada', 3490, 1500, '/loja/caneca.jpg'],
    ['ecobag-personalizada', 2990, 1200, '/loja/ecobag.jpg'],
    ['modelo-premium-salao', 14900, 0, '/loja/premium.jpg'],
    ['modelo-premium-barbearia', 14900, 0, '/loja/premium.jpg'],
  ];
  for (const [slug, sale, cost, photo] of seeds) {
    const line = migrationSrc.split('\n').find((l) => l.includes(`('${slug}'`));
    assert.ok(line, `seed ausente: ${slug}`);
    assert.ok(line.includes(`, ${sale}, ${cost},`), `preços do seed ${slug}`);
    assert.ok(line.includes(`'${photo}'`), `foto do seed ${slug}`);
  }
  assert.ok(migrationSrc.includes("'Produção parceira · entrega discreta'"));
  assert.ok(migrationSrc.includes("'servico', TRUE"));
});

console.log(`\n${passed} testes passaram.`);
