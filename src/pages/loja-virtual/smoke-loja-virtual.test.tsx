// @vitest-environment jsdom
// Teste de fumaça da Loja Virtual: renderiza todas as páginas com a API
// simulada (e fallbacks locais) e exercita os fluxos principais.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

afterEach(() => cleanup());
import LojaVirtualHomePage from './LojaVirtualHomePage';
import StorefrontPage from './StorefrontPage';
import StoreProductPage from './StoreProductPage';
import CartCheckoutPage from './CartCheckoutPage';
import CustomerAreaPage from './CustomerAreaPage';
import OwnerPanelPage from './OwnerPanelPage';
import AdminLojaVirtualPage from '../admin/AdminLojaVirtualPage';
import { FALLBACK_EXAMPLE_STORE } from '../../hooks/useVirtualStore';

vi.mock('../../components/store/StoreShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'ana@exemplo.com', name: 'Ana', company: '', phone: '', avatarInitials: 'A', role: 'client', createdAt: '' },
    loading: false,
    error: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
  }),
}));

function jsonResponse(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

const MY_STORE = {
  slug: 'loja-da-ana',
  name: 'Loja da Ana',
  businessType: 'moda-vestuario',
  templateSlug: 'moda-boutique',
  logoUrl: '',
  colors: { primary: '#7C2D4E', secondary: '#C98A9B', accent: '#D4A853', background: '#FDF7F5', surface: '#FFFFFF', text: '#2B1A20' },
  description: 'Moda para o dia a dia',
  deliveryConfig: { deliveryFeeCents: 1200, freeAboveCents: 19900, pickupEnabled: true, hours: 'Seg a Sáb 9h-18h' },
  status: 'active',
  pixKey: 'ana@exemplo.com',
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url);
    const method = init?.method || 'GET';
    if (path.startsWith('/api/loja-virtual/my-store/products')) return jsonResponse({ products: [{ id: 'p1', name: 'Vestido Midi', slug: 'vestido-midi', priceCents: 18990, costCents: 9000, stock: 5, categoryId: 'c1', active: true, variations: [] }] });
    if (path.startsWith('/api/loja-virtual/my-store/categories')) return jsonResponse({ categories: [{ id: 'c1', name: 'Vestidos', slug: 'vestidos' }] });
    if (path.startsWith('/api/loja-virtual/my-store/orders')) return jsonResponse({ orders: [{ id: 'o1', publicCode: 'LV-1001', customerName: 'Maria', items: [{ name: 'Vestido Midi', qty: 1, priceCents: 18990 }], totalCents: 20190, status: 'recebido', paymentStatus: 'paid', createdAt: '2026-12-20T10:00:00Z' }] });
    if (path.startsWith('/api/loja-virtual/my-store/reports')) return jsonResponse({ salesCents: 500000, ordersCount: 25, avgTicketCents: 20000, customersCount: 18, topProducts: [{ name: 'Vestido Midi', qty: 10, revenueCents: 189900 }], series: [{ date: '2026-12-19', salesCents: 100000, orders: 5 }, { date: '2026-12-20', salesCents: 150000, orders: 7 }] });
    if (path.startsWith('/api/loja-virtual/my-store/wallet')) return jsonResponse({ balances: { availableCents: 80000, pendingCents: 20000, reservedCents: 0, withdrawableCents: 80000 }, entries: [{ id: 'e1', type: 'sale', amountCents: 18990, status: 'released', description: 'Pedido LV-1001', createdAt: '2026-12-20T10:00:00Z' }], withdrawals: [] });
    if (path.startsWith('/api/loja-virtual/my-store/addons')) {
      if (method === 'PUT') return jsonResponse({ addon: { addonCode: 'coupons', enabled: true } });
      return jsonResponse({ addons: [{ addonCode: 'coupons', enabled: true, config: {} }] });
    }
    if (path.startsWith('/api/loja-virtual/my-store/coupons')) return jsonResponse({ coupons: [{ id: 'cp1', code: 'BEMVINDO10', discountType: 'percent', valuePercent: 10, active: true }] });
    if (path.startsWith('/api/loja-virtual/my-store/withdrawals')) return jsonResponse({ withdrawal: { id: 'w1' } }, 201);
    if (path === '/api/loja-virtual/my-store') return jsonResponse({ store: MY_STORE });
    if (path.startsWith('/api/loja-virtual/my-orders')) return jsonResponse({ orders: [{ id: 'o9', publicCode: 'LV-2001', storeName: 'Ateliê Aurora Moda', storeSlug: 'loja-exemplo-moda', items: [{ name: 'Vestido Midi Floral', qty: 1, totalCents: 18990 }], totalCents: 20190, status: 'separando', paymentStatus: 'paid', trackingCode: '', statusHistory: [{ status: 'recebido', createdAt: '2026-12-20T09:00:00Z' }], createdAt: '2026-12-20T09:00:00Z' }] });
    if (path.startsWith('/api/loja-virtual/my-addresses')) return jsonResponse({ addresses: [] });
    if (path.startsWith('/api/loja-virtual/my-favorites')) return jsonResponse({ favorites: [] });
    if (path.startsWith('/api/loja-virtual/orders')) return jsonResponse({ orderId: 'o10', publicCode: 'LV-3001', checkoutUrl: 'https://mp.exemplo/checkout', totalCents: 20190 }, 201);
    if (path.startsWith('/api/loja-virtual/my-cart')) return jsonResponse(method === 'POST' ? { saved: true } : { cart: null });
    if (path.includes('/quote')) return jsonResponse({ subtotalCents: 37980, discountCents: 0, deliveryFeeCents: 0, totalCents: 37980, freeAboveCents: 19900 });
    if (path.startsWith('/api/loja-virtual/stores/loja-exemplo-moda/products/')) {
      const slug = path.split('/').pop();
      const product = FALLBACK_EXAMPLE_STORE.products.find((entry) => entry.slug === slug);
      return product ? jsonResponse({ product }) : jsonResponse({ error: 'Produto não encontrado' }, 404);
    }
    if (path.startsWith('/api/loja-virtual/stores/loja-exemplo-moda')) {
      return jsonResponse({
        ...FALLBACK_EXAMPLE_STORE,
        store: { ...FALLBACK_EXAMPLE_STORE.store, isDemo: true },
        addons: { couponsEnabled: true, freeAboveCents: 19900 },
      });
    }
    if (path.startsWith('/api/loja-virtual/stores/loja-da-ana')) {
      return jsonResponse({
        store: MY_STORE,
        categories: [{ id: 'c1', name: 'Vestidos', slug: 'vestidos' }],
        products: [{ id: 'p1', name: 'Vestido Midi', slug: 'vestido-midi', priceCents: 18990, stock: 5, categoryId: 'c1', active: true, variations: [] }],
        addons: { couponsEnabled: true, freeAboveCents: 19900 },
      });
    }
    if (path.startsWith('/api/admin/loja-virtual/settings')) return jsonResponse({ settings: { defaultFeePercent: 10, minFeeCents: 199, releaseDays: 14 } });
    if (path.startsWith('/api/admin/loja-virtual/fee-rules')) return jsonResponse({ rules: [] });
    if (path.startsWith('/api/admin/loja-virtual/withdrawals')) return jsonResponse({ withdrawals: [{ id: 'w9', storeName: 'Loja da Ana', amountCents: 50000, status: 'pending', pixKey: 'ana@exemplo.com', requestedAt: '2026-12-20T08:00:00Z' }] });
    if (path.startsWith('/api/admin/loja-virtual/reports')) return jsonResponse({ gmvCents: 1000000, feesCents: 100000, ordersCount: 50, byStore: [{ storeName: 'Loja da Ana', storeSlug: 'loja-da-ana', gmvCents: 1000000, feesCents: 100000, orders: 50 }], byType: [{ businessType: 'moda-vestuario', gmvCents: 1000000, feesCents: 100000, orders: 50 }] });
    if (path.startsWith('/api/admin/loja-virtual/types')) return jsonResponse({ types: [] });
    if (path.startsWith('/api/admin/loja-virtual/templates')) return jsonResponse({ templates: [] });
    throw new Error('offline');
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('Loja Virtual — fumaça', () => {
  it('home: tipos, modelos com prévia e loja de exemplo', async () => {
    render(
      <MemoryRouter initialEntries={['/loja-virtual']}>
        <LojaVirtualHomePage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Moda & Vestuário')).toBeTruthy();
    expect(await screen.findByText('Boutique Elegante')).toBeTruthy();
    expect(screen.getAllByText('Criar minha loja com este modelo').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ver loja de exemplo').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText('Criar minha loja com este modelo')[0]);
    expect(await screen.findByText('3. Dê nome à sua loja')).toBeTruthy();
  });

  it('vitrine da loja de exemplo: produtos, busca e carrinho rápido', async () => {
    render(
      <MemoryRouter initialEntries={['/loja-virtual/loja-exemplo-moda']}>
        <Routes>
          <Route path="/loja-virtual/:storeSlug" element={<StorefrontPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Ateliê Aurora Moda')).toBeTruthy();
    expect(screen.getByText('Vestido Midi Floral')).toBeTruthy();
    expect(screen.getByText('Produto esgotado')).toBeTruthy();
    fireEvent.click(screen.getByText('Adicionar'));
    await waitFor(() => expect(screen.getByText(/foi para o carrinho/)).toBeTruthy());
    expect(window.localStorage.getItem('lv-cart-loja-exemplo-moda')).toContain('brinco');
  });

  it('produto: variação com delta, estoque e adicionar', async () => {
    render(
      <MemoryRouter initialEntries={['/loja-virtual/loja-exemplo-moda/produto/vestido-midi-floral']}>
        <Routes>
          <Route path="/loja-virtual/:storeSlug/produto/:productSlug" element={<StoreProductPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Vestido Midi Floral')).toBeTruthy();
    fireEvent.click(screen.getByText('Adicionar ao carrinho'));
    expect(await screen.findByText(/Escolha tamanho e cor/)).toBeTruthy();
    fireEvent.click(screen.getByText('M'));
    fireEvent.click(screen.getByText('Rosa floral'));
    fireEvent.click(screen.getByText('Adicionar ao carrinho'));
    expect(await screen.findByText(/foi para o carrinho/)).toBeTruthy();
  });

  it('carrinho: totais, frete grátis e finalizar chama a API', async () => {
    window.localStorage.setItem(
      'lv-cart-loja-da-ana',
      JSON.stringify([{ productId: 'p1', productSlug: 'vestido-midi', name: 'Vestido Midi', priceCents: 18990, qty: 2, stock: 5 }]),
    );
    render(
      <MemoryRouter initialEntries={['/loja-virtual/loja-da-ana/carrinho']}>
        <Routes>
          <Route path="/loja-virtual/:storeSlug/carrinho" element={<CartCheckoutPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Seu carrinho')).toBeTruthy();
    expect(screen.getByText(/Você ganhou frete grátis/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rua / avenida *'), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText('Número *'), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('Cidade *'), { target: { value: 'Bauru' } });
    fireEvent.change(screen.getByLabelText('Estado (UF) *'), { target: { value: 'SP' } });
    fireEvent.click(screen.getByText('Finalizar e pagar'));
    await waitFor(() => expect(window.localStorage.getItem('lv-cart-loja-da-ana')).toBe('[]'));
  });

  it('área do cliente: pedido com rastreio e cancelar inline', async () => {
    render(
      <MemoryRouter initialEntries={['/loja-virtual/pedidos']}>
        <CustomerAreaPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Pedido LV-2001/)).toBeTruthy();
    expect(screen.getByText('Separando')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancelar pedido'));
    expect(await screen.findByText(/Cancelar o pedido LV-2001/)).toBeTruthy();
  });

  it('painel do dono: produtos, pedidos, relatórios, carteira, add-ons', async () => {
    render(
      <MemoryRouter initialEntries={['/painel/minha-loja']}>
        <OwnerPanelPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Loja da Ana')).toBeTruthy();
    expect(await screen.findByText('Vestido Midi')).toBeTruthy();
    fireEvent.click(screen.getByText('Pedidos'));
    expect(await screen.findByText(/Pedido LV-1001/)).toBeTruthy();
    fireEvent.click(screen.getByText('Relatórios'));
    expect(await screen.findByText('Produtos mais vendidos')).toBeTruthy();
    fireEvent.click(screen.getByText('Carteira'));
    expect(await screen.findByText('Pode sacar agora')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Valor do saque em reais'), { target: { value: '999,00' } });
    fireEvent.click(screen.getByText('Solicitar saque'));
    expect(await screen.findByText(/passa do seu saldo/)).toBeTruthy();
    fireEvent.click(screen.getByText('Add-ons'));
    expect(await screen.findByText('BEMVINDO10', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.click(screen.getByText('Configurações'));
    expect(await screen.findByText('Modelo e cores da vitrine')).toBeTruthy();
  });

  it('admin: taxas, saques, relatórios e catálogo', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/loja-virtual']}>
        <AdminLojaVirtualPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Taxa padrão da plataforma')).toBeTruthy();
    fireEvent.click(screen.getByText('Saques Pix'));
    expect(await screen.findByText(/Loja da Ana/)).toBeTruthy();
    fireEvent.click(screen.getByText('Relatórios GMV'));
    expect(await screen.findByText('GMV (vendas das lojas)')).toBeTruthy();
    fireEvent.click(screen.getByText('Tipos e modelos'));
    expect(await screen.findByText('Tipos de loja', {}, { timeout: 5000 })).toBeTruthy();
  });
});
