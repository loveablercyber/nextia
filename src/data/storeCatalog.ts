// Catálogo de serviços digitais da loja Nextia.
//
// Fontes de preço (nunca divergir):
// - salao-agendamento: oferta do nicho salões documentada em src/data/segments.ts
//   (segments.saloes.heroSubtitle / solutions[0].badge): R$ 49/mês + R$ 197 de ativação.
// - bio-agendamento: src/data/nextiaBio.ts (annualMonthlyPrice: 49).
// - site-start / site-pro / site-business: valores resolvidos em runtime via
//   useCommercialPlans() (src/hooks/useCommercialPlans.ts), que lê /api/catalog/plans
//   com fallback para src/data/plans.ts. Aqui guardamos apenas o planId.
// - google-meu-negocio (R$ 149,90) e logo-profissional (R$ 99,90): preços únicos
//   definidos para a loja; contratação pelo fluxo real existente (/painel/contratar,
//   que renderiza o QuotePage/QuoteWizard dentro do painel; sem login, /login com retorno).
// - TechCare: removido da vitrine em 20/12/2026 (sem serviço físico).

export type StoreItemKind = 'servico' | 'produto';

/**
 * Tipo de fluxo de cada item da vitrine (correção 20/12/2026 — o Antonio
 * não entendeu a "demonstração" no serviço de logomarca):
 * - 'site-demo': serviços de site/página — demonstração navegável grátis
 *   por 7 dias + "Ativar agora".
 * - 'one-off-preview': serviços únicos (logo, Google Meu Negócio) — sem
 *   demonstração de site; cada um tem prévia própria (conceitos da logo
 *   com marca d'água / cartão do negócio no Google) antes do pagamento.
 * - 'product-configurator': produtos físicos parceiros com configurador.
 * Modelos premium têm fluxo próprio (compra em dois modos) e não usam demo.
 */
export type StoreServiceFlow = 'site-demo' | 'one-off-preview' | 'product-configurator' | 'own-service';

export function storeItemFlow(item: StoreItem): StoreServiceFlow {
  if (item.serviceFlow) return item.serviceFlow;
  if (item.kind === 'produto') return 'product-configurator';
  return item.trialHref ? 'site-demo' : 'one-off-preview';
}

export interface StoreItem {
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  category: string;
  kind: StoreItemKind;
  photoUrl: string;
  /** Nome do ícone lucide usado no selo do card/detalhe. */
  icon: 'calendar' | 'link' | 'globe' | 'map-pin' | 'pen-tool' | 'wrench' | 'printer' | 'shirt' | 'layout' | 'package'
    | 'share-2' | 'clapperboard' | 'layout-grid' | 'youtube' | 'message-circle' | 'bot' | 'megaphone'
    | 'list' | 'qr-code' | 'palette' | 'star' | 'search' | 'rocket' | 'shopping-bag' | 'gauge' | 'bell-ring' | 'calculator';
  /** Texto de preço já formatado (serviços digitais). Produtos parceiros usam priceCents. */
  priceLabel?: string;
  /** Detalhe do preço (ex.: "+ R$ 197 de ativação"). */
  priceDetail?: string;
  /** Preço em centavos (produtos parceiros vindos da API). */
  priceCents?: number;
  /** Para planos de site: preço resolvido via useCommercialPlans(). */
  planId?: string;
  badge?: string;
  benefits: string[];
  /** CTA principal de ativação (serviços). */
  activateHref?: string;
  /** CTA de teste grátis (serviços com demo). */
  trialHref?: string;
  /** Link secundário de detalhes dentro da loja. */
  detailsHref?: string;
  /** Mostra o case CarolSol no detalhe (só flagship). */
  showCarolSolCase?: boolean;
  /** Prazo de entrega em dias (produtos parceiros). */
  deliveryDays?: number;
  productionDays?: number;
  /** Entrega calculada pelo CEP (flag neutra do servidor; sem nome de fornecedor). */
  deliveryByCep?: boolean;
  /** Dias para troca por defeito de fabricação (null = não se aplica). */
  defectExchangeDays?: number | null;
  /** Modelo premium (flag neutra; a fonte é identificação interna do Admin). */
  isPremiumModel?: boolean;
  supplier?: string;
  /** Fonte do modelo premium (templatemonster/codecanyon/themeforest). */
  source?: string | null;
  segment?: string | null;
  installFeeCents?: number;
  installFeePercent?: number;
  premiumPrices?: { licenseSaleCents: number; installFeeCents: number; withInstallCents: number };
  /** Avaliação média dos pedidos entregues (G4). */
  avgRating?: number | null;
  ratings?: number;
  reviews?: { rating: number; comment?: string | null; ratedAt?: string | null }[];
  recurring?: boolean;
  sortOrder?: number;
  /** Tipo de fluxo da página (site com demo × serviço único × produto). */
  serviceFlow?: StoreServiceFlow;
  /** Modo de preço do configurador (produtos parceiros configuráveis). */
  pricingMode?: StorePricingMode;
  /** Quantidade base incluída no preço (per_unit/per_m2). */
  baseQuantity?: number;
  /** Grupos de opções do configurador (produtos parceiros). */
  optionGroups?: StoreOptionGroup[];
  /** Preços exatos por combinação da matriz (produtos AtualCard): chave 'dim|qtd'. */
  matrixPrices?: Record<string, number> | null;
  /** Grupos que formam a dimensão da matriz (ex.: ['tamanho','papel']). */
  matrixDimGroupKeys?: string[];
  /** Grupo de quantidade da matriz (ex.: 'quantidade'). */
  matrixQuantityGroupKey?: string | null;
  /** Serviço próprio estilo Fiverr (entregue pela equipe Nextia). */
  ownService?: import('./ownServices').OwnServiceData;
}

export const STORE_CATEGORIES = [
  'Tudo',
  'Salão',
  'Sites',
  'Modelos Premium',
  'Redes Sociais',
  'WhatsApp',
  'Design & Marca',
  'Google & Avaliações',
  'IA & Automação',
  'Gestão & Organização',
  'Gráfica',
  'Personalizados',
  'Modelos',
] as const;

export const API_CATEGORY_LABELS: Record<string, string> = {
  grafica: 'Gráfica',
  personalizados: 'Personalizados',
  modelos: 'Modelos Premium',
  'redes-sociais': 'Redes Sociais',
  whatsapp: 'WhatsApp',
  'design-marca': 'Design & Marca',
  'google-avaliacoes': 'Google & Avaliações',
  'sites-vendas': 'Sites',
  'ia-automacao': 'IA & Automação',
  'gestao-organizacao': 'Gestão & Organização',
};

export const digitalServices: StoreItem[] = [
  {
    slug: 'salao-agendamento',
    serviceFlow: 'site-demo',
    name: 'Site de salão que agenda sozinho',
    shortDescription: 'Seus clientes marcam sozinhos, 24h por dia.',
    description:
      'Um site profissional para o seu salão, com sistema de agendamento inteligente, fácil de usar e com design moderno. Atraia mais clientes e organize sua agenda sem esforço: a cliente escolhe serviço, profissional, data e horário direto no site, com confirmação imediata e lembrete no WhatsApp.',
    category: 'Salão',
    kind: 'servico',
    photoUrl: '/loja/hero.jpg',
    icon: 'calendar',
    // Oferta do nicho salões — fonte: src/data/segments.ts (saloes).
    priceLabel: 'R$ 49,00/mês',
    priceDetail: '+ R$ 197 de ativação',
    badge: 'Pronto em minutos · demo 7 dias',
    benefits: [
      'Agenda online 24h, sem precisar atender telefone',
      'Lembretes automáticos por WhatsApp e e-mail',
      'Gerencie seus clientes de forma simples',
      'Mais tempo para você cuidar do seu negócio',
      'Serviços e preços sempre visíveis para a cliente',
      'Opção de sinal via Pix para reduzir faltas',
    ],
    activateHref: '/loja/testar?modo=contratar&servico=salao-agendamento&segmento=saloes&plano=salao',
    trialHref: '/loja/testar?servico=salao-agendamento&segmento=saloes&plano=salao',
    showCarolSolCase: true,
    recurring: true,
    sortOrder: 1,
  },
  {
    slug: 'bio-agendamento',
    serviceFlow: 'site-demo',
    name: 'Bio: link de agendamento',
    shortDescription: 'Um link na bio do Instagram que agenda por você.',
    description:
      'A Nextia Bio transforma o link da sua bio em uma página completa: serviços, preços, galeria e botão de agendamento direto para o seu WhatsApp ou agenda online. Ideal para quem vive do Instagram e quer receber pedidos de horário sem trocar mil mensagens.',
    category: 'Sites',
    kind: 'servico',
    photoUrl: '/loja/celular.jpg',
    icon: 'link',
    // Fonte: src/data/nextiaBio.ts (annualMonthlyPrice: 49).
    priceLabel: 'R$ 49/mês',
    priceDetail: 'no plano anual',
    badge: 'Pronto em minutos',
    benefits: [
      'Link de agendamento direto na bio do Instagram',
      'Serviços, preços e galeria em uma página só',
      'Botão de WhatsApp sempre visível',
      'Sem precisar de site completo para começar',
    ],
    activateHref: '/loja/testar?modo=contratar&servico=bio-agendamento&plano=start',
    trialHref: '/loja/testar?servico=bio-agendamento&plano=start',
    recurring: true,
    sortOrder: 2,
  },
  {
    slug: 'site-start',
    serviceFlow: 'site-demo',
    name: 'Site Start',
    shortDescription: 'Site profissional completo para sair do zero.',
    description:
      'Site profissional com até 5 seções, hospedagem e SSL incluídos, formulário de contato e botão de WhatsApp. A base certa para o seu negócio aparecer no Google com presença profissional.',
    category: 'Sites',
    kind: 'servico',
    photoUrl: '/loja/itens/site-start.jpg',
    icon: 'globe',
    planId: 'start',
    badge: 'Demo grátis 7 dias',
    benefits: [
      'Site profissional completo e responsivo',
      'Hospedagem e SSL incluídos',
      'Formulário de contato e botão de WhatsApp',
      'Teste grátis por 7 dias antes de contratar',
    ],
    activateHref: '/loja/testar?modo=contratar&servico=site-start&plano=start',
    trialHref: '/loja/testar?servico=site-start&plano=start',
    recurring: true,
    sortOrder: 3,
  },
  {
    slug: 'site-pro',
    serviceFlow: 'site-demo',
    name: 'Site Pro',
    shortDescription: 'Mais páginas, SEO e visibilidade para crescer.',
    description:
      'Tudo do Start, com mais páginas e seções, SEO básico configurado, integração com redes sociais, Google Analytics e domínio gratuito no 1º ano. Para empresas que precisam de mais estrutura e visibilidade.',
    category: 'Sites',
    kind: 'servico',
    photoUrl: '/loja/itens/site-pro.jpg',
    icon: 'globe',
    planId: 'pro',
    badge: 'Mais popular',
    benefits: [
      'Tudo do plano Start',
      'SEO básico configurado',
      'Integração com redes sociais e Google Analytics',
      'Domínio gratuito no 1º ano',
      'Teste grátis por 7 dias antes de contratar',
    ],
    activateHref: '/loja/testar?modo=contratar&servico=site-pro&plano=pro',
    trialHref: '/loja/testar?servico=site-pro&plano=pro',
    recurring: true,
    sortOrder: 4,
  },
  {
    slug: 'site-business',
    serviceFlow: 'site-demo',
    name: 'Site Business',
    shortDescription: 'Agendamento online e catálogo para vender mais.',
    description:
      'Tudo do Pro, com agendamento online, catálogo ou cardápio digital, formulário avançado e automação básica de leads. Para negócios que precisam vender ou receber agendamentos pelo site.',
    category: 'Sites',
    kind: 'servico',
    photoUrl: '/loja/itens/site-business.jpg',
    icon: 'globe',
    planId: 'business',
    badge: 'Demo grátis 7 dias',
    benefits: [
      'Tudo do plano Pro',
      'Agendamento online integrado',
      'Catálogo ou cardápio digital',
      'Automação básica de leads',
      'Teste grátis por 7 dias antes de contratar',
    ],
    activateHref: '/loja/testar?modo=contratar&servico=site-business&plano=business',
    trialHref: '/loja/testar?servico=site-business&plano=business',
    recurring: true,
    sortOrder: 5,
  },
  {
    slug: 'google-meu-negocio',
    serviceFlow: 'one-off-preview',
    name: 'Google Meu Negócio',
    shortDescription: 'Apareça no Google e no Maps quando procurarem você.',
    description:
      'Criamos e otimizamos o perfil da sua empresa no Google: endereço, horários, fotos, serviços e link direto para agendamento ou WhatsApp. É assim que quem procura "perto de mim" encontra o seu negócio — e não o concorrente.',
    category: 'Google & Avaliações',
    kind: 'servico',
    photoUrl: '/loja/itens/google-meu-negocio.jpg',
    icon: 'map-pin',
    priceLabel: 'R$ 149,90',
    priceDetail: 'pagamento único',
    badge: 'Veja como fica antes de pagar',
    benefits: [
      'Perfil completo no Google e no Maps',
      'Fotos, horários e serviços organizados',
      'Link direto para WhatsApp ou agendamento',
      'Link de avaliação para pedir estrelas aos clientes',
      'Prévia do seu cartão no Google antes do pagamento',
    ],
    // Avulso: contratação pelo fluxo real existente (/painel/contratar → QuotePage).
    activateHref: '/painel/contratar',
    recurring: false,
    sortOrder: 6,
  },
  {
    slug: 'logo-profissional',
    serviceFlow: 'one-off-preview',
    name: 'Logo Profissional',
    shortDescription: 'Uma marca bonita para o seu negócio crescer.',
    description:
      'Logotipo profissional criado para o seu negócio, com arquivos prontos para Instagram, fachada, cartões e uniformes. Uma marca consistente faz o cliente lembrar de você — e confiar mais.',
    category: 'Design & Marca',
    kind: 'servico',
    photoUrl: '/loja/logo.jpg',
    icon: 'pen-tool',
    priceLabel: 'R$ 99,90',
    priceDetail: 'pagamento único',
    badge: 'Prévia grátis dos conceitos',
    benefits: [
      'Veja conceitos da sua logo antes de pagar',
      'Logotipo exclusivo para o seu negócio',
      'Arquivos finais em PNG, SVG e PDF',
      'Versões colorida, preta e branca + avatar',
      '2 rodadas de ajuste incluídas',
    ],
    // Avulso: contratação pelo fluxo real existente (/painel/contratar → QuotePage).
    activateHref: '/painel/contratar',
    recurring: false,
    sortOrder: 7,
  },
  // TechCare removido da vitrine por decisão do Antonio (20/12/2026): a
  // Nextia não oferece serviço técnico físico. O módulo interno de OS/tickets
  // permanece como ferramenta interna, sem oferta pública.
];

export function findDigitalService(slug: string): StoreItem | undefined {
  return digitalServices.find((item) => item.slug === slug);
}

// ---------------------------------------------------------------------------
// Fluxos próprios dos serviços únicos (sem demonstração de site).
// Logo: briefing curto → prévia de conceitos com marca d'água → pagamento
// libera os arquivos finais + 2 rodadas de ajuste.
// Google Meu Negócio: checklist + prévia do cartão do negócio → pagamento
// ativa a criação do perfil de verdade.
// ---------------------------------------------------------------------------

export interface LogoBriefing {
  businessName: string;
  style: LogoStyleKey;
  palette: LogoPaletteKey;
}

export type LogoStyleKey = 'moderno' | 'elegante' | 'divertido' | 'classico';
export type LogoPaletteKey = 'roxo-rosa' | 'dourado-preto' | 'verde-natural' | 'azul-confianca' | 'vermelho-energia' | 'preto-branco';

export const LOGO_STYLES: { key: LogoStyleKey; label: string; hint: string }[] = [
  { key: 'moderno', label: 'Moderno e simples', hint: 'Limpo, direto, cara de marca atual' },
  { key: 'elegante', label: 'Elegante e fino', hint: 'Delicado e sofisticado, ótimo para beleza' },
  { key: 'divertido', label: 'Divertido e colorido', hint: 'Alegre e chamativo, ótimo para redes sociais' },
  { key: 'classico', label: 'Clássico e sério', hint: 'Tradicional, transmite confiança' },
];

export const LOGO_PALETTES: { key: LogoPaletteKey; label: string; primary: string; secondary: string; background: string }[] = [
  { key: 'roxo-rosa', label: 'Roxo e rosa', primary: '#7b2ff7', secondary: '#ec4899', background: '#F6F1FF' },
  { key: 'dourado-preto', label: 'Dourado e preto', primary: '#B8860B', secondary: '#1F2937', background: '#FFF8E7' },
  { key: 'verde-natural', label: 'Verde natural', primary: '#16A34A', secondary: '#065F46', background: '#EFFAF2' },
  { key: 'azul-confianca', label: 'Azul confiança', primary: '#2563EB', secondary: '#0F766E', background: '#EFF6FF' },
  { key: 'vermelho-energia', label: 'Vermelho energia', primary: '#DC2626', secondary: '#F59E0B', background: '#FFF5F5' },
  { key: 'preto-branco', label: 'Preto e branco', primary: '#111827', secondary: '#6B7280', background: '#F9FAFB' },
];

export const LOGO_BRIEFING_QUESTIONS = [
  { key: 'businessName', label: 'Qual é o nome do seu negócio?', hint: 'É o nome que vai aparecer na logo.' },
  { key: 'style', label: 'Qual estilo combina com você?', hint: 'Escolha o que mais parece com o seu negócio.' },
  { key: 'palette', label: 'Quais cores você gosta?', hint: 'Não precisa ser definitivo — dá para ajustar depois.' },
] as const;

export const LOGO_FLOW_STEPS = [
  'Responda 3 perguntas rápidas (nome, estilo e cores)',
  'Veja a prévia dos conceitos aqui na tela, sem custo',
  'Gostou? Pague R$ 99,90 e receba os arquivos finais',
  'Peça ajustes: 2 rodadas incluídas até ficar do seu jeito',
];

export const LOGO_INCLUDED = [
  'Arquivos finais em PNG, SVG e PDF',
  'Versões colorida, preta e branca',
  'Avatar para Instagram e WhatsApp',
  '2 rodadas de ajuste incluídas',
];

export const LOGO_PREVIEW_NOTE =
  'A prévia é gratuita e vem com a marca "Nextia · prévia". O pagamento libera os arquivos finais sem marca, em PNG, SVG e PDF, com 2 rodadas de ajuste incluídas.';

/** Exemplos próprios de logo (galeria "Ver exemplos") — marcas fictícias da Nextia. */
export const LOGO_EXAMPLES: { businessName: string; segment: string; style: LogoStyleKey; palette: LogoPaletteKey; layout: LogoConceptLayout }[] = [
  { businessName: 'Studio Bella', segment: 'Salão de beleza', style: 'elegante', palette: 'roxo-rosa', layout: 'emblema' },
  { businessName: 'Barbearia do Zé', segment: 'Barbearia', style: 'classico', palette: 'dourado-preto', layout: 'monograma' },
  { businessName: 'Pizzaria Forno Alto', segment: 'Restaurante', style: 'divertido', palette: 'vermelho-energia', layout: 'nome' },
  { businessName: 'Clínica Vida', segment: 'Clínica', style: 'moderno', palette: 'azul-confianca', layout: 'monograma' },
  { businessName: 'Flor & Cia', segment: 'Floricultura', style: 'elegante', palette: 'verde-natural', layout: 'emblema' },
  { businessName: 'Pet Amigo', segment: 'Pet shop', style: 'divertido', palette: 'verde-natural', layout: 'nome' },
];

export type LogoConceptLayout = 'monograma' | 'nome' | 'emblema';

export interface LogoConcept {
  id: string;
  title: string;
  layout: LogoConceptLayout;
  businessName: string;
  monogram: string;
  styleLabel: string;
  palette: (typeof LOGO_PALETTES)[number];
}

/** Letra/símbolo do monograma a partir do nome do negócio (puro, testável). */
export function logoMonogram(businessName: string): string {
  const words = businessName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'N';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Conceitos de prévia gerados do briefing (puro, testável): 3 caminhos
 * visuais com o nome e as cores escolhidos. A prévia é ilustrativa — a
 * logo final é desenhada pela equipe Nextia a partir do conceito aprovado.
 */
export function buildLogoConcepts(briefing: LogoBriefing): LogoConcept[] {
  const name = briefing.businessName.trim() || 'Seu Negócio';
  const palette = LOGO_PALETTES.find((entry) => entry.key === briefing.palette) || LOGO_PALETTES[0];
  const styleLabel = LOGO_STYLES.find((entry) => entry.key === briefing.style)?.label || LOGO_STYLES[0].label;
  const monogram = logoMonogram(name);
  const layouts: { layout: LogoConceptLayout; title: string }[] = [
    { layout: 'monograma', title: 'Conceito 1 · Monograma' },
    { layout: 'nome', title: 'Conceito 2 · Nome em destaque' },
    { layout: 'emblema', title: 'Conceito 3 · Emblema' },
  ];
  return layouts.map((entry) => ({
    id: `${entry.layout}-${monogram.toLowerCase()}`,
    title: entry.title,
    layout: entry.layout,
    businessName: name,
    monogram,
    styleLabel,
    palette,
  }));
}

/** Resumo do briefing que acompanha o pedido (vai para a observação do orçamento). */
export function logoBriefingSummary(briefing: LogoBriefing, chosenConceptTitle?: string): string {
  const styleLabel = LOGO_STYLES.find((entry) => entry.key === briefing.style)?.label || briefing.style;
  const paletteLabel = LOGO_PALETTES.find((entry) => entry.key === briefing.palette)?.label || briefing.palette;
  const parts = [
    `Serviço: Logo Profissional (R$ 99,90)`,
    `Nome do negócio: ${briefing.businessName.trim() || '—'}`,
    `Estilo: ${styleLabel}`,
    `Cores: ${paletteLabel}`,
  ];
  if (chosenConceptTitle) parts.push(`Conceito preferido na prévia: ${chosenConceptTitle}`);
  return parts.join(' · ');
}

export const GOOGLE_CHECKLIST = [
  'Perfil da empresa criado ou otimizado no Google e no Maps',
  'Categoria certa para aparecer nas buscas da sua cidade',
  'Endereço, horários e feriados organizados',
  'Fotos do negócio organizadas e atraentes',
  'Serviços e preços visíveis para quem procura',
  'Botões de WhatsApp, ligação e rota funcionando',
  'Link de avaliação para pedir estrelas aos clientes',
];

export const GOOGLE_FLOW_STEPS = [
  'Preencha nome, categoria e bairro aqui embaixo',
  'Veja a prévia de como seu negócio aparece no Google',
  'Pague R$ 149,90 e a Nextia cria seu perfil de verdade',
  'Receba o link de avaliação para pedir estrelas',
];

export const GOOGLE_PREVIEW_NOTE =
  'Esta é uma prévia de como seu negócio vai aparecer no Google — sem custo. O pagamento ativa a criação do perfil de verdade pela equipe Nextia.';

export interface GoogleProfileDraft {
  businessName: string;
  category: string;
  neighborhood: string;
  whatsapp: string;
}

export const GOOGLE_CATEGORIES = [
  'Salão de beleza',
  'Barbearia',
  'Clínica de estética',
  'Restaurante / lanchonete',
  'Loja',
  'Pet shop',
  'Academia',
  'Outro comércio local',
];

export function googleProfileSummary(draft: GoogleProfileDraft): string {
  return [
    'Serviço: Google Meu Negócio (R$ 149,90)',
    `Nome do negócio: ${draft.businessName.trim() || '—'}`,
    `Categoria: ${draft.category}`,
    `Bairro/cidade: ${draft.neighborhood.trim() || '—'}`,
    `WhatsApp: ${draft.whatsapp.trim() || '—'}`,
  ].join(' · ');
}

/** Chave onde o briefing do serviço único aguarda a contratação (sessionStorage). */
export const ONE_OFF_BRIEFING_KEY = 'nextia.oneoff.briefing';

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

export function formatBRLValue(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

interface PlanLike {
  id: string;
  price: number;
  activationFee: number;
}

/** Resolve o texto de preço de um item (planos vêm de useCommercialPlans). */
export function resolvePrice(item: StoreItem, plans: PlanLike[]): { main: string; detail?: string } {
  if (item.planId) {
    const plan = plans.find((entry) => entry.id === item.planId);
    if (plan) {
      return {
        main: `${formatBRLValue(plan.price)}/mês`,
        detail: `+ ${formatBRLValue(plan.activationFee)} de ativação`,
      };
    }
  }
  if (typeof item.priceCents === 'number') {
    return { main: formatBRL(item.priceCents), detail: item.recurring ? '/mês' : undefined };
  }
  return { main: item.priceLabel || 'Consultar', detail: item.priceDetail };
}

// ---------------------------------------------------------------------------
// Prazos e garantia de produtos parceiros (detalhe, pedido e card).
// Uma Penca (verificado em 20/12/2026 nas páginas oficiais): produção de
// ~6 dias úteis + entrega conforme o CEP; defeito de fabricação tem troca
// em até 30 dias com novo produto. Demais parceiros mantêm o prazo fixo
// de entrega do catálogo.
// ---------------------------------------------------------------------------

export function isUmaPencaProduct(item: Pick<StoreItem, 'supplier' | 'deliveryByCep'>): boolean {
  // A vitrine usa a flag neutra do servidor; o nome do fornecedor só existe
  // no catálogo local de fallback e no Admin.
  if (typeof item.deliveryByCep === 'boolean') return item.deliveryByCep;
  return (item.supplier || '').trim().toLowerCase() === 'uma penca';
}

/** "Produção em 6 dias úteis" (null quando o produto não declara prazo). */
export function productionLabel(item: Pick<StoreItem, 'productionDays'>): string | null {
  const days = item.productionDays;
  if (typeof days !== 'number' || days <= 0) return null;
  return `Produção em ${days} dia${days === 1 ? '' : 's'} útil${days === 1 ? '' : 'eis'}`;
}

/** Trecho de entrega: Uma Penca entrega conforme o CEP; demais, prazo fixo. */
export function deliveryLabel(item: Pick<StoreItem, 'supplier' | 'deliveryDays'>): string {
  if (isUmaPencaProduct(item)) return 'entrega conforme o CEP';
  return `entrega em até ${item.deliveryDays} dias úteis após o pagamento`;
}

/** Garantia exibida no detalhe/pedido (null quando não se aplica). */
export function partnerWarrantyLabel(item: Pick<StoreItem, 'supplier' | 'deliveryByCep' | 'defectExchangeDays'>): string | null {
  const days = typeof item.defectExchangeDays === 'number' ? item.defectExchangeDays : (isUmaPencaProduct(item) ? 30 : null);
  return days ? `Defeito de fabricação: troca em até ${days} dias com novo produto` : null;
}

// ---------------------------------------------------------------------------
// Configurador de produtos, segmentos, add-ons, planos e modelos (vitrine).
//
// Contrato de API (backend em construção em paralelo; o frontend programa
// contra ele e usa os fallbacks locais abaixo quando a API não responde —
// sempre rotulado na interface como estimativa/dados locais):
// - GET  /api/store/products          (optionGroups/pricingMode/baseQuantity)
// - POST /api/store/quote             (preço ao vivo do configurador)
// - POST /api/store/product-orders    (pedido configurado)
// - GET  /api/store/segments
// - GET  /api/store/addons
// - GET  /api/store/plans-detail
// - GET  /api/store/templates?segment=<slug> · GET /api/store/templates/:slug
// ---------------------------------------------------------------------------

export type StorePricingMode = 'fixed' | 'per_unit' | 'per_m2' | 'matrix';

export type StoreOptionInputType = 'select' | 'quantity' | 'quantity_select' | 'dimensions' | 'art' | 'toggle';

export interface StoreOption {
  key: string;
  label: string;
  /** Diferença de preço em centavos (pode ser 0). */
  saleDeltaCents: number;
  /** 'unit' escala com a quantidade/área; 'total' soma uma única vez. */
  costScope: 'unit' | 'total';
  /** Para quantity_select: quantidade representada por esta opção. */
  quantityValue?: number;
  isDefault?: boolean;
}

export interface StoreOptionGroup {
  key: string;
  label: string;
  inputType: StoreOptionInputType;
  required?: boolean;
  minValue?: number;
  maxValue?: number;
  options: StoreOption[];
}

/** Chaves reais das opções de arte (banco). */
export type StoreArtMode = 'upload' | 'criar-com-minha-logo' | 'logo-do-site';

export interface StoreArtSelection {
  mode: StoreArtMode;
  fileName?: string;
  mime?: string;
  /** Arquivo em base64 (sem o prefixo data:). */
  dataBase64?: string;
  /** Briefing do modo "Criar a arte para mim" (logo opcional). */
  businessName?: string;
  colors?: string;
  textInfo?: string;
}

/** Rótulos claros das opções de arte (Antonio, 21/12/2026). */
export const ART_MODE_LABELS: Record<StoreArtMode, string> = {
  upload: 'Enviar minha arte pronta',
  'criar-com-minha-logo': 'Criar a arte para mim',
  'logo-do-site': 'Usar a logo do meu site Nextia (já cadastrada)',
};

/** Rascunhos antigos usavam 'site-logo'/'create-with-logo'. */
export function normalizeArtMode(mode: string | undefined | null): StoreArtMode {
  if (mode === 'criar-com-minha-logo' || mode === 'create-with-logo') return 'criar-com-minha-logo';
  if (mode === 'logo-do-site' || mode === 'site-logo') return 'logo-do-site';
  return 'upload';
}

export interface StoreQuoteRequest {
  productSlug: string;
  selections: Record<string, string>;
  quantity?: number;
  widthM?: number;
  heightM?: number;
}

export interface StoreQuoteBreakdownLine {
  label: string;
  amountCents: number;
}

export interface StoreQuoteSummaryLine {
  groupKey: string;
  groupLabel: string;
  optionKey: string;
  label: string;
}

export interface StoreQuote {
  saleCents: number;
  marginPercent?: number;
  units?: number;
  quantity?: number;
  areaM2?: number;
  breakdown: StoreQuoteBreakdownLine[];
  summary: StoreQuoteSummaryLine[];
  purchaseMode?: 'com-instalacao' | 'so-modelo';
  /** true quando calculado localmente (API de quote indisponível). */
  estimated?: boolean;
  /** true quando a combinação da matriz não existe: sem total, sem preço. */
  unavailable?: boolean;
}

/** Rascunho do pedido configurado (sessionStorage 'nextia-store-order-draft'). */
export interface StoreOrderDraft {
  slug: string;
  selections: Record<string, string>;
  quantity: number;
  widthM?: number;
  heightM?: number;
  art?: StoreArtSelection;
  quote?: StoreQuote;
}

export interface StoreSegment {
  slug: string;
  label: string;
  heroTitle: string;
  heroSubtitle: string;
  accentColor: string;
  iconName: string;
  demoPath: string;
  templateSlug: string;
  /** Oferta do segmento (só salões tem oferta própria; demais usam os planos). */
  offerMonthlyCents?: number | null;
  offerActivationCents?: number | null;
  sortOrder?: number;
}

export interface StoreAddon {
  code: string;
  name: string;
  description: string;
  amountCents: number;
  billingCycle: 'monthly' | 'one_time';
  iconName?: string;
  sortOrder?: number;
}

export interface PlansDetailColumn {
  id: string;
  name: string;
  monthlyCents: number;
  activationCents: number;
  badge?: string;
}

export interface PlansDetailFeatureValue {
  included: boolean;
  note?: string;
}

export interface PlansDetailFeature {
  key: string;
  label: string;
  sortOrder?: number;
  values: Record<string, PlansDetailFeatureValue>;
}

export interface PlansDetail {
  columns: PlansDetailColumn[];
  features: PlansDetailFeature[];
}

export interface StoreTemplatePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

export type StoreTemplateCardLayout = 'grade' | 'lista' | 'destaque' | 'mosaico';
export type StoreTemplateIconSet = 'classico' | 'moderno' | 'minimalista' | 'premium';
export type StoreTemplateHeroStyle = 'foto' | 'gradiente' | 'dividido' | 'centralizado';

export interface StoreTemplate {
  slug: string;
  segmentSlug: string;
  name: string;
  description: string;
  palette: StoreTemplatePalette;
  cardLayout: StoreTemplateCardLayout;
  iconSet: StoreTemplateIconSet;
  heroStyle: StoreTemplateHeroStyle;
  coverPhotoUrl: string;
  sortOrder?: number;
}

// --- Segmentos (fallback local) -------------------------------------------
// demoPath aponta para a prévia do modelo principal do segmento
// (/loja/modelos/:slug — TemplatePreviewPage). templateSlug é o modelo
// principal (variante 'elegance') do fallback de modelos abaixo.

export const FALLBACK_SEGMENTS: StoreSegment[] = [
  {
    slug: 'saloes',
    label: 'Salões de Beleza',
    heroTitle: 'Modernize seu salão com um clique!',
    heroSubtitle: 'Site que agenda sozinho, presença no Google e produtos para divulgar sua marca — tudo pronto para ativar agora.',
    accentColor: '#DB2777',
    iconName: 'scissors',
    demoPath: '/loja/modelos/saloes-elegance',
    templateSlug: 'saloes-elegance',
    offerMonthlyCents: 4900,
    offerActivationCents: 19700,
    sortOrder: 1,
  },
  {
    slug: 'barbearia',
    label: 'Barbearias',
    heroTitle: 'Modernize sua barbearia com um clique!',
    heroSubtitle: 'Agendamento online, serviços com preço e lembrete no WhatsApp para sua barbearia lotar a agenda.',
    accentColor: '#B45309',
    iconName: 'scissors',
    demoPath: '/loja/modelos/barbearia-elegance',
    templateSlug: 'barbearia-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 2,
  },
  {
    slug: 'clinica-estetica',
    label: 'Clínicas de Estética',
    heroTitle: 'Modernize sua clínica de estética com um clique!',
    heroSubtitle: 'Site elegante com tratamentos, preços e agendamento online para encher sua agenda de avaliações.',
    accentColor: '#0D9488',
    iconName: 'sparkles',
    demoPath: '/loja/modelos/clinica-estetica-elegance',
    templateSlug: 'clinica-estetica-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 3,
  },
  {
    slug: 'unhas-design',
    label: 'Unhas & Design',
    heroTitle: 'Modernize seu estúdio de unhas com um clique!',
    heroSubtitle: 'Galeria dos seus trabalhos, serviços com preço e agendamento online direto do Instagram.',
    accentColor: '#9333EA',
    iconName: 'hand',
    demoPath: '/loja/modelos/unhas-design-elegance',
    templateSlug: 'unhas-design-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 4,
  },
  {
    slug: 'contabilidade',
    label: 'Contabilidade',
    heroTitle: 'Modernize seu escritório contábil com um clique!',
    heroSubtitle: 'Site profissional que transmite credibilidade e capta empresas que procuram contador no Google.',
    accentColor: '#1677FF',
    iconName: 'calculator',
    demoPath: '/loja/modelos/contabilidade-elegance',
    templateSlug: 'contabilidade-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 5,
  },
  {
    slug: 'advocacia',
    label: 'Advocacia',
    heroTitle: 'Modernize seu escritório de advocacia com um clique!',
    heroSubtitle: 'Presença digital sóbria e ética, com áreas de atuação claras e agendamento de consultas.',
    accentColor: '#9E7A3B',
    iconName: 'scale',
    demoPath: '/loja/modelos/advocacia-elegance',
    templateSlug: 'advocacia-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 6,
  },
  {
    slug: 'floricultura',
    label: 'Floriculturas',
    heroTitle: 'Modernize sua floricultura com um clique!',
    heroSubtitle: 'Catálogo de arranjos com fotos, pedidos pelo WhatsApp e entrega para datas especiais.',
    accentColor: '#16A34A',
    iconName: 'flower-2',
    demoPath: '/loja/modelos/floricultura-elegance',
    templateSlug: 'floricultura-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 7,
  },
  {
    slug: 'restaurantes',
    label: 'Restaurantes',
    heroTitle: 'Modernize seu restaurante com um clique!',
    heroSubtitle: 'Cardápio digital, reservas e pedidos diretos sem depender só de aplicativo de delivery.',
    accentColor: '#EA580C',
    iconName: 'utensils',
    demoPath: '/loja/modelos/restaurantes-elegance',
    templateSlug: 'restaurantes-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 8,
  },
  {
    slug: 'lojas-varejo',
    label: 'Lojas & Varejo',
    heroTitle: 'Modernize sua loja com um clique!',
    heroSubtitle: 'Vitrine online dos seus produtos, pedidos pelo WhatsApp e presença no Google da sua cidade.',
    accentColor: '#7C3AED',
    iconName: 'shopping-bag',
    demoPath: '/loja/modelos/lojas-varejo-elegance',
    templateSlug: 'lojas-varejo-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 9,
  },
  {
    slug: 'clinicas-saude',
    label: 'Clínicas de Saúde',
    heroTitle: 'Modernize sua clínica com um clique!',
    heroSubtitle: 'Especialidades, convênios e agendamento de consultas com confirmação automática no WhatsApp.',
    accentColor: '#0891B2',
    iconName: 'heart-pulse',
    demoPath: '/loja/modelos/clinicas-saude-elegance',
    templateSlug: 'clinicas-saude-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 10,
  },
  {
    slug: 'pet-shops',
    label: 'Pet Shops',
    heroTitle: 'Modernize seu pet shop com um clique!',
    heroSubtitle: 'Banho e tosa com agendamento online, produtos em destaque e lembrete de vacinas no WhatsApp.',
    accentColor: '#65A30D',
    iconName: 'paw-print',
    demoPath: '/loja/modelos/pet-shops-elegance',
    templateSlug: 'pet-shops-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 11,
  },
  {
    slug: 'academias',
    label: 'Academias',
    heroTitle: 'Modernize sua academia com um clique!',
    heroSubtitle: 'Planos, horários de aulas e matrícula online para captar alunos todos os dias.',
    accentColor: '#DC2626',
    iconName: 'dumbbell',
    demoPath: '/loja/modelos/academias-elegance',
    templateSlug: 'academias-elegance',
    offerMonthlyCents: null,
    offerActivationCents: null,
    sortOrder: 12,
  },
];

export function findFallbackSegment(slug: string): StoreSegment | undefined {
  return FALLBACK_SEGMENTS.find((segment) => segment.slug === slug);
}

// --- Add-ons (fallback local) ----------------------------------------------

export const FALLBACK_ADDONS: StoreAddon[] = [
  { code: 'addon-bot-whatsapp', name: 'Bot de WhatsApp com IA', description: 'Atendimento automático que responde, agenda e confirma horários no seu WhatsApp.', amountCents: 4900, billingCycle: 'monthly', iconName: 'bot', sortOrder: 1 },
  { code: 'addon-loja-virtual', name: 'Loja virtual', description: 'Venda produtos pelo site com catálogo, pedidos e pagamento online.', amountCents: 7900, billingCycle: 'monthly', iconName: 'shopping-cart', sortOrder: 2 },
  { code: 'addon-agendamento', name: 'Agendamento online', description: 'Agenda online com confirmação e lembretes automáticos para seus clientes.', amountCents: 2900, billingCycle: 'monthly', iconName: 'calendar-check', sortOrder: 3 },
  { code: 'addon-google-meu-negocio', name: 'Google Meu Negócio', description: 'Perfil completo no Google e no Maps, criado e otimizado pela Nextia.', amountCents: 14990, billingCycle: 'one_time', iconName: 'map-pin', sortOrder: 4 },
  { code: 'addon-logo', name: 'Logo profissional', description: 'Logotipo exclusivo com arquivos para redes sociais e impressão.', amountCents: 9990, billingCycle: 'one_time', iconName: 'pen-tool', sortOrder: 5 },
  { code: 'addon-redes-sociais', name: 'Gestão de redes sociais', description: 'Posts e stories planejados todo mês para manter seu Instagram ativo.', amountCents: 14900, billingCycle: 'monthly', iconName: 'share-2', sortOrder: 6 },
  { code: 'addon-email', name: 'E-mail profissional', description: 'E-mail com o domínio do seu negócio (contato@suaempresa.com.br).', amountCents: 1990, billingCycle: 'monthly', iconName: 'mail', sortOrder: 7 },
  { code: 'addon-seguranca', name: 'Segurança e backup', description: 'Backup automático, proteção contra ataques e monitoramento do site.', amountCents: 1490, billingCycle: 'monthly', iconName: 'shield-check', sortOrder: 8 },
  { code: 'addon-pagina-extra', name: 'Página extra', description: 'Uma página adicional completa no seu site (ex.: equipe, portfólio, promoções).', amountCents: 9900, billingCycle: 'one_time', iconName: 'file-plus-2', sortOrder: 9 },
  { code: 'addon-blog', name: 'Blog', description: 'Blog integrado ao site para atrair clientes pelo Google com conteúdo.', amountCents: 3900, billingCycle: 'monthly', iconName: 'newspaper', sortOrder: 10 },
  { code: 'addon-suporte-instalacao', name: 'Suporte de instalação do modelo', description: 'Acompanhamento técnico para você instalar o modelo premium por conta própria, com janela de suporte pós-entrega.', amountCents: 9900, billingCycle: 'one_time', iconName: 'wrench', sortOrder: 210 },
  { code: 'addon-migracao-site', name: 'Migração de site existente', description: 'Trazemos seu site atual para a Nextia: conteúdo, páginas e redirecionamentos, sem perder o que já funciona.', amountCents: 29900, billingCycle: 'one_time', iconName: 'globe', sortOrder: 220 },
];

// --- Comparativo de planos (fallback local) --------------------------------
// Preços: oferta salões (segments.ts) + src/data/plans.ts. Matriz coerente
// com planComparison de plans.ts; a coluna 'salao' é a oferta do nicho
// (site com agendamento), contratada pelo fluxo interno da loja (/loja/testar).

const fv = (included: boolean, note?: string): PlansDetailFeatureValue => ({ included, note });

export const FALLBACK_PLANS_DETAIL: PlansDetail = {
  columns: [
    { id: 'salao', name: 'Oferta Salões', monthlyCents: 4900, activationCents: 19700, badge: 'Oferta do nicho' },
    { id: 'start', name: 'Nextia Start', monthlyCents: 5900, activationCents: 19700 },
    { id: 'pro', name: 'Nextia Pro', monthlyCents: 9900, activationCents: 24700, badge: 'Mais popular' },
    { id: 'business', name: 'Nextia Business', monthlyCents: 15900, activationCents: 29700 },
  ],
  features: [
    { key: 'site-profissional', label: 'Site profissional', sortOrder: 1, values: { salao: fv(true), start: fv(true), pro: fv(true), business: fv(true) } },
    { key: 'hospedagem-ssl', label: 'Hospedagem e SSL', sortOrder: 2, values: { salao: fv(true), start: fv(true), pro: fv(true), business: fv(true) } },
    { key: 'responsivo', label: 'Design responsivo (celular)', sortOrder: 3, values: { salao: fv(true), start: fv(true), pro: fv(true), business: fv(true) } },
    { key: 'whatsapp', label: 'WhatsApp integrado', sortOrder: 4, values: { salao: fv(true), start: fv(true), pro: fv(true), business: fv(true) } },
    { key: 'agendamento', label: 'Agendamento online', sortOrder: 5, values: { salao: fv(true, 'Incluído na oferta'), start: fv(false), pro: fv(false), business: fv(true) } },
    { key: 'mais-paginas', label: 'Mais páginas e seções', sortOrder: 6, values: { salao: fv(false, 'Estrutura essencial'), start: fv(false), pro: fv(true), business: fv(true) } },
    { key: 'seo', label: 'SEO básico configurado', sortOrder: 7, values: { salao: fv(false), start: fv(false), pro: fv(true), business: fv(true) } },
    { key: 'redes-sociais', label: 'Integração com redes sociais', sortOrder: 8, values: { salao: fv(true, 'Link p/ Instagram'), start: fv(false), pro: fv(true), business: fv(true) } },
    { key: 'analytics', label: 'Google Analytics', sortOrder: 9, values: { salao: fv(false), start: fv(false), pro: fv(true), business: fv(true) } },
    { key: 'catalogo', label: 'Catálogo / cardápio digital', sortOrder: 10, values: { salao: fv(false), start: fv(false), pro: fv(false), business: fv(true) } },
    { key: 'automacao-leads', label: 'Automação de leads', sortOrder: 11, values: { salao: fv(false), start: fv(false), pro: fv(false), business: fv(true) } },
    { key: 'solicitacoes', label: 'Solicitações por mês', sortOrder: 12, values: { salao: fv(true, '1'), start: fv(true, '1'), pro: fv(true, '2'), business: fv(true, '4') } },
    { key: 'suporte', label: 'Suporte', sortOrder: 13, values: { salao: fv(true, 'E-mail e WhatsApp'), start: fv(true, 'E-mail'), pro: fv(true, 'Prioritário'), business: fv(true, 'Prioritário') } },
    { key: 'dominio-gratis', label: 'Domínio grátis', sortOrder: 14, values: { salao: fv(false), start: fv(false), pro: fv(true, '1º ano'), business: fv(true, '1º ano') } },
  ],
};

// --- Modelos por segmento (fallback local, gerado) --------------------------
// 4 variantes por segmento (48 modelos). Slugs determinísticos
// "<segmento>-<variante>" para espelhar o seed do backend.

interface TemplateVariantDef {
  key: string;
  nameSuffix: string;
  description: string;
  cardLayout: StoreTemplateCardLayout;
  iconSet: StoreTemplateIconSet;
  heroStyle: StoreTemplateHeroStyle;
  palette: (colors: { primary: string; secondary: string; accent: string }) => StoreTemplatePalette;
}

const TEMPLATE_VARIANTS: TemplateVariantDef[] = [
  {
    key: 'elegance',
    nameSuffix: 'Elegance',
    description: 'Visual premium em tons escuros, foto grande de capa e serviços em grade elegante.',
    cardLayout: 'grade',
    iconSet: 'premium',
    heroStyle: 'foto',
    palette: (colors) => ({ primary: colors.primary, secondary: colors.secondary, accent: colors.accent, background: '#14101F', surface: '#221A33', text: '#F5EFE6' }),
  },
  {
    key: 'moderno',
    nameSuffix: 'Moderno',
    description: 'Claro e direto: capa em gradiente da marca e serviços em lista fácil de ler no celular.',
    cardLayout: 'lista',
    iconSet: 'moderno',
    heroStyle: 'gradiente',
    palette: (colors) => ({ primary: colors.primary, secondary: colors.secondary, accent: colors.accent, background: '#FFFFFF', surface: '#F6F1FF', text: '#1D0B3D' }),
  },
  {
    key: 'essencial',
    nameSuffix: 'Essencial',
    description: 'Minimalista e rápido: capa centralizada, serviço principal em destaque e poucos elementos.',
    cardLayout: 'destaque',
    iconSet: 'minimalista',
    heroStyle: 'centralizado',
    palette: (colors) => ({ primary: colors.primary, secondary: colors.secondary, accent: colors.accent, background: '#FAF9F7', surface: '#FFFFFF', text: '#26221F' }),
  },
  {
    key: 'vitrine',
    nameSuffix: 'Vitrine',
    description: 'Capa dividida com foto e texto, serviços em mosaico — ideal para mostrar trabalhos e produtos.',
    cardLayout: 'mosaico',
    iconSet: 'classico',
    heroStyle: 'dividido',
    palette: (colors) => ({ primary: colors.primary, secondary: colors.secondary, accent: colors.accent, background: '#FFF7ED', surface: '#FFFFFF', text: '#2A2013' }),
  },
];

const SEGMENT_TEMPLATE_COLORS: Record<string, { primary: string; secondary: string; accent: string; coverPhotoUrl: string }> = {
  saloes: { primary: '#DB2777', secondary: '#831843', accent: '#F9A8D4', coverPhotoUrl: '/loja/itens/saloes-elegance-premium.jpg' },
  barbearia: { primary: '#B45309', secondary: '#451A03', accent: '#FCD34D', coverPhotoUrl: '/loja/itens/barbearia-classica.jpg' },
  'clinica-estetica': { primary: '#0D9488', secondary: '#042F2E', accent: '#5EEAD4', coverPhotoUrl: '/loja/itens/clinica-estetica-pureza-clinica.jpg' },
  'unhas-design': { primary: '#9333EA', secondary: '#3B0764', accent: '#F0ABFC', coverPhotoUrl: '/loja/itens/unhas-design-nail-art-studio.jpg' },
  contabilidade: { primary: '#1677FF', secondary: '#0B1E38', accent: '#35B7FF', coverPhotoUrl: '/loja/itens/contabilidade-corporativo-azul.jpg' },
  advocacia: { primary: '#9E7A3B', secondary: '#0C121E', accent: '#D4AF37', coverPhotoUrl: '/loja/itens/advocacia-classico-juridico.jpg' },
  floricultura: { primary: '#16A34A', secondary: '#052E16', accent: '#F9A8D4', coverPhotoUrl: '/loja/itens/floricultura-jardim-romantico.jpg' },
  restaurantes: { primary: '#EA580C', secondary: '#431407', accent: '#FDBA74', coverPhotoUrl: '/loja/itens/restaurantes-gourmet-premium.jpg' },
  'lojas-varejo': { primary: '#7C3AED', secondary: '#2E1065', accent: '#C4B5FD', coverPhotoUrl: '/loja/itens/lojas-varejo-vitrine-moderna.jpg' },
  'clinicas-saude': { primary: '#0891B2', secondary: '#083344', accent: '#67E8F9', coverPhotoUrl: '/loja/itens/clinicas-saude-saude-integral.jpg' },
  'pet-shops': { primary: '#65A30D', secondary: '#1A2E05', accent: '#FDE68A', coverPhotoUrl: '/loja/itens/pet-shops-pet-amigo.jpg' },
  academias: { primary: '#DC2626', secondary: '#450A0A', accent: '#FCA5A5', coverPhotoUrl: '/loja/itens/academias-fitness-energia.jpg' },
};

// Capas dos modelos do banco por segmento (foto própria de cada modelo);
// o fallback local reaproveita a capa do modelo correspondente à variante.
const SEGMENT_TEMPLATE_COVERS: Record<string, string[]> = {
  'saloes': ['/loja/itens/saloes-elegance-premium.jpg', '/loja/itens/saloes-rose-moderno.jpg', '/loja/itens/saloes-natural-spa.jpg', '/loja/itens/saloes-luxo-dourado.jpg', '/loja/itens/saloes-minimal-beauty.jpg'],
  'barbearia': ['/loja/itens/barbearia-classica.jpg', '/loja/itens/barbearia-navalha-moderna.jpg', '/loja/itens/barbearia-vintage-urbano.jpg', '/loja/itens/barbearia-premium-black.jpg'],
  'clinica-estetica': ['/loja/itens/clinica-estetica-pureza-clinica.jpg', '/loja/itens/clinica-estetica-glow-premium.jpg', '/loja/itens/clinica-estetica-natural.jpg', '/loja/itens/clinica-estetica-sofisticada-rose.jpg', '/loja/itens/clinica-estetica-tech-beauty.jpg'],
  'unhas-design': ['/loja/itens/unhas-design-nail-art-studio.jpg', '/loja/itens/unhas-design-delicada-rose.jpg', '/loja/itens/unhas-design-moderna-colorida.jpg'],
  'contabilidade': ['/loja/itens/contabilidade-corporativo-azul.jpg', '/loja/itens/contabilidade-moderno-digital.jpg', '/loja/itens/contabilidade-classico-contabil.jpg', '/loja/itens/contabilidade-premium-executivo.jpg', '/loja/itens/contabilidade-minimal-financeiro.jpg'],
  'advocacia': ['/loja/itens/advocacia-classico-juridico.jpg', '/loja/itens/advocacia-moderno-corporativo.jpg', '/loja/itens/advocacia-premium-escuro.jpg', '/loja/itens/advocacia-minimalista-claro.jpg', '/loja/itens/advocacia-institucional-azul.jpg'],
  'floricultura': ['/loja/itens/floricultura-jardim-romantico.jpg', '/loja/itens/floricultura-botanico-moderno.jpg', '/loja/itens/floricultura-premium-floral.jpg'],
  'restaurantes': ['/loja/itens/restaurantes-gourmet-premium.jpg', '/loja/itens/restaurantes-sabor-caseiro.jpg', '/loja/itens/restaurantes-moderno-urbano.jpg', '/loja/itens/restaurantes-tradicional-familia.jpg', '/loja/itens/restaurantes-chef-contemporaneo.jpg'],
  'lojas-varejo': ['/loja/itens/lojas-varejo-vitrine-moderna.jpg', '/loja/itens/lojas-varejo-loja-premium.jpg', '/loja/itens/lojas-varejo-minimal-store.jpg', '/loja/itens/lojas-varejo-colorida-jovem.jpg', '/loja/itens/lojas-varejo-elegante-fashion.jpg'],
  'clinicas-saude': ['/loja/itens/clinicas-saude-saude-integral.jpg', '/loja/itens/clinicas-saude-clinica-moderna.jpg', '/loja/itens/clinicas-saude-cuidado-premium.jpg'],
  'pet-shops': ['/loja/itens/pet-shops-pet-amigo.jpg', '/loja/itens/pet-shops-banho-tosa-moderno.jpg', '/loja/itens/pet-shops-pet-premium.jpg'],
  'academias': ['/loja/itens/academias-fitness-energia.jpg', '/loja/itens/academias-academia-premium.jpg', '/loja/itens/academias-cross-urbano.jpg'],
};

export const FALLBACK_TEMPLATES: StoreTemplate[] = FALLBACK_SEGMENTS.flatMap((segment) => {
  const colors = SEGMENT_TEMPLATE_COLORS[segment.slug] || { primary: segment.accentColor, secondary: '#2A1454', accent: '#C4B5FD', coverPhotoUrl: '/loja/premium.jpg' };
  return TEMPLATE_VARIANTS.map((variant, index) => ({
    slug: `${segment.slug}-${variant.key}`,
    segmentSlug: segment.slug,
    name: `${segment.label} ${variant.nameSuffix}`,
    description: variant.description,
    palette: variant.palette(colors),
    cardLayout: variant.cardLayout,
    iconSet: variant.iconSet,
    heroStyle: variant.heroStyle,
    coverPhotoUrl: (SEGMENT_TEMPLATE_COVERS[segment.slug] || [colors.coverPhotoUrl])[index % (SEGMENT_TEMPLATE_COVERS[segment.slug] || [colors.coverPhotoUrl]).length],
    sortOrder: index + 1,
  }));
});

export function fallbackTemplatesForSegment(segmentSlug: string): StoreTemplate[] {
  return FALLBACK_TEMPLATES.filter((template) => template.segmentSlug === segmentSlug);
}

export function findFallbackTemplate(slug: string): StoreTemplate | undefined {
  return FALLBACK_TEMPLATES.find((template) => template.slug === slug);
}

// --- Modelos Premium (venda na Nextia, licença por projeto) -----------------
// Decisão do Antonio (20/12/2026): SEM link de afiliado e SEM demonstração.
// O cliente paga o preço Nextia (custo na fonte convertido + margem, Margin
// Guard no servidor) pelo checkout Nextia; a Nextia compra a licença do
// projeto na fonte e entrega o site pronto. Nunca entregar os arquivos-fonte.

export type PremiumSource = 'templatemonster' | 'codecanyon' | 'themeforest';

export const PREMIUM_SOURCE_LABELS: Record<PremiumSource, string> = {
  templatemonster: 'TemplateMonster',
  codecanyon: 'CodeCanyon',
  themeforest: 'ThemeForest',
};

export const PREMIUM_MODE_INSTALL = {
  title: 'Modelo + instalação Nextia',
  badge: 'Recomendado',
  description: 'Nós cuidamos de tudo: criamos a sua conta na TemplateMonster com o seu e-mail, compramos a licença do modelo em seu nome, instalamos e customizamos o site com os seus textos, fotos e logo, e publicamos. Você acompanha os detalhes do modelo na sua própria conta.',
  includes: ['Conta TemplateMonster criada em seu nome (você define a sua senha)', 'Licença do modelo comprada para o seu projeto', 'Instalação e customização completas pela Nextia', 'Textos, fotos, serviços e agendamento configurados', 'Publicação no subdomínio Nextia (domínio próprio opcional)', 'Entrega em até 7 dias úteis após o pagamento'],
};

export const PREMIUM_MODE_LICENSE_ONLY = {
  title: 'Só o modelo — na sua conta TemplateMonster',
  badge: 'Para quem já tem quem instale',
  description: 'Criamos a sua conta na TemplateMonster com o seu e-mail e compramos a licença do modelo em seu nome. Você ativa a conta, define a sua senha, baixa o modelo direto da sua conta e instala onde quiser — o modelo e a licença são seus.',
  includes: ['Conta TemplateMonster ativada em seu nome', 'Licença do modelo comprada para o seu projeto', 'Download do modelo direto da sua conta', 'Comprovante da licença em seu nome', 'Entrega em até 2 dias úteis após o pagamento'],
  excludes: ['Instalação e customização (feitas por você ou seu técnico)', 'Suporte de instalação (disponível como add-on "Suporte de instalação do modelo")', 'Publicação e subdomínio Nextia'],
};

export const PREMIUM_INCLUDED = [
  'Licença do modelo comprada em seu nome, na sua conta TemplateMonster',
  'Você define a sua senha — a Nextia nunca guarda a sua senha',
  'Modelo seu, para o seu projeto (1 site)',
  'Comprovante da licença entregue junto',
];

export const PREMIUM_NOT_INCLUDED = [
  'Uso do modelo em outros sites ou revenda do modelo (a licença cobre o seu projeto)',
  'Hospedagem e domínio fora dos planos Nextia (inclusos nos planos de site)',
];

export const PREMIUM_FLOW_STEPS = [
  'Você paga na Nextia (Pix ou cartão) e autoriza a criação da sua conta TemplateMonster.',
  'Criamos a sua conta com o seu e-mail e você recebe o link para ativar e definir a sua senha.',
  'Compramos a licença do modelo na sua conta, em seu nome — só depois do pagamento confirmado.',
  'Com instalação: instalamos e customizamos o seu site e entregamos pronto. Só o modelo: você baixa da sua conta e instala onde quiser.',
];

export const PREMIUM_CONSENT_TEXT = 'Autorizo a Nextia a criar a minha conta na TemplateMonster com o meu e-mail e a comprar a licença do modelo em meu nome. Entendo que eu defino a minha senha pelo link de ativação e que a Nextia não guarda a minha senha.';

export const PREMIUM_DEMO_NOTE = 'A demonstração grátis de 7 dias vale para os modelos próprios da Nextia. Os modelos premium são instalados e customizados após a compra, com a licença em seu nome — por isso não têm demonstração antes da compra.';

export const PREMIUM_REFUND_NOTE = 'A licença do modelo é comprada em seu nome logo após a confirmação do pagamento e não é reembolsável por arrependimento (regra do fabricante). Se quiser trocar de modelo, fale com a gente antes da compra da licença: a troca é feita sem custo.';

export function isPremiumModel(item: Pick<StoreItem, 'category' | 'source' | 'isPremiumModel'>): boolean {
  return item.category === 'Modelos Premium' || item.category === 'modelos' || Boolean(item.isPremiumModel) || Boolean(item.source);
}

/** Fallback local (API indisponível): espelha o seed da migração 0047 (captura real TemplateMonster, licença Personal). */
export const FALLBACK_PREMIUM_MODELS: StoreItem[] = [
  { slug: 'premium-salao-gracell', name: 'Modelo Premium — Gracell (Salão de Beleza)', shortDescription: 'Site elegante para salões, com agendamento em destaque.', description: 'Site elegante para salões de beleza, com apresentação dos serviços, galeria de trabalhos e área de agendamento em destaque. Visual claro e feminino, pensado para transmitir cuidado e profissionalismo logo na primeira tela.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-salao-gracell.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'saloes', sortOrder: 111 },
  { slug: 'premium-salao-durand', name: 'Modelo Premium — Durand (Salão de Beleza)', shortDescription: 'Salão premium com serviços, preços e equipe.', description: 'Modelo consagrado para salões e barbearias premium, com visual sofisticado, tabela de serviços e preços, equipe e depoimentos de clientes. Ideal para negócios que querem um site completo e com presença forte.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-salao-durand.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'saloes', sortOrder: 112 },
  { slug: 'premium-salao-stylone', name: 'Modelo Premium — Stylone (Salão de Beleza)', shortDescription: 'Salão de cabelo moderno e leve.', description: 'Site moderno para salões de cabelo, com visual leve, seções de serviços, galeria e chamada para agendamento. Boa opção para salões que querem começar com um site bonito sem complicação.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-salao-stylone.jpg', icon: 'layout', priceCents: 51990, premiumPrices: { licenseSaleCents: 51990, installFeeCents: 19900, withInstallCents: 71890 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'saloes', sortOrder: 113 },
  { slug: 'premium-barbearia-jericho', name: 'Modelo Premium — Jericho (Barbearia)', shortDescription: 'Barbearia clássica com agendamento online.', description: 'Barbearia clássica com visual masculino e marcante: serviços, barbeiros, preços e agendamento online. Um dos modelos de barbearia mais vendidos da plataforma, com presença forte no celular.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-barbearia-jericho.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'barbearia', sortOrder: 121 },
  { slug: 'premium-barbearia-barlabs', name: 'Modelo Premium — Barlabs (Barbearia)', shortDescription: 'Barbearia contemporânea com agenda de horários.', description: 'Site de barbearia com visual contemporâneo, agenda de horários, apresentação dos profissionais e galeria de cortes. Feito para barbearias que vivem de horário marcado e retorno de clientes.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-barbearia-barlabs.jpg', icon: 'layout', priceCents: 49990, premiumPrices: { licenseSaleCents: 49990, installFeeCents: 19900, withInstallCents: 69890 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'barbearia', sortOrder: 122 },
  { slug: 'premium-barbearia-clip-cut', name: 'Modelo Premium — Clip & Cut (Barbearia)', shortDescription: 'Barbearia direta e acessível, pronta para agendar.', description: 'Modelo direto e acessível para barbearias e salões, já preparado para agendamento online. Visual limpo, rápido no celular e com as informações essenciais bem organizadas.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-barbearia-clip-cut.jpg', icon: 'layout', priceCents: 32690, premiumPrices: { licenseSaleCents: 32690, installFeeCents: 19900, withInstallCents: 52590 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'barbearia', sortOrder: 123 },
  { slug: 'premium-estetica-soothery', name: 'Modelo Premium — Soothery (Estética & Spa)', shortDescription: 'Spa sereno com tratamentos e pacotes.', description: 'Site sereno para spas e clínicas de estética, com tratamentos, pacotes e agendamento em evidência. Visual relaxante que combina com massagem, bem-estar e cuidados com a pele.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-estetica-soothery.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinica-estetica', sortOrder: 131 },
  { slug: 'premium-estetica-espero', name: 'Modelo Premium — Espero (Estética & Spa)', shortDescription: 'Spa refinado com terapias e reservas.', description: 'Modelo refinado para spas e centros de estética, com apresentação de terapias, equipe e reservas. Visual premium para negócios que vendem experiência e relaxamento.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-estetica-espero.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinica-estetica', sortOrder: 132 },
  { slug: 'premium-estetica-skinfair', name: 'Modelo Premium — Skinfair (Estética & Spa)', shortDescription: 'Cuidados com a pele e estética facial.', description: 'Site delicado para cuidados com a pele, estética facial e spas de beleza. Destaca tratamentos, antes e depois e chamada para avaliação, com visual leve e confiável.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-estetica-skinfair.jpg', icon: 'layout', priceCents: 41790, premiumPrices: { licenseSaleCents: 41790, installFeeCents: 19900, withInstallCents: 61690 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinica-estetica', sortOrder: 133 },
  { slug: 'premium-restaurante-la-food', name: 'Modelo Premium — La Food (Restaurante)', shortDescription: 'Restaurante com cardápio e reservas.', description: 'Site apetitoso para restaurantes, com cardápio em destaque, fotos dos pratos, reservas e localização. Visual que valoriza a comida e facilita o pedido e a reserva pelo celular.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-restaurante-la-food.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'restaurantes', sortOrder: 141 },
  { slug: 'premium-restaurante-ricardo', name: 'Modelo Premium — Ricardo (Restaurante)', shortDescription: 'Restaurante clássico e elegante.', description: 'Modelo clássico e elegante para restaurantes e casas de gastronomia, com menu completo, história da casa, galeria e reservas. Presença digital à altura de uma boa mesa.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-restaurante-ricardo.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'restaurantes', sortOrder: 142 },
  { slug: 'premium-restaurante-come-eat', name: 'Modelo Premium — Come&Eat (Restaurante)', shortDescription: 'Restaurante e delivery modernos.', description: 'Site moderno e versátil para restaurantes, lanchonetes e delivery, com cardápio, promoções e pedidos em destaque. Visual vibrante feito para transformar visita em pedido.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-restaurante-come-eat.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'restaurantes', sortOrder: 143 },
  { slug: 'premium-loja-woostroid2', name: 'Modelo Premium — Woostroid2 (Loja Virtual)', shortDescription: 'Loja virtual completa e consolidada.', description: 'Loja virtual completa e um dos modelos de e-commerce mais vendidos da plataforma: catálogo, busca, promoções e checkout prontos. Base forte para vender produtos online com visual profissional.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-loja-woostroid2.jpg', icon: 'layout', priceCents: 62190, premiumPrices: { licenseSaleCents: 62190, installFeeCents: 19900, withInstallCents: 82090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'lojas-varejo', sortOrder: 151 },
  { slug: 'premium-loja-mania', name: 'Modelo Premium — Mania (Loja de Moda)', shortDescription: 'Loja de moda com visual editorial.', description: 'Loja de moda com visual editorial, coleções em destaque e páginas de produto caprichadas. Para marcas de vestuário e acessórios que vendem pela imagem.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-loja-mania.jpg', icon: 'layout', priceCents: 72390, premiumPrices: { licenseSaleCents: 72390, installFeeCents: 19900, withInstallCents: 92290 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'lojas-varejo', sortOrder: 152 },
  { slug: 'premium-loja-paletto', name: 'Modelo Premium — Paletto (Loja de Cosméticos)', shortDescription: 'Loja de cosméticos suave e elegante.', description: 'Loja de cosméticos e beleza com visual suave e elegante, vitrine de produtos, kits e promoções. Ideal para quem vende maquiagem, skincare e perfumaria online.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-loja-paletto.jpg', icon: 'layout', priceCents: 62190, premiumPrices: { licenseSaleCents: 62190, installFeeCents: 19900, withInstallCents: 82090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'lojas-varejo', sortOrder: 153 },
  { slug: 'premium-clinica-dentalcare', name: 'Modelo Premium — DentalCare (Odontologia)', shortDescription: 'Clínica odontológica com agendamento.', description: 'Site para clínicas odontológicas com tratamentos, equipe, convênios e agendamento de avaliação. Visual limpo e confiável, pensado para converter visita em consulta marcada.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-clinica-dentalcare.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinicas-saude', sortOrder: 161 },
  { slug: 'premium-clinica-dental', name: 'Modelo Premium — Dental (Odontologia)', shortDescription: 'Odontologia consolidada com depoimentos.', description: 'Modelo odontológico consolidado, com serviços, depoimentos de pacientes e chamada para agendamento. Presença profissional para dentistas e clínicas que querem mais pacientes.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-clinica-dental.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinicas-saude', sortOrder: 162 },
  { slug: 'premium-clinica-beclinic', name: 'Modelo Premium — BeClinic (Clínicas)', shortDescription: 'Modelo médico versátil para clínicas.', description: 'Modelo médico versátil com versões para odontologia, estética e clínicas em geral: especialidades, médicos, agendamento e blog de saúde. Um dos mais vendidos da categoria médica.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-clinica-beclinic.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'clinicas-saude', sortOrder: 163 },
  { slug: 'premium-contabilidade-cost-accountant', name: 'Modelo Premium — Cost Accountant (Contabilidade)', shortDescription: 'Contabilidade corporativa e confiável.', description: 'Site corporativo para escritórios de contabilidade e consultoria financeira, com serviços, planos e captação de clientes. Visual sério que transmite organização e confiança.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-contabilidade-cost-accountant.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'contabilidade', sortOrder: 171 },
  { slug: 'premium-contabilidade-calcue', name: 'Modelo Premium — Calcue (Contabilidade)', shortDescription: 'Contadores e consultores financeiros.', description: 'Modelo para contadores e consultores financeiros, com apresentação de serviços, equipe e formulário de contato em destaque. Feito para escritórios que querem captar empresas pela internet.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-contabilidade-calcue.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'contabilidade', sortOrder: 172 },
  { slug: 'premium-contabilidade-investero', name: 'Modelo Premium — Investero (Contabilidade)', shortDescription: 'Contabilidade moderna e corporativa.', description: 'Site moderno para contabilidade e finanças, com visual corporativo, serviços detalhados e chamada para proposta. Presença digital profissional para competir com escritórios maiores.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-contabilidade-investero.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'contabilidade', sortOrder: 173 },
  { slug: 'premium-advocacia-respes', name: 'Modelo Premium — Respes (Advocacia)', shortDescription: 'Advocacia clássica e sóbria.', description: 'Site clássico para escritórios de advocacia, com áreas de atuação, equipe e formulário de consulta. Visual sóbrio e confiável para captar clientes com discrição.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-advocacia-respes.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'advocacia', sortOrder: 181 },
  { slug: 'premium-advocacia-lawboss', name: 'Modelo Premium — Lawboss (Advocacia)', shortDescription: 'Advocacia premium de alto padrão.', description: 'Modelo jurídico premium, com apresentação completa do escritório, áreas de prática, casos e blog. Para bancas que querem uma presença digital de alto padrão.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-advocacia-lawboss.jpg', icon: 'layout', priceCents: 86690, premiumPrices: { licenseSaleCents: 86690, installFeeCents: 19900, withInstallCents: 106590 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'advocacia', sortOrder: 182 },
  { slug: 'premium-advocacia-legalor', name: 'Modelo Premium — Legalor (Advocacia)', shortDescription: 'Advocacia moderna com contato rápido.', description: 'Site moderno para advogados e escritórios, com áreas de atuação, equipe e contato rápido pelo WhatsApp. Visual atual sem perder a seriedade que o cliente jurídico espera.', category: 'Modelos Premium', kind: 'produto', photoUrl: '/loja/itens/premium-advocacia-legalor.jpg', icon: 'layout', priceCents: 60190, premiumPrices: { licenseSaleCents: 60190, installFeeCents: 19900, withInstallCents: 80090 }, installFeeCents: 19900, badge: 'Site pronto com este modelo', benefits: PREMIUM_INCLUDED, deliveryDays: 7, source: 'templatemonster', segment: 'advocacia', sortOrder: 183 },
];

export function findPremiumModel(slug: string): StoreItem | undefined {
  return FALLBACK_PREMIUM_MODELS.find((item) => item.slug === slug);
}

// --- Estimativa local de preço (quote API indisponível) ---------------------
// Espelha a regra do contrato: preço base escala por quantidade/área;
// deltas 'unit' escalam junto, deltas 'total' somam uma vez. O valor final
// é sempre o do servidor no pedido — isto é só estimativa exibida ao vivo.

export interface EstimableProduct {
  salePriceCents: number;
  pricingMode?: StorePricingMode;
  baseQuantity?: number;
  optionGroups?: StoreOptionGroup[];
  matrixPrices?: Record<string, number> | null;
  matrixDimGroupKeys?: string[];
  matrixQuantityGroupKey?: string | null;
  name?: string;
}

// --- Matriz de preços (produtos AtualCard) -----------------------------------
// O preço exibido é SEMPRE o da combinação exata (dimensão × quantidade),
// vindo do servidor em matrixPrices — nunca soma de deltas (Antonio,
// 21/12/2026). Deltas de grupos fora da matriz (arte etc.) somam com os
// valores públicos serializados, idênticos aos do motor do servidor.

export function matrixComboKey(
  product: EstimableProduct,
  selections: Record<string, string>,
  overrideGroupKey?: string,
  overrideOptionKey?: string,
): string | null {
  const dimKeys = product.matrixDimGroupKeys || [];
  const qtyKey = product.matrixQuantityGroupKey;
  if (!product.matrixPrices || dimKeys.length === 0 || !qtyKey) return null;
  const pick = (groupKey: string) => (groupKey === overrideGroupKey ? overrideOptionKey : selections[groupKey]);
  const parts = dimKeys.map(pick);
  const qty = pick(qtyKey);
  if (parts.some((part) => !part) || !qty) return null;
  return [...parts, qty].join('|');
}

export interface MatrixComboPrice {
  /** Preço da combinação (dimensão × quantidade). */
  matrixCents: number;
  /** Soma dos deltas de grupos fora da matriz (arte etc.). */
  additiveCents: number;
  /** Total resultante — idêntico ao total do servidor para a combinação. */
  totalCents: number;
  additiveLines: StoreQuoteBreakdownLine[];
}

export function matrixComboPrice(
  product: EstimableProduct,
  selections: Record<string, string>,
  overrideGroupKey?: string,
  overrideOptionKey?: string,
): MatrixComboPrice | null {
  const key = matrixComboKey(product, selections, overrideGroupKey, overrideOptionKey);
  if (!key || !product.matrixPrices) return null;
  const matrixCents = product.matrixPrices[key];
  if (typeof matrixCents !== 'number') return null;
  const dimKeys = new Set(product.matrixDimGroupKeys || []);
  const additiveLines: StoreQuoteBreakdownLine[] = [];
  let additiveCents = 0;
  for (const group of product.optionGroups || []) {
    if (dimKeys.has(group.key) || group.key === product.matrixQuantityGroupKey) continue;
    if (group.inputType === 'quantity' || group.inputType === 'dimensions') continue;
    const selectedKey = group.key === overrideGroupKey ? overrideOptionKey : selections[group.key];
    if (!selectedKey) continue;
    const option = group.options.find((entry) => entry.key === selectedKey);
    if (!option) continue;
    additiveCents += option.saleDeltaCents;
    if (option.saleDeltaCents !== 0) {
      additiveLines.push({ label: `${group.label}: ${option.label}`, amountCents: option.saleDeltaCents });
    }
  }
  return { matrixCents, additiveCents, totalCents: matrixCents + additiveCents, additiveLines };
}

/** Quantidades disponíveis para a dimensão escolhida (orientação de troca). */
export function matrixAvailableQuantities(product: EstimableProduct, selections: Record<string, string>): StoreOption[] {
  const qtyGroup = (product.optionGroups || []).find((group) => group.key === product.matrixQuantityGroupKey);
  if (!qtyGroup) return [];
  return qtyGroup.options.filter((option) => matrixComboPrice(product, selections, qtyGroup.key, option.key) !== null);
}

/** Resumo das escolhas a partir das seleções atuais (mesma forma do servidor). */
export function buildSelectionSummary(
  groups: StoreOptionGroup[],
  selections: Record<string, string>,
  opts: { widthM?: number; heightM?: number } = {},
): StoreQuoteSummaryLine[] {
  const summary: StoreQuoteSummaryLine[] = [];
  for (const group of groups) {
    const selectedKey = selections[group.key];
    if (group.inputType === 'dimensions') {
      if (opts.widthM && opts.heightM) {
        summary.push({
          groupKey: group.key,
          groupLabel: group.label,
          optionKey: selectedKey || 'custom',
          label: `${opts.widthM.toLocaleString('pt-BR')} m × ${opts.heightM.toLocaleString('pt-BR')} m`,
        });
      }
      continue;
    }
    if (selectedKey === undefined || selectedKey === '') continue;
    if (group.inputType === 'quantity') {
      const amount = Math.max(0, Math.floor(Number(selectedKey) || 0));
      if (amount > 0) summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: `${amount} un.` });
      continue;
    }
    const option = group.options.find((entry) => entry.key === selectedKey);
    if (option) {
      summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: option.key, label: option.label });
    } else if (group.inputType === 'toggle') {
      summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: 'Sim' });
    } else if (group.inputType === 'art') {
      summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: ART_MODE_LABELS[normalizeArtMode(selectedKey)] });
    }
  }
  return summary;
}

export const MIN_AREA_M2 = 0.5;

export function computeAreaM2(widthM?: number, heightM?: number): number {
  const width = Number(widthM) || 0;
  const height = Number(heightM) || 0;
  return Math.round(width * height * 100) / 100;
}

export function estimateLocalQuote(product: EstimableProduct, request: StoreQuoteRequest): StoreQuote {
  const groups = product.optionGroups || [];
  const pricingMode = product.pricingMode || 'fixed';
  const baseQuantity = product.baseQuantity && product.baseQuantity > 0 ? product.baseQuantity : 1;
  const quantity = Math.max(1, Math.floor(request.quantity || 1));

  // Matriz: preço exato da combinação (sem deltas). Combinação fora da
  // tabela = indisponível, sem total nem linhas de preço.
  if (pricingMode === 'matrix') {
    const summary = buildSelectionSummary(groups, request.selections, { widthM: request.widthM, heightM: request.heightM });
    const combo = matrixComboPrice(product, request.selections);
    if (!combo) {
      return { saleCents: 0, quantity, breakdown: [], summary, estimated: true, unavailable: true };
    }
    const comboLabels = summary
      .filter((line) => (product.matrixDimGroupKeys || []).includes(line.groupKey) || line.groupKey === product.matrixQuantityGroupKey)
      .map((line) => line.label);
    const breakdown: StoreQuoteBreakdownLine[] = [
      { label: comboLabels.length > 0 ? `${product.name || 'Produto'} — ${comboLabels.join(' · ')}` : (product.name || 'Produto'), amountCents: combo.matrixCents },
      ...combo.additiveLines,
    ];
    return { saleCents: combo.totalCents, quantity, breakdown, summary, estimated: true, unavailable: false };
  }
  const areaM2 = pricingMode === 'per_m2' ? Math.max(computeAreaM2(request.widthM, request.heightM), MIN_AREA_M2) : undefined;

  // Fator de escala do preço base e dos deltas 'unit'. Em 'fixed' a
  // quantidade também multiplica (baseQuantity 1), como no pedido atual.
  const factor = pricingMode === 'per_m2' ? (areaM2 || MIN_AREA_M2) / baseQuantity : quantity / baseQuantity;

  const breakdown: StoreQuoteBreakdownLine[] = [];
  const summary: StoreQuoteSummaryLine[] = [];

  const baseLabel = pricingMode === 'per_m2'
    ? `Produto (${(areaM2 || MIN_AREA_M2).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} m²)`
    : quantity > 1
      ? `Produto (${quantity} un.)`
      : 'Produto';
  const baseCents = Math.round(product.salePriceCents * factor);
  breakdown.push({ label: baseLabel, amountCents: baseCents });

  for (const group of groups) {
    const selectedKey = request.selections[group.key];
    if (group.inputType === 'dimensions' || group.inputType === 'art') {
      if (group.inputType === 'dimensions' && request.widthM && request.heightM) {
        summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey || 'custom', label: `${request.widthM.toLocaleString('pt-BR')} m × ${request.heightM.toLocaleString('pt-BR')} m` });
      }
      if (group.inputType === 'art' && selectedKey) {
        const artOption = group.options.find((entry) => entry.key === selectedKey);
        summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: artOption?.label || ART_MODE_LABELS[normalizeArtMode(selectedKey)] });
        if (artOption && artOption.saleDeltaCents !== 0) {
          breakdown.push({ label: `${group.label}: ${artOption.label}`, amountCents: artOption.saleDeltaCents });
        }
      }
      continue;
    }
    if (selectedKey === undefined || selectedKey === '') continue;

    if (group.inputType === 'quantity') {
      const amount = Math.max(0, Math.floor(Number(selectedKey) || 0));
      if (amount <= 0) continue;
      const unitDelta = group.options[0]?.saleDeltaCents ?? 0;
      const scope = group.options[0]?.costScope ?? 'unit';
      const lineCents = Math.round(unitDelta * amount * (scope === 'unit' ? 1 : 1));
      breakdown.push({ label: `${group.label}: ${amount}`, amountCents: lineCents });
      summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: `${amount}` });
      continue;
    }

    const option = group.options.find((entry) => entry.key === selectedKey);
    if (!option) {
      if (group.inputType === 'toggle') {
        summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: selectedKey, label: 'Sim' });
      }
      continue;
    }
    const lineCents = Math.round(option.saleDeltaCents * (option.costScope === 'unit' ? factor : 1));
    if (lineCents !== 0) breakdown.push({ label: `${group.label}: ${option.label}`, amountCents: lineCents });
    summary.push({ groupKey: group.key, groupLabel: group.label, optionKey: option.key, label: option.label });
  }

  const saleCents = breakdown.reduce((sum, line) => sum + line.amountCents, 0);
  return {
    saleCents,
    units: pricingMode === 'per_unit' ? quantity : undefined,
    quantity,
    areaM2,
    breakdown,
    summary,
    estimated: true,
  };
}

// --- Segmento persistido (vitrine) ------------------------------------------

export const SEGMENT_STORAGE_KEY = 'nextia-segment';
const LEGACY_SEGMENT_STORAGE_KEY = 'nextia.store.segment';
export const DEFAULT_SEGMENT_SLUG = 'saloes';

export function readStoredSegmentSlug(): string {
  try {
    const current = window.localStorage.getItem(SEGMENT_STORAGE_KEY);
    if (current) return current;
    const legacy = window.localStorage.getItem(LEGACY_SEGMENT_STORAGE_KEY);
    if (legacy) {
      // Migra os ids antigos da vitrine (salao/clinica/unhas) para os slugs novos.
      const migrated = legacy === 'salao' ? 'saloes' : legacy === 'clinica' ? 'clinica-estetica' : legacy === 'unhas' ? 'unhas-design' : legacy;
      return migrated;
    }
  } catch {
    // localStorage indisponível: usa o padrão.
  }
  return DEFAULT_SEGMENT_SLUG;
}

export function storeSegmentSlug(slug: string): void {
  try {
    window.localStorage.setItem(SEGMENT_STORAGE_KEY, slug);
  } catch {
    // segue sem persistir
  }
}
