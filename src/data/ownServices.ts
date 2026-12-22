// Serviços próprios estilo Fiverr (entregues pela equipe Nextia).
// Espelho local do seed da migração 0053 — usado como fallback quando a
// API /api/store/own-services não responde. Preços aprovados pelo Antonio
// em 20/12/2026. Custo de tempo e margem ficam só no Admin (servidor).

export interface OwnServiceBriefingField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select';
  required?: boolean;
  hint?: string;
  options?: string[];
}

export interface OwnServiceData {
  id?: string;
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  photoUrl: string;
  icon: string;
  badge?: string | null;
  billingType: 'one_time' | 'recurring';
  priceCents: number;
  monthlyCents: number;
  oneTimePriceCents: number;
  oneTimeLabel?: string | null;
  deliveryDays: number;
  adjustmentsIncluded: number;
  previewKind: string;
  benefits: string[];
  monthlyIncludes: string[];
  flowSteps: string[];
  briefingSchema: OwnServiceBriefingField[];
  addonCode?: string | null;
  requiresSite?: boolean;
  reviews?: Array<{ rating: number; comment: string | null; ratedAt: string | null }>;
  active?: boolean;
  sortOrder?: number;
  // Admin
  timeCostCents?: number;
  monthlyTimeCostCents?: number;
  oneTimeTimeCostCents?: number;
  minMarginPercent?: number;
  mpFeePercent?: number;
  profitSetupCents?: number;
  profitMonthlyCents?: number;
  profitOneTimeCents?: number;
  marginOk?: boolean;
  avgRating?: number | null;
  ratings?: number;
}

export const OWN_SERVICE_CATEGORY_LABELS: Record<string, string> = {
  'redes-sociais': 'Redes Sociais',
  whatsapp: 'WhatsApp',
  'design-marca': 'Design & Marca',
  'google-avaliacoes': 'Google & Avaliações',
  'sites-vendas': 'Sites & Vendas',
  'ia-automacao': 'IA & Automação',
  'gestao-organizacao': 'Gestão & Organização',
};

export const OWN_SERVICE_CATEGORIES = Object.values(OWN_SERVICE_CATEGORY_LABELS);

const PALETTE_OPTIONS = ['Roxo e rosa', 'Dourado e preto', 'Verde natural', 'Azul confiança', 'Vermelho energia', 'Preto e branco', 'Outra (descreva nas observações)'];

export const OWN_SERVICE_PALETTES: Record<string, { primary: string; secondary: string; background: string }> = {
  'Roxo e rosa': { primary: '#7b2ff7', secondary: '#ec4899', background: '#F6F1FF' },
  'Dourado e preto': { primary: '#B8860B', secondary: '#1F2937', background: '#FFF8E7' },
  'Verde natural': { primary: '#16A34A', secondary: '#065F46', background: '#EFFAF2' },
  'Azul confiança': { primary: '#2563EB', secondary: '#0F766E', background: '#EFF6FF' },
  'Vermelho energia': { primary: '#DC2626', secondary: '#F59E0B', background: '#FFF5F5' },
  'Preto e branco': { primary: '#111827', secondary: '#6B7280', background: '#F9FAFB' },
  'Vermelho e amarelo': { primary: '#DC2626', secondary: '#F59E0B', background: '#FFF7E6' },
  'Azul e branco': { primary: '#2563EB', secondary: '#38BDF8', background: '#EFF6FF' },
  'Preto e dourado': { primary: '#111827', secondary: '#B8860B', background: '#FFF8E7' },
};

export function ownServicePalette(briefing: Record<string, string>): { primary: string; secondary: string; background: string } {
  return OWN_SERVICE_PALETTES[briefing.palette || ''] || OWN_SERVICE_PALETTES['Roxo e rosa'];
}

const paletteField: OwnServiceBriefingField = { key: 'palette', label: 'Cores da sua marca', type: 'select', required: true, options: PALETTE_OPTIONS };
const notesField: OwnServiceBriefingField = { key: 'notes', label: 'Observações (opcional)', type: 'textarea', required: false };
const businessField: OwnServiceBriefingField = { key: 'businessName', label: 'Nome do seu negócio', type: 'text', required: true };
const instagramField: OwnServiceBriefingField = { key: 'instagram', label: '@ do seu Instagram', type: 'text', required: true };
const whatsappField: OwnServiceBriefingField = { key: 'whatsapp', label: 'WhatsApp', type: 'text', required: true };

const FLOW_RECURRING = (delivery: string) => [
  'Responda o briefing do seu negócio',
  'Veja a prévia aqui na tela, sem custo',
  'Pague a primeira mensalidade e a produção começa',
  'Aprove a prévia no painel (Meus Serviços)',
  delivery,
];

export const FALLBACK_OWN_SERVICES: OwnServiceData[] = [
  {
    slug: 'posts-instagram', name: 'Pacote de posts para Instagram', category: 'redes-sociais',
    shortDescription: '12 artes por mês com a cara do seu negócio, prontas para postar.',
    description: 'Todo mês você recebe 12 artes profissionais para o feed do seu Instagram, criadas com a identidade do seu negócio: promoções, serviços, datas comemorativas e conteúdo que atrai clientes. Você aprova a prévia de cada arte antes da entrega final e recebe os arquivos prontos para postar, com legendas sugeridas.',
    photoUrl: '/loja/itens/posts-instagram.jpg', icon: 'share-2', badge: '12 artes/mês · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 14900, oneTimePriceCents: 0, deliveryDays: 5, adjustmentsIncluded: 2, previewKind: 'posts-grid',
    benefits: ['12 artes por mês com a identidade do seu negócio', 'Legendas prontas para copiar e colar', 'Você aprova a prévia antes da entrega', 'Calendário simples do que postar em cada semana', 'Arquivos em alta qualidade para o Instagram'],
    monthlyIncludes: ['12 artes para o feed (1080×1080)', 'Legendas sugeridas para cada post', '1 rodada de ajuste por arte', 'Calendário de postagens do mês'],
    flowSteps: FLOW_RECURRING('Todo mês um novo pacote, sem você precisar lembrar'),
    briefingSchema: [businessField, instagramField, paletteField,
      { key: 'services', label: 'Serviços/produtos que quer divulgar', type: 'textarea', required: true, hint: 'Ex.: escova progressiva, manicure, promoção de terça' },
      { key: 'tone', label: 'Tom das postagens', type: 'select', required: true, options: ['Divertido e leve', 'Elegante e fino', 'Direto e promocional', 'Informativo e educativo'] },
      notesField],
    sortOrder: 201,
  },
  {
    slug: 'gestao-redes-sociais', name: 'Gestão de redes sociais', category: 'redes-sociais',
    shortDescription: 'Seu Instagram ativo todo mês, sem você precisar pensar nisso.',
    description: 'A Nextia cuida das suas redes sociais: planejamento mensal, artes, legendas, stories e calendário de postagens. Você só aprova a prévia do mês no painel e recebe tudo pronto para publicar — ou publicamos para você, se preferir.',
    photoUrl: '/loja/itens/gestao-redes-sociais.jpg', icon: 'share-2', badge: 'Gestão completa · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 29900, oneTimePriceCents: 0, deliveryDays: 5, adjustmentsIncluded: 2, previewKind: 'social-plan',
    benefits: ['Planejamento mensal de conteúdo', '12 posts + 8 stories por mês', 'Legendas e hashtags prontas', 'Calendário de postagens organizado', 'Relatório simples do mês'],
    monthlyIncludes: ['Planejamento do mês', '12 posts para o feed', '8 stories', 'Legendas e hashtags', 'Calendário de postagens', 'Relatório simples de resultados'],
    flowSteps: FLOW_RECURRING('Receba tudo pronto para publicar (ou publicamos por você)'),
    briefingSchema: [businessField, instagramField, paletteField,
      { key: 'services', label: 'Serviços/produtos principais', type: 'textarea', required: true },
      { key: 'audience', label: 'Quem é seu cliente ideal?', type: 'text', required: true, hint: 'Ex.: mulheres de 25 a 45 anos do bairro' },
      { key: 'publishForMe', label: 'Quer que a Nextia publique para você?', type: 'select', required: true, options: ['Sim, publiquem para mim', 'Não, eu publico com o material pronto'] },
      notesField],
    sortOrder: 202,
  },
  {
    slug: 'edicao-reels', name: 'Edição de Reels e vídeos curtos', category: 'redes-sociais',
    shortDescription: '4 vídeos editados por mês, com legenda e capa chamativa.',
    description: 'Você grava no celular, do seu jeito, e a Nextia transforma em Reels profissionais: cortes dinâmicos, legenda automática, música, capa chamativa e formato certo para Instagram e TikTok. São 4 vídeos por mês, com prévia para você aprovar antes da entrega final.',
    photoUrl: '/loja/itens/edicao-reels.jpg', icon: 'clapperboard', badge: '4 vídeos/mês · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 19900, oneTimePriceCents: 0, deliveryDays: 4, adjustmentsIncluded: 2, previewKind: 'reels',
    benefits: ['4 vídeos editados por mês', 'Legenda automática palavra por palavra', 'Capa chamativa para cada vídeo', 'Música e ritmo de vídeo que prende atenção', 'Formato certo para Instagram e TikTok'],
    monthlyIncludes: ['Edição de 4 vídeos curtos (até 90s cada)', 'Legendas automáticas', 'Capas dos vídeos', '1 rodada de ajuste por vídeo'],
    flowSteps: FLOW_RECURRING('Receba os vídeos prontos para postar'),
    briefingSchema: [businessField, instagramField,
      { key: 'videoTheme', label: 'Tema dos vídeos', type: 'select', required: true, options: ['Antes e depois', 'Bastidores do trabalho', 'Dicas rápidas', 'Promoções e ofertas', 'Depoimentos de clientes'] },
      { key: 'style', label: 'Estilo de edição', type: 'select', required: true, options: ['Dinâmico e rápido', 'Elegante e suave', 'Divertido com memes leves'] },
      notesField],
    sortOrder: 203,
  },
  {
    slug: 'capas-destaques-instagram', name: 'Capas e destaques do Instagram', category: 'redes-sociais',
    shortDescription: 'Perfil organizado e profissional em poucos dias.',
    description: 'Deixamos seu Instagram com cara profissional: foto de perfil tratada, capas dos destaques combinando com a sua marca, bio otimizada com link e destaques organizados (serviços, preços, avaliações, localização).',
    photoUrl: '/loja/itens/capas-destaques-instagram.jpg', icon: 'layout-grid', badge: 'Perfil profissional', billingType: 'one_time',
    priceCents: 7990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'covers',
    benefits: ['Capas de destaques com a sua marca', 'Bio otimizada com chamada para agendar', 'Destaques organizados: serviços, preços e avaliações', 'Foto de perfil tratada', 'Prévia de como fica antes da entrega'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing do seu perfil', 'Veja a prévia das capas com o nome do seu negócio', 'Pague e a produção começa', 'Aprove a prévia no painel', 'Receba os arquivos e o passo a passo para aplicar'],
    briefingSchema: [businessField, instagramField, paletteField,
      { key: 'highlights', label: 'Quais destaques você quer?', type: 'textarea', required: true, hint: 'Ex.: Serviços, Preços, Antes e depois, Avaliações, Localização' },
      notesField],
    sortOrder: 204,
  },
  {
    slug: 'miniaturas-youtube', name: 'Miniaturas para YouTube', category: 'redes-sociais',
    shortDescription: '5 capas de vídeo que fazem o público clicar.',
    description: 'Capas de vídeo (thumbnails) criadas para chamar atenção no YouTube: rosto expressivo, texto grande e cores que destacam na tela do celular. Pacote com 5 miniaturas no estilo do seu canal, com prévia para aprovar antes da entrega.',
    photoUrl: '/loja/itens/miniaturas-youtube.jpg', icon: 'youtube', badge: 'Pacote com 5 capas', billingType: 'one_time',
    priceCents: 9990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'thumbnails',
    benefits: ['5 miniaturas em alta qualidade (1280×720)', 'Texto grande e legível no celular', 'Estilo consistente com o seu canal', 'Prévia para aprovar antes da entrega', '1 rodada de ajuste incluída'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing do seu canal', 'Veja a prévia das capas com os títulos dos seus vídeos', 'Pague e a produção começa', 'Aprove a prévia no painel', 'Receba as 5 miniaturas prontas para subir'],
    briefingSchema: [
      { key: 'channelName', label: 'Nome do canal', type: 'text', required: true },
      { key: 'niche', label: 'Tema do canal', type: 'text', required: true, hint: 'Ex.: beleza, culinária, finanças' },
      { key: 'titles', label: 'Títulos dos 5 vídeos', type: 'textarea', required: true, hint: 'Um título por linha' },
      { key: 'palette', label: 'Cores principais', type: 'select', required: true, options: ['Vermelho e amarelo', 'Azul e branco', 'Roxo e rosa', 'Preto e dourado', 'Outra (descreva nas observações)'] },
      notesField],
    sortOrder: 205,
  },
  {
    slug: 'catalogo-whatsapp', name: 'Catálogo do WhatsApp Business montado', category: 'whatsapp',
    shortDescription: 'Seus produtos e serviços organizados no WhatsApp, prontos para vender.',
    description: 'Montamos o catálogo completo do seu WhatsApp Business: produtos e serviços com foto, descrição e preço, mensagens de saudação e ausência configuradas e respostas rápidas para as perguntas mais comuns.',
    photoUrl: '/loja/itens/catalogo-whatsapp.jpg', icon: 'message-circle', badge: 'Pronto para vender no WhatsApp', billingType: 'one_time',
    priceCents: 14990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'whatsapp-catalog',
    benefits: ['Catálogo com foto, descrição e preço de cada item', 'Mensagem de saudação automática', 'Mensagem de ausência fora do horário', 'Respostas rápidas para perguntas comuns', 'Prévia de como fica antes da entrega'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing com seus produtos/serviços', 'Veja a prévia do catálogo montado', 'Pague e a montagem começa', 'Aprove a prévia no painel', 'Receba o passo a passo e o catálogo pronto no seu WhatsApp'],
    briefingSchema: [businessField, { ...whatsappField, label: 'Número do WhatsApp Business' },
      { key: 'items', label: 'Produtos/serviços do catálogo', type: 'textarea', required: true, hint: 'Um por linha: nome — preço. Ex.: Escova progressiva — R$ 149' },
      { key: 'hours', label: 'Horário de atendimento', type: 'text', required: true, hint: 'Ex.: seg a sáb, 9h às 19h' },
      notesField],
    sortOrder: 206,
  },
  {
    slug: 'bot-atendimento-whatsapp', name: 'Bot de atendimento no WhatsApp', category: 'whatsapp',
    shortDescription: 'Atendimento automático que responde e agenda no seu WhatsApp.',
    description: 'Um atendente automático no seu WhatsApp que responde na hora, apresenta seus serviços e preços, agenda horários e confirma presença — mesmo fora do horário comercial. Funciona junto do seu site Nextia e você acompanha tudo no painel.',
    photoUrl: '/loja/itens/bot-atendimento-whatsapp.jpg', icon: 'bot', badge: 'Atende 24h · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 4900, oneTimePriceCents: 0, deliveryDays: 2, adjustmentsIncluded: 2, previewKind: 'bot-chat',
    benefits: ['Responde clientes na hora, 24h por dia', 'Apresenta serviços e preços automaticamente', 'Agenda e confirma horários', 'Você assume a conversa quando quiser', 'Ativado junto do seu site Nextia'],
    monthlyIncludes: ['Bot ativo no seu WhatsApp', 'Respostas treinadas com seus serviços e preços', 'Agendamento e confirmação automáticos', 'Ajustes de respostas quando precisar'],
    flowSteps: FLOW_RECURRING('Bot ativo atendendo seus clientes'),
    briefingSchema: [businessField, { ...whatsappField, label: 'Número do WhatsApp' },
      { key: 'services', label: 'Serviços e preços para o bot responder', type: 'textarea', required: true },
      { key: 'hours', label: 'Horário de atendimento humano', type: 'text', required: true },
      notesField],
    addonCode: 'addon-bot-whatsapp',
    requiresSite: true,
    sortOrder: 207,
  },
  {
    slug: 'textos-promocao-whatsapp', name: 'Textos de promoção para WhatsApp', category: 'whatsapp',
    shortDescription: '10 mensagens prontas para vender mais no WhatsApp.',
    description: 'Dez mensagens de promoção escritas para o seu negócio, prontas para copiar e enviar: ofertas da semana, vagas abertas, datas comemorativas, retorno de cliente sumido e mais.',
    photoUrl: '/loja/itens/textos-promocao-whatsapp.jpg', icon: 'megaphone', badge: '10 mensagens prontas', billingType: 'one_time',
    priceCents: 7990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 2, adjustmentsIncluded: 2, previewKind: 'promo-texts',
    benefits: ['10 mensagens prontas para copiar e enviar', 'Promoções, vagas e datas comemorativas', 'Texto curto e direto, sem parecer spam', 'Com chamada para agendar no final', 'Prévia de 3 mensagens antes da entrega'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing das suas promoções', 'Veja a prévia de 3 mensagens geradas', 'Pague e escrevemos as 10 mensagens', 'Aprove a prévia no painel', 'Receba o arquivo com todas as mensagens'],
    briefingSchema: [businessField,
      { key: 'services', label: 'Serviços/produtos em promoção', type: 'textarea', required: true },
      { key: 'offer', label: 'Oferta principal (se tiver)', type: 'text', required: false, hint: 'Ex.: 20% off na progressiva até sábado' },
      { key: 'tone', label: 'Tom das mensagens', type: 'select', required: true, options: ['Amigável e próximo', 'Direto e promocional', 'Elegante e fino'] },
      notesField],
    sortOrder: 208,
  },
  {
    slug: 'tabela-precos', name: 'Tabela de preços profissional', category: 'design-marca',
    shortDescription: 'Seus serviços e preços bonitos e claros, prontos para enviar.',
    description: 'Uma tabela de preços com visual profissional do seu negócio: serviços organizados por categoria, preços claros e sua marca em destaque. Você recebe em PDF e imagem, pronta para enviar no WhatsApp, postar no Instagram e imprimir para o balcão.',
    photoUrl: '/loja/itens/tabela-precos.jpg', icon: 'list', badge: 'PDF + imagem', billingType: 'one_time',
    priceCents: 9990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'price-table',
    benefits: ['Serviços organizados por categoria', 'Visual com a identidade do seu negócio', 'PDF para imprimir + imagem para WhatsApp', 'Prévia ao vivo com seus serviços e preços', '1 rodada de ajuste incluída'],
    monthlyIncludes: [],
    flowSteps: ['Digite seus serviços e preços no briefing', 'Veja a prévia da tabela montada na hora', 'Pague e a produção começa', 'Aprove a prévia no painel', 'Receba PDF e imagem prontos para usar'],
    briefingSchema: [businessField, paletteField,
      { key: 'items', label: 'Serviços e preços', type: 'textarea', required: true, hint: 'Um por linha: serviço — preço. Ex.: Corte feminino — R$ 60' },
      notesField],
    sortOrder: 209,
  },
  {
    slug: 'cardapio-digital', name: 'Cardápio digital com QR Code', category: 'design-marca',
    shortDescription: 'Cardápio no celular do cliente, sem imprimir de novo a cada mudança.',
    description: 'Cardápio digital completo para o seu restaurante ou lanchonete: categorias, fotos, preços e botão de pedido no WhatsApp. O cliente escaneia o QR Code da mesa e vê tudo no celular. Mudou o preço? Atualizamos para você — sem reimprimir nada.',
    photoUrl: '/loja/itens/cardapio-digital.jpg', icon: 'qr-code', badge: 'QR Code para as mesas', billingType: 'recurring',
    priceCents: 14990, monthlyCents: 1990, oneTimePriceCents: 0, deliveryDays: 4, adjustmentsIncluded: 2, previewKind: 'menu',
    benefits: ['Cardápio completo com categorias e fotos', 'QR Code pronto para imprimir e colar nas mesas', 'Botão de pedido direto no WhatsApp', 'Atualizações de preço inclusas na mensalidade', 'Prévia do cardápio antes da entrega'],
    monthlyIncludes: ['Cardápio no ar 24h', 'Atualizações de itens e preços', 'QR Code ativo para as mesas', 'Suporte quando precisar'],
    flowSteps: ['Responda o briefing com os itens do cardápio', 'Veja a prévia do cardápio montado', 'Pague a montagem + 1ª mensalidade', 'Aprove a prévia no painel', 'Receba o link, o QR Code e o cardápio no ar'],
    briefingSchema: [{ ...businessField, label: 'Nome do restaurante/lanchonete' },
      { key: 'palette', label: 'Cores da sua marca', type: 'select', required: true, options: ['Vermelho e amarelo', 'Preto e dourado', 'Verde natural', 'Roxo e rosa', 'Outra (descreva nas observações)'] },
      { key: 'items', label: 'Itens do cardápio', type: 'textarea', required: true, hint: 'Um por linha: item — preço. Ex.: X-Burger — R$ 25' },
      { ...whatsappField, label: 'WhatsApp para pedidos' },
      notesField],
    sortOrder: 210,
  },
  {
    slug: 'identidade-visual', name: 'Identidade visual completa', category: 'design-marca',
    shortDescription: 'Logo, cores e fontes: a marca completa do seu negócio.',
    description: 'A identidade completa da sua marca: logotipo profissional, paleta de cores, fontes oficiais e aplicações prontas (avatar, capa de Instagram, assinatura). Tudo em um manual simples para você usar a marca do jeito certo em todo lugar.',
    photoUrl: '/loja/itens/identidade-visual.jpg', icon: 'palette', badge: 'Marca completa', billingType: 'one_time',
    priceCents: 29990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 7, adjustmentsIncluded: 2, previewKind: 'identity',
    benefits: ['Logotipo profissional exclusivo', 'Paleta de cores e fontes oficiais', 'Aplicações: avatar, capa e assinatura', 'Manual simples de uso da marca', 'Arquivos em PNG, SVG e PDF', '2 rodadas de ajuste incluídas'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing da sua marca', 'Veja a prévia dos conceitos e da paleta', 'Pague e a criação começa', 'Aprove a prévia no painel', 'Receba o kit completo da marca'],
    briefingSchema: [businessField,
      { key: 'segment', label: 'Ramo do negócio', type: 'text', required: true, hint: 'Ex.: salão de beleza, barbearia, loja de roupas' },
      { key: 'style', label: 'Estilo da marca', type: 'select', required: true, options: ['Moderno e simples', 'Elegante e fino', 'Divertido e colorido', 'Clássico e sério'] },
      { ...paletteField, label: 'Cores que você gosta' },
      notesField],
    sortOrder: 211,
  },
  {
    slug: 'arte-anuncio', name: 'Arte para anúncio', category: 'design-marca',
    shortDescription: '3 criativos prontos para anunciar no Instagram e no Google.',
    description: 'Três artes de anúncio criadas para vender: imagem chamativa, oferta clara e chamada para agendar ou comprar. Nos formatos certos para Instagram (feed e stories) e Google.',
    photoUrl: '/loja/itens/arte-anuncio.jpg', icon: 'megaphone', badge: '3 criativos prontos', billingType: 'one_time',
    priceCents: 12990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'ad-creatives',
    benefits: ['3 criativos nos formatos de anúncio', 'Feed, stories e Google', 'Oferta e chamada bem destacadas', 'Prévia para aprovar antes da entrega', '1 rodada de ajuste incluída'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing da sua oferta', 'Veja a prévia dos criativos com sua oferta', 'Pague e a criação começa', 'Aprove a prévia no painel', 'Receba os arquivos prontos para anunciar'],
    briefingSchema: [businessField,
      { key: 'offer', label: 'Qual é a oferta do anúncio?', type: 'text', required: true, hint: 'Ex.: Progressiva R$ 99 só esta semana' },
      { key: 'audience', label: 'Para quem é o anúncio?', type: 'text', required: true, hint: 'Ex.: mulheres do bairro, 25 a 45 anos' },
      paletteField, notesField],
    sortOrder: 212,
  },
  {
    slug: 'cartao-avaliacao-google', name: 'Cartão de avaliação do Google', category: 'google-avaliacoes',
    shortDescription: 'QR Code para o cliente avaliar seu negócio em segundos.',
    description: 'Um cartão bonito com QR Code que leva direto para a avaliação do seu negócio no Google. Você coloca no balcão ou entrega após o atendimento: o cliente escaneia, dá as estrelas e pronto.',
    photoUrl: '/loja/itens/cartao-avaliacao-google.jpg', icon: 'star', badge: 'Mais estrelas no Google', billingType: 'one_time',
    priceCents: 5990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 2, adjustmentsIncluded: 2, previewKind: 'google-card',
    benefits: ['Cartão com QR Code para avaliação', 'Arte pronta para imprimir (frente e verso)', 'Versão digital para enviar no WhatsApp', 'Texto curto que incentiva a avaliação', 'Prévia do cartão antes da entrega'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing do seu negócio', 'Veja a prévia do cartão com QR Code', 'Pague e a criação começa', 'Aprove a prévia no painel', 'Receba a arte pronta para imprimir e enviar'],
    briefingSchema: [businessField,
      { key: 'googleLink', label: 'Link do seu perfil no Google (se tiver)', type: 'text', required: false, hint: 'Se não tiver, criamos o caminho com o Google Meu Negócio' },
      paletteField, notesField],
    sortOrder: 213,
  },
  {
    slug: 'seo-local', name: 'SEO local e auditoria do Google', category: 'google-avaliacoes',
    shortDescription: 'Descubra por que o concorrente aparece antes de você no Google.',
    description: 'Auditoria completa da sua presença no Google: perfil da empresa, avaliações, fotos, categorias, site e concorrentes da sua cidade. Você recebe um relatório claro do que está segurando seu negócio — e a Nextia já corrige os pontos principais do seu perfil.',
    photoUrl: '/loja/itens/seo-local.jpg', icon: 'search', badge: 'Relatório + correções', billingType: 'one_time',
    priceCents: 19990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 5, adjustmentsIncluded: 2, previewKind: 'seo-report',
    benefits: ['Auditoria do perfil no Google e no Maps', 'Análise dos concorrentes da sua cidade', 'Correções principais aplicadas no perfil', 'Relatório claro do que melhorar', 'Plano de ação para subir nas buscas'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing do seu negócio e cidade', 'Veja a prévia de como é o relatório', 'Pague e a auditoria começa', 'Receba o relatório no painel', 'Correções aplicadas e plano de ação entregue'],
    briefingSchema: [businessField,
      { key: 'city', label: 'Cidade e bairro', type: 'text', required: true },
      { key: 'category', label: 'Categoria do negócio', type: 'text', required: true, hint: 'Ex.: salão de beleza, barbearia, pizzaria' },
      { key: 'googleLink', label: 'Link do perfil no Google (se tiver)', type: 'text', required: false },
      notesField],
    sortOrder: 214,
  },
  {
    slug: 'respostas-avaliacoes', name: 'Respostas a avaliações do Google', category: 'google-avaliacoes',
    shortDescription: 'Toda avaliação respondida com educação, todo mês.',
    description: 'A Nextia responde as avaliações do seu negócio no Google com textos educados e profissionais — agradecendo os elogios e tratando críticas com cuidado para proteger sua reputação.',
    photoUrl: '/loja/itens/respostas-avaliacoes.jpg', icon: 'star', badge: 'Reputação cuidada · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 7990, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'reviews',
    benefits: ['Respostas a todas as avaliações do mês', 'Elogios agradecidos com simpatia', 'Críticas tratadas com cuidado e educação', 'Textos no tom do seu negócio', 'Resumo mensal das avaliações'],
    monthlyIncludes: ['Respostas às avaliações do mês', 'Resumo: nota média e temas mais citados', 'Sugestões de melhoria a partir das críticas'],
    flowSteps: FLOW_RECURRING('Resumo mensal com sua nota e evolução'),
    briefingSchema: [businessField,
      { key: 'googleLink', label: 'Link do perfil no Google', type: 'text', required: true },
      { key: 'tone', label: 'Tom das respostas', type: 'select', required: true, options: ['Amigável e próximo', 'Formal e profissional', 'Divertido e leve'] },
      notesField],
    sortOrder: 215,
  },
  {
    slug: 'pagina-campanha', name: 'Página de campanha', category: 'sites-vendas',
    shortDescription: 'Uma página focada em uma oferta, pronta para o seu anúncio.',
    description: 'Uma página de vendas focada em uma única oferta: título forte, benefícios, prova social e botão direto para agendar ou comprar no WhatsApp. É a página certa para ligar nos seus anúncios do Instagram e do Google.',
    photoUrl: '/loja/itens/pagina-campanha.jpg', icon: 'rocket', badge: 'Pronta para anunciar', billingType: 'one_time',
    priceCents: 24990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 5, adjustmentsIncluded: 2, previewKind: 'campaign-page',
    benefits: ['Página focada em uma oferta só', 'Botão direto para WhatsApp/agendamento', 'Prévia da página com sua oferta antes da entrega', 'Endereço próprio (seunegocio.nextia.dev.br/campanha)', '1 rodada de ajuste incluída'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing da sua oferta', 'Veja a prévia da página montada', 'Pague e a criação começa', 'Aprove a prévia no painel', 'Página no ar, pronta para o anúncio'],
    briefingSchema: [businessField,
      { key: 'offer', label: 'Qual é a oferta da campanha?', type: 'text', required: true, hint: 'Ex.: Primeira progressiva por R$ 99' },
      { key: 'benefits', label: 'Benefícios da oferta', type: 'textarea', required: true, hint: 'Um por linha' },
      { ...whatsappField, label: 'WhatsApp para agendar/comprar' },
      paletteField, notesField],
    sortOrder: 216,
  },
  {
    slug: 'loja-instagram-whatsapp', name: 'Loja no Instagram e WhatsApp', category: 'sites-vendas',
    shortDescription: 'Sua vitrine de produtos com pedido direto no WhatsApp.',
    description: 'Uma vitrine online dos seus produtos com foto, preço e botão de pedido que cai direto no seu WhatsApp — link perfeito para a bio do Instagram. Sem mensalidade de marketplace e sem taxa por venda.',
    photoUrl: '/loja/itens/loja-instagram-whatsapp.jpg', icon: 'shopping-bag', badge: 'Sem taxa por venda', billingType: 'one_time',
    priceCents: 19990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 4, adjustmentsIncluded: 2, previewKind: 'storefront',
    benefits: ['Vitrine com foto e preço dos produtos', 'Pedido direto no seu WhatsApp', 'Link pronto para a bio do Instagram', 'Sem taxa por venda', 'Prévia da vitrine antes da entrega'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing com seus produtos', 'Veja a prévia da vitrine montada', 'Pague e a montagem começa', 'Aprove a prévia no painel', 'Vitrine no ar com link para a bio'],
    briefingSchema: [{ ...businessField, label: 'Nome da sua loja' },
      { key: 'products', label: 'Produtos da vitrine', type: 'textarea', required: true, hint: 'Um por linha: produto — preço' },
      { ...whatsappField, label: 'WhatsApp para pedidos' },
      paletteField, notesField],
    sortOrder: 217,
  },
  {
    slug: 'otimizacao-velocidade', name: 'Otimização de velocidade do site', category: 'sites-vendas',
    shortDescription: 'Seu site rápido de verdade — cliente não espera site lento.',
    description: 'Site lento perde cliente e posição no Google. Fazemos a otimização completa do seu site atual: imagens, cache, carregamento e ajustes técnicos, com relatório de antes e depois mostrando o ganho de velocidade.',
    photoUrl: '/loja/itens/otimizacao-velocidade.jpg', icon: 'gauge', badge: 'Antes e depois medidos', billingType: 'one_time',
    priceCents: 14990, monthlyCents: 0, oneTimePriceCents: 0, deliveryDays: 4, adjustmentsIncluded: 2, previewKind: 'speed-report',
    benefits: ['Medição de velocidade antes e depois', 'Otimização de imagens e cache', 'Ajustes técnicos de carregamento', 'Relatório claro do ganho obtido', 'Site rápido no celular do cliente'],
    monthlyIncludes: [],
    flowSteps: ['Responda o briefing com o endereço do site', 'Veja a prévia de como é o relatório', 'Pague e a otimização começa', 'Receba o relatório antes/depois no painel', 'Site rápido e medido'],
    briefingSchema: [
      { key: 'siteUrl', label: 'Endereço do seu site', type: 'text', required: true, hint: 'Ex.: www.seunegocio.com.br' },
      { key: 'platform', label: 'Onde o site foi feito?', type: 'select', required: true, options: ['WordPress', 'Wix', 'Outro construtor', 'Não sei'] },
      { key: 'problem', label: 'Qual o problema principal?', type: 'select', required: true, options: ['Demora para abrir no celular', 'Demora para abrir no computador', 'Google reclama da velocidade', 'Não sei, só quero mais rápido'] },
      notesField],
    sortOrder: 218,
  },
  {
    slug: 'atendente-ia-site', name: 'Atendente de IA no seu site', category: 'ia-automacao',
    shortDescription: 'Um atendente inteligente no seu site, respondendo 24h.',
    description: 'Um atendente de inteligência artificial instalado no seu site, treinado com os serviços, preços e horários do seu negócio. Ele responde dúvidas na hora, apresenta seus serviços e direciona para o agendamento — mesmo de madrugada.',
    photoUrl: '/loja/itens/atendente-ia-site.jpg', icon: 'bot', badge: 'Atende 24h · com IA', billingType: 'recurring',
    priceCents: 9990, monthlyCents: 3990, oneTimePriceCents: 0, deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'ai-chat',
    benefits: ['Atendente de IA treinado com seu negócio', 'Responde dúvidas 24h por dia', 'Direciona para agendamento e WhatsApp', 'Você acompanha as conversas no painel', 'Prévia de conversa antes da entrega'],
    monthlyIncludes: ['Atendente de IA ativo no site', 'Treinamento atualizado com seus serviços', 'Acompanhamento das conversas no painel', 'Ajustes de respostas quando precisar'],
    flowSteps: ['Responda o briefing do seu negócio', 'Veja a prévia de uma conversa do atendente', 'Pague a instalação + 1ª mensalidade', 'Teste e aprove as respostas', 'Atendente ativo no seu site'],
    briefingSchema: [businessField,
      { key: 'services', label: 'Serviços e preços para o atendente responder', type: 'textarea', required: true },
      { key: 'hours', label: 'Horários de funcionamento', type: 'text', required: true },
      { ...whatsappField, label: 'WhatsApp para direcionar clientes' },
      notesField],
    sortOrder: 219,
  },
  {
    slug: 'lembretes-whatsapp', name: 'Automação de lembretes no WhatsApp', category: 'ia-automacao',
    shortDescription: 'Confirmação e lembrete automáticos: menos faltas na agenda.',
    description: 'Confirmação de agendamento e lembrete automático no WhatsApp do cliente: ele confirma presença com um toque e você reduz faltas e horários vagos. Funciona junto da sua agenda Nextia.',
    photoUrl: '/loja/itens/lembretes-whatsapp.jpg', icon: 'bell-ring', badge: 'Menos faltas · recorrente', billingType: 'recurring',
    priceCents: 0, monthlyCents: 2990, oneTimePriceCents: 0, deliveryDays: 2, adjustmentsIncluded: 2, previewKind: 'reminders',
    benefits: ['Confirmação automática ao agendar', 'Lembrete no dia anterior e no dia', 'Cliente confirma com um toque', 'Menos faltas e horários vagos', 'Acompanhamento no painel'],
    monthlyIncludes: ['Confirmações automáticas ativas', 'Lembretes no dia anterior e no dia', 'Relatório de confirmações e faltas'],
    flowSteps: FLOW_RECURRING('Lembretes trabalhando pela sua agenda'),
    briefingSchema: [businessField, { ...whatsappField, label: 'Número do WhatsApp' },
      { key: 'reminderWhen', label: 'Quando lembrar o cliente?', type: 'select', required: true, options: ['1 dia antes e no dia', 'Só 1 dia antes', 'Só no dia, pela manhã'] },
      { key: 'tone', label: 'Tom das mensagens', type: 'select', required: true, options: ['Amigável e próximo', 'Direto e curto', 'Elegante e fino'] },
      notesField],
    sortOrder: 220,
  },
  {
    slug: 'anuncio-video-curto', name: 'Anúncio em vídeo curto', category: 'redes-sociais',
    shortDescription: 'Vídeo de 15–30s da sua promoção, pronto para Reels e Stories.',
    description: 'Um vídeo curto e direto da sua promoção ou serviço, criado com IA e edição profissional: abertura que prende atenção, oferta clara e chamada para o seu WhatsApp. Você aprova o roteiro e a primeira versão antes da entrega final em MP4. Escolha 1 vídeo avulso ou o pacote mensal com 4 vídeos.',
    photoUrl: '/loja/itens/anuncio-video-curto.jpg', icon: 'clapperboard', badge: 'Vídeo que vende', billingType: 'recurring',
    priceCents: 0, monthlyCents: 39900, oneTimePriceCents: 14990, oneTimeLabel: '1 vídeo avulso', deliveryDays: 3, adjustmentsIncluded: 2, previewKind: 'video-ad',
    benefits: ['Vídeo de 15–30s da sua promoção ou serviço', 'Formatos Reels e Stories (9:16)', 'Roteiro aprovado por você antes da produção', 'Chamada direta para o seu WhatsApp', 'Entrega em MP4 pronto para anunciar'],
    monthlyIncludes: ['4 vídeos de anúncio por mês', 'Roteiro de cada vídeo para aprovação', 'Formatos Reels e Stories', '1 rodada de ajuste por vídeo'],
    flowSteps: ['Responda o briefing da sua promoção', 'Aprove o roteiro do vídeo', 'Pague e a produção começa', 'Aprove a primeira versão no painel', 'Receba o MP4 pronto para anunciar'],
    briefingSchema: [businessField,
      { key: 'offer', label: 'Qual é a promoção/serviço do vídeo?', type: 'text', required: true, hint: 'Ex.: Progressiva R$ 99 só esta semana' },
      { key: 'mediaSource', label: 'Fotos/vídeos do anúncio', type: 'select', required: true, options: ['Vou enviar minhas fotos/vídeos', 'Gerem com IA para mim', 'Mistura dos dois'] },
      { key: 'offerText', label: 'Texto da oferta (o que deve aparecer/falar)', type: 'textarea', required: true },
      { ...whatsappField, label: 'WhatsApp da chamada final' },
      { key: 'style', label: 'Estilo do vídeo', type: 'select', required: true, options: ['Dinâmico e chamativo', 'Elegante e fino', 'Divertido e leve'] },
      notesField],
    sortOrder: 221,
  },
  {
    slug: 'organizacao-financeira', name: 'Organização financeira em planilha', category: 'gestao-organizacao',
    shortDescription: 'Seu fluxo de caixa organizado: entradas, saídas e resumo do mês.',
    description: 'Montamos a planilha de fluxo de caixa do seu negócio a partir dos dados que você enviar: entradas e saídas, contas a pagar e a receber e um resumo mensal claro de quanto entrou, quanto saiu e quanto sobrou. Você recebe a planilha pronta com um guia rápido de uso — e pode contratar a atualização mensal para a Nextia manter tudo em dia.',
    photoUrl: '/loja/itens/organizacao-financeira.jpg', icon: 'calculator', badge: 'Fluxo de caixa organizado', billingType: 'recurring',
    priceCents: 19990, monthlyCents: 7990, oneTimePriceCents: 19990, oneTimeLabel: 'Só a montagem da planilha', deliveryDays: 4, adjustmentsIncluded: 2, previewKind: 'finance-sheet',
    benefits: ['Planilha de fluxo de caixa pronta para usar', 'Entradas, saídas e contas a pagar/receber', 'Resumo mensal: entrou, saiu, sobrou', 'Guia rápido de uso em linguagem simples', 'Prévia com modelo do seu segmento antes da entrega'],
    monthlyIncludes: ['Atualização mensal da planilha com seus dados', 'Resumo do mês comentado', 'Contas a pagar/receber em dia'],
    flowSteps: ['Responda o briefing de como você controla hoje', 'Veja a prévia do modelo com dados de exemplo', 'Pague a montagem (e a mensalidade, se quiser atualização)', 'Envie seus dados e aprove a prévia', 'Receba a planilha pronta + guia de uso'],
    briefingSchema: [businessField,
      { key: 'segment', label: 'Ramo do negócio', type: 'text', required: true, hint: 'Ex.: salão de beleza, loja de roupas' },
      { key: 'currentControl', label: 'Como você controla o dinheiro hoje?', type: 'select', required: true, options: ['Caderno ou papel', 'Planilha simples', 'Aplicativo', 'Não controlo'] },
      { key: 'revenues', label: 'Principais receitas (o que entra)', type: 'textarea', required: true, hint: 'Ex.: serviços, venda de produtos, pix, cartão' },
      { key: 'expenses', label: 'Principais despesas (o que sai)', type: 'textarea', required: true, hint: 'Ex.: aluguel, produtos, ajudante, energia' },
      notesField],
    sortOrder: 222,
  },
];

export function findFallbackOwnService(slug: string): OwnServiceData | undefined {
  return FALLBACK_OWN_SERVICES.find((service) => service.slug === slug);
}

/** Chave do rascunho de pedido de serviço próprio (sessionStorage). */
export const OWN_SERVICE_DRAFT_KEY = 'nextia.own-service.draft';

export interface OwnServiceDraftFile {
  name: string;
  mime: string;
  dataBase64: string;
}

export interface OwnServiceDraft {
  slug: string;
  purchaseMode: 'padrao' | 'avulso' | 'mensal';
  briefing: Record<string, string>;
  briefingFiles?: OwnServiceDraftFile[];
  idempotencyKey?: string;
}

export function ownServicePriceSummary(service: OwnServiceData, mode: 'padrao' | 'avulso' | 'mensal') {
  if (mode === 'avulso' && service.oneTimePriceCents > 0) {
    return { setupCents: service.oneTimePriceCents, monthlyCents: 0, totalCents: service.oneTimePriceCents, recurring: false };
  }
  if (service.billingType === 'recurring') {
    return { setupCents: service.priceCents, monthlyCents: service.monthlyCents, totalCents: service.priceCents + service.monthlyCents, recurring: true };
  }
  return { setupCents: service.priceCents, monthlyCents: 0, totalCents: service.priceCents, recurring: false };
}
