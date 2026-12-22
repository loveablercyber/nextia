// Mock mínimo da API do Mercado Pago para o staging da Nextia (sem dinheiro real).
const http = require('http');
const prefs = new Map(); const payments = new Map(); const preapprovals = new Map(); const authorizedPayments = new Map();
let seq = 0;
const fee = (amt) => Math.round(amt * 0.0499 * 100) / 100;
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(b); }
function body(req) { return new Promise((resolve) => { let d = ''; req.on('data', (c) => d += c); req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } }); }); }
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://mock');
  const p = u.pathname;
  if (p === '/health') return send(res, 200, { ok: true });
  if (p === '/checkout/preferences' && req.method === 'POST') {
    const b = await body(req); const id = `pref-${Date.now()}-${++seq}`;
    const total = (b.items || []).reduce((s, i) => s + Number(i.unit_price || 0) * Number(i.quantity || 1), 0);
    prefs.set(id, { external_reference: b.external_reference, total });
    return send(res, 201, { id, init_point: `http://mock/checkout/${id}`, sandbox_init_point: `http://mock/checkout/${id}` });
  }
  if (p === '/mock/pay' && req.method === 'POST') {
    const b = await body(req); const pref = prefs.get(b.preference_id);
    if (!pref) return send(res, 404, { message: 'preference not found' });
    const id = `pay-${Date.now()}-${++seq}`;
    const payment = { id, status: 'approved', status_detail: 'accredited', external_reference: pref.external_reference, transaction_amount: pref.total, currency_id: 'BRL', fee_details: [{ type: 'mercadopago_fee', amount: fee(pref.total) }], date_approved: new Date().toISOString(), payer: { email: 'comprador@teste.dev' } };
    payments.set(id, payment); return send(res, 201, payment);
  }
  if (p === '/mock/pay-subscription' && req.method === 'POST') {
    const b = await body(req); const id = `pay-${Date.now()}-${++seq}`;
    const payment = { id, status: b.status || 'approved', status_detail: 'accredited', external_reference: b.external_reference, transaction_amount: Number(b.amount), currency_id: 'BRL', fee_details: [{ type: 'mercadopago_fee', amount: fee(Number(b.amount)) }], date_approved: new Date().toISOString() };
    payments.set(id, payment);
    // Espelha o MP real: cobrança recorrente gera um authorized_payment
    // ligado ao preapproval, apontando para o payment_id.
    const authorizedId = `authpay-${Date.now()}-${++seq}`;
    const preapprovalId = b.preapproval_id || [...preapprovals.values()].find((pre) => pre.external_reference === b.external_reference)?.id || null;
    const authorized = { id: authorizedId, preapproval_id: preapprovalId, payment_id: id, external_reference: b.external_reference, status: payment.status === 'approved' ? 'processed' : 'rejected', transaction_amount: Number(b.amount), currency_id: 'BRL', date_created: new Date().toISOString() };
    authorizedPayments.set(authorizedId, authorized);
    return send(res, 201, { ...payment, authorized_payment_id: authorizedId, preapproval_id: preapprovalId });
  }
  if (p === '/authorized_payments/search' && req.method === 'GET') {
    const preId = u.searchParams.get('preapproval_id') || '';
    return send(res, 200, { results: [...authorizedPayments.values()].filter((x) => !preId || x.preapproval_id === preId) });
  }
  const authPayMatch = p.match(/^\/authorized_payments\/([^/]+)$/);
  if (authPayMatch && req.method === 'GET') { const auth = authorizedPayments.get(authPayMatch[1]); return auth ? send(res, 200, auth) : send(res, 404, { message: 'authorized payment not found' }); }
  if (p === '/v1/payments/search' && req.method === 'GET') {
    const ref = u.searchParams.get('external_reference') || '';
    return send(res, 200, { results: [...payments.values()].filter((x) => x.external_reference === ref) });
  }
  const payMatch = p.match(/^\/v1\/payments\/([^/]+)$/);
  if (payMatch && req.method === 'GET') { const pay = payments.get(payMatch[1]); return pay ? send(res, 200, pay) : send(res, 404, { message: 'payment not found' }); }
  const refundMatch = p.match(/^\/v1\/payments\/([^/]+)\/refunds$/);
  if (refundMatch && req.method === 'POST') {
    const pay = payments.get(refundMatch[1]); if (!pay) return send(res, 404, { message: 'payment not found' });
    pay.status = 'refunded'; return send(res, 201, { id: `ref-${Date.now()}-${++seq}`, status: 'approved' });
  }
  if (p === '/preapproval' && req.method === 'POST') {
    const b = await body(req); const id = `pre-${Date.now()}-${++seq}`;
    const pre = { id, status: 'pending', external_reference: b.external_reference, reason: b.reason, auto_recurring: b.auto_recurring, payer_email: b.payer_email, next_payment_date: null, init_point: `http://mock/preapproval/${id}`, sandbox_init_point: `http://mock/preapproval/${id}` };
    preapprovals.set(id, pre); return send(res, 201, pre);
  }
  if (p === '/mock/authorize' && req.method === 'POST') {
    const b = await body(req); const pre = preapprovals.get(b.preapproval_id);
    if (!pre) return send(res, 404, { message: 'preapproval not found' });
    pre.status = 'authorized'; pre.next_payment_date = new Date(Date.now() + 30 * 864e5).toISOString();
    return send(res, 200, pre);
  }
  if (p === '/mock/chargeback' && req.method === 'POST') {
    const b = await body(req); const pay = payments.get(b.payment_id);
    if (!pay) return send(res, 404, { message: 'payment not found' });
    pay.status = 'charged_back'; return send(res, 200, pay);
  }
  if (p === '/mock/reapprove' && req.method === 'POST') {
    const b = await body(req); const pay = payments.get(b.payment_id);
    if (!pay) return send(res, 404, { message: 'payment not found' });
    pay.status = 'approved'; return send(res, 200, pay);
  }
  if (p === '/mock/refund-external' && req.method === 'POST') {
    const b = await body(req); const pay = payments.get(b.payment_id);
    if (!pay) return send(res, 404, { message: 'payment not found' });
    pay.status = 'refunded'; return send(res, 200, pay);
  }
  const preMatch = p.match(/^\/preapproval\/([^/]+)$/);
  if (preMatch && req.method === 'GET') { const pre = preapprovals.get(preMatch[1]); return pre ? send(res, 200, pre) : send(res, 404, { message: 'preapproval not found' }); }
  if (preMatch && req.method === 'PUT') { const b = await body(req); const pre = preapprovals.get(preMatch[1]); if (!pre) return send(res, 404, { message: 'preapproval not found' }); if (b.status) pre.status = b.status; if (b.auto_recurring) pre.auto_recurring = { ...pre.auto_recurring, ...b.auto_recurring }; return send(res, 200, pre); }
  return send(res, 404, { message: 'mock: rota nao encontrada', path: p });
});
server.listen(8080, () => console.log('mp-mock ouvindo em 8080'));
