import { useRef, useState, type CSSProperties } from 'react';
import {
  Award,
  CalendarCheck,
  Check,
  Clock,
  Crown,
  Gem,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  Scissors,
  Sparkles,
  Star,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { storePhoto } from '../../data/storePhotos';
import PreviewFlow, { FLOW_CTA, previewFlowKind, type PreviewFlowRequest } from './PreviewFlows';
import type { StoreSegment, StoreTemplate, StoreTemplateIconSet } from '../../data/storeCatalog';

export interface SiteServiceContent {
  name: string;
  description: string;
  priceLabel: string;
}

export interface SiteHoursContent {
  days: string;
  time: string;
}

export interface SiteContent {
  businessName: string;
  headline: string;
  subheadline: string;
  services: SiteServiceContent[];
  hours: SiteHoursContent[];
  phone: string;
  address: string;
  about: string;
}

// Conteúdo de exemplo por segmento (dados fictícios, rotulados na prévia).
const EXAMPLE_CONTENT: Record<string, SiteContent> = {
  saloes: {
    businessName: 'Studio Exemplo',
    headline: 'Cabelo bonito sem esperar na fila do WhatsApp',
    subheadline: 'Agende online em menos de 1 minuto: escolha o serviço, a profissional e o horário.',
    services: [
      { name: 'Corte feminino', description: 'Corte com lavagem e finalização.', priceLabel: 'R$ 70' },
      { name: 'Escova progressiva', description: 'Alinhamento com brilho por até 3 meses.', priceLabel: 'a partir de R$ 180' },
      { name: 'Coloração', description: 'Cor completa com tratamento pós-química.', priceLabel: 'a partir de R$ 150' },
      { name: 'Manicure e pedicure', description: 'Unhas feitas com esmaltação em gel opcional.', priceLabel: 'R$ 55' },
    ],
    hours: [
      { days: 'Terça a sexta', time: '9h às 19h' },
      { days: 'Sábado', time: '8h às 17h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 123 — Centro',
    about: 'Salão completo para você sair renovada, com agenda organizada e lembrete automático do seu horário.',
  },
  barbearia: {
    businessName: 'Barbearia Exemplo',
    headline: 'Corte alinhado, sem espera',
    subheadline: 'Agende seu horário online e chegue direto para a cadeira.',
    services: [
      { name: 'Corte degradê', description: 'Degradê na máquina e tesoura, com acabamento.', priceLabel: 'R$ 40' },
      { name: 'Barba desenhada', description: 'Barba na navalha com toalha quente.', priceLabel: 'R$ 30' },
      { name: 'Combo corte + barba', description: 'O pacote completo da casa.', priceLabel: 'R$ 60' },
      { name: 'Pigmentação', description: 'Cobertura e desenho para realçar o corte.', priceLabel: 'R$ 35' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '9h às 20h' },
      { days: 'Sábado', time: '8h às 18h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Av. Exemplo, 456 — Centro',
    about: 'Barbearia com agendamento online, cerveja gelada e barbeiros especialistas em degradê.',
  },
  'clinica-estetica': {
    businessName: 'Clínica Exemplo',
    headline: 'Sua melhor versão, com avaliação gratuita',
    subheadline: 'Tratamentos faciais e corporais com agendamento online e lembrete no WhatsApp.',
    services: [
      { name: 'Limpeza de pele', description: 'Limpeza profunda com extração e máscara calmante.', priceLabel: 'R$ 120' },
      { name: 'Botox', description: 'Suaviza linhas de expressão com resultado natural.', priceLabel: 'a partir de R$ 890' },
      { name: 'Depilação a laser', description: 'Sessões avulsas ou pacotes por região.', priceLabel: 'a partir de R$ 99/sessão' },
      { name: 'Drenagem linfática', description: 'Sessão de 60 minutos para desinchar e relaxar.', priceLabel: 'R$ 140' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '8h às 19h' },
      { days: 'Sábado', time: '8h às 13h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 789 — Jardim Exemplo',
    about: 'Clínica de estética com equipe especializada e protocolos personalizados para cada pele.',
  },
  'unhas-design': {
    businessName: 'Studio de Unhas Exemplo',
    headline: 'Unhas impecáveis toda semana',
    subheadline: 'Veja os modelos, escolha o seu e agende online em segundos.',
    services: [
      { name: 'Alongamento em gel', description: 'Alongamento com curvatura e acabamento natural.', priceLabel: 'R$ 120' },
      { name: 'Esmaltação em gel', description: 'Cor que dura até 3 semanas sem lascar.', priceLabel: 'R$ 60' },
      { name: 'Nail art', description: 'Desenhos e francesinha personalizados.', priceLabel: 'a partir de R$ 15/unha' },
      { name: 'Spa dos pés', description: 'Hidratação profunda e massagem relaxante.', priceLabel: 'R$ 70' },
    ],
    hours: [
      { days: 'Terça a sábado', time: '9h às 18h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 321 — Centro',
    about: 'Estúdio especializado em alongamento e nail art, com agenda online e retorno garantido.',
  },
  contabilidade: {
    businessName: 'Contábil Exemplo',
    headline: 'Sua empresa em dia, sem dor de cabeça',
    subheadline: 'Contabilidade consultiva para pequenas empresas: abertura, impostos e folha sem burocracia.',
    services: [
      { name: 'Abertura de empresa', description: 'CNPJ pronto com orientação completa de regime.', priceLabel: 'a partir de R$ 499' },
      { name: 'Contabilidade mensal', description: 'Impostos, folha e obrigações sempre em dia.', priceLabel: 'a partir de R$ 299/mês' },
      { name: 'Troca de contador', description: 'Migração sem custo e sem interrupção.', priceLabel: 'Grátis' },
      { name: 'Planejamento tributário', description: 'Análise para pagar menos imposto legalmente.', priceLabel: 'Sob consulta' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '8h às 18h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Av. Exemplo, 1000 — Centro',
    about: 'Escritório contábil digital: você acompanha tudo online e fala com o contador quando precisar.',
  },
  advocacia: {
    businessName: 'Advocacia Exemplo',
    headline: 'Defesa dos seus direitos com atendimento humano',
    subheadline: 'Agende uma primeira conversa e entenda seus direitos sem compromisso.',
    services: [
      { name: 'Direito de família', description: 'Divórcio, guarda e pensão com acolhimento.', priceLabel: 'Primeira conversa gratuita' },
      { name: 'Direito trabalhista', description: 'Verbas rescisórias, horas extras e assédio.', priceLabel: 'Primeira conversa gratuita' },
      { name: 'Contratos e empresas', description: 'Contratos seguros para o seu negócio.', priceLabel: 'Sob consulta' },
      { name: 'Direito do consumidor', description: 'Cobranças indevidas e negativação injusta.', priceLabel: 'Primeira conversa gratuita' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '9h às 18h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 555 — Centro',
    about: 'Escritório com atendimento ético e linguagem clara, em conformidade com as normas da OAB.',
  },
  floricultura: {
    businessName: 'Flores Exemplo',
    headline: 'Flores frescas entregues hoje',
    subheadline: 'Arranjos para todas as datas, com pedido pelo site e entrega no mesmo dia.',
    services: [
      { name: 'Buquê de rosas', description: '12 rosas vermelhas com cartão de mensagem.', priceLabel: 'R$ 129' },
      { name: 'Arranjo de girassóis', description: 'Girassóis frescos em vaso de vidro.', priceLabel: 'R$ 89' },
      { name: 'Cesta de café da manhã', description: 'Flores, frutas e quitutes para presentear.', priceLabel: 'R$ 159' },
      { name: 'Assinatura floral', description: 'Flores novas toda semana na sua casa.', priceLabel: 'R$ 99/mês' },
    ],
    hours: [
      { days: 'Segunda a sábado', time: '8h às 18h' },
      { days: 'Domingo', time: '8h às 12h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 210 — Centro',
    about: 'Floricultura com flores selecionadas diariamente e entrega rápida na cidade.',
  },
  restaurantes: {
    businessName: 'Restaurante Exemplo',
    headline: 'Comida de verdade, direto da nossa cozinha',
    subheadline: 'Veja o cardápio, reserve sua mesa ou peça pelo WhatsApp sem taxa de aplicativo.',
    services: [
      { name: 'Prato do dia', description: 'Receita da casa com acompanhamento completo.', priceLabel: 'R$ 32' },
      { name: 'Pizza artesanal', description: 'Massa de fermentação lenta, forno a lenha.', priceLabel: 'a partir de R$ 49' },
      { name: 'Marmita executiva', description: 'Almoço completo para o dia a dia.', priceLabel: 'R$ 24' },
      { name: 'Sobremesa da casa', description: 'Doce artesanal feito todos os dias.', priceLabel: 'R$ 16' },
    ],
    hours: [
      { days: 'Terça a domingo', time: '11h às 23h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Av. Exemplo, 777 — Centro',
    about: 'Restaurante familiar com cardápio digital, reservas online e delivery próprio.',
  },
  'lojas-varejo': {
    businessName: 'Loja Exemplo',
    headline: 'Novidades toda semana, pertinho de você',
    subheadline: 'Veja os produtos, peça pelo WhatsApp e retire na loja ou receba em casa.',
    services: [
      { name: 'Coleção nova', description: 'Peças selecionadas da estação.', priceLabel: 'a partir de R$ 49' },
      { name: 'Troca fácil', description: 'Troca em até 30 dias, sem burocracia.', priceLabel: 'Grátis' },
      { name: 'Entrega local', description: 'Entrega no mesmo dia na cidade.', priceLabel: 'R$ 9,90' },
      { name: 'Clube de vantagens', description: 'Descontos exclusivos para clientes cadastrados.', priceLabel: 'Grátis' },
    ],
    hours: [
      { days: 'Segunda a sábado', time: '9h às 19h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 888 — Centro',
    about: 'Loja com vitrine online atualizada toda semana e atendimento pelo WhatsApp.',
  },
  'clinicas-saude': {
    businessName: 'Clínica Saúde Exemplo',
    headline: 'Cuidado completo para você e sua família',
    subheadline: 'Agende consultas online e receba a confirmação automática no WhatsApp.',
    services: [
      { name: 'Clínica geral', description: 'Consulta completa com solicitação de exames.', priceLabel: 'Convênios e particular' },
      { name: 'Pediatria', description: 'Acompanhamento do crescimento e vacinas.', priceLabel: 'Convênios e particular' },
      { name: 'Fisioterapia', description: 'Sessões de reabilitação e fortalecimento.', priceLabel: 'a partir de R$ 90/sessão' },
      { name: 'Check-up anual', description: 'Avaliação completa preventiva.', priceLabel: 'Sob consulta' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '7h às 19h' },
      { days: 'Sábado', time: '7h às 12h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Av. Exemplo, 1500 — Jardim Exemplo',
    about: 'Clínica com várias especialidades, convênios atendidos e agendamento online.',
  },
  'pet-shops': {
    businessName: 'Pet Exemplo',
    headline: 'Seu pet limpo, cheiroso e feliz',
    subheadline: 'Agende banho e tosa online e receba o lembrete de vacinas no WhatsApp.',
    services: [
      { name: 'Banho completo', description: 'Banho, secagem e perfume para cães e gatos.', priceLabel: 'a partir de R$ 45' },
      { name: 'Tosa higiênica', description: 'Tosa com acabamento e corte de unhas.', priceLabel: 'a partir de R$ 60' },
      { name: 'Taxi dog', description: 'Buscamos e levamos seu pet com segurança.', priceLabel: 'R$ 20' },
      { name: 'Ração e petiscos', description: 'Entrega de ração no mesmo dia.', priceLabel: 'a partir de R$ 29' },
    ],
    hours: [
      { days: 'Segunda a sábado', time: '8h às 18h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Rua Exemplo, 430 — Centro',
    about: 'Pet shop com agendamento online, equipe que ama animais e entrega de ração.',
  },
  academias: {
    businessName: 'Academia Exemplo',
    headline: 'Comece hoje, sem taxa de matrícula',
    subheadline: 'Planos flexíveis, aulas todos os dias e matrícula 100% online.',
    services: [
      { name: 'Musculação', description: 'Treino com acompanhamento de professores.', priceLabel: 'R$ 99/mês' },
      { name: 'Aulas coletivas', description: 'Funcional, spinning e dança inclusos.', priceLabel: 'Incluso no plano' },
      { name: 'Personal trainer', description: 'Treino individualizado com avaliação física.', priceLabel: 'a partir de R$ 250/mês' },
      { name: 'Aula experimental', description: 'Conheça a academia sem compromisso.', priceLabel: 'Grátis' },
    ],
    hours: [
      { days: 'Segunda a sexta', time: '5h30 às 23h' },
      { days: 'Sábado', time: '8h às 14h' },
    ],
    phone: '(14) 99999-0000',
    address: 'Av. Exemplo, 2000 — Centro',
    about: 'Academia completa com matrícula online e grade de aulas para todos os ritmos.',
  },
};

export function defaultSiteContent(segmentSlug: string, segmentLabel?: string): SiteContent {
  return (
    EXAMPLE_CONTENT[segmentSlug] || {
      businessName: segmentLabel ? `${segmentLabel} Exemplo` : 'Seu Negócio Exemplo',
      headline: 'Bem-vindo ao nosso site',
      subheadline: 'Conheça nossos serviços e fale com a gente pelo WhatsApp.',
      services: [
        { name: 'Serviço principal', description: 'Descrição do seu serviço mais procurado.', priceLabel: 'Sob consulta' },
        { name: 'Atendimento personalizado', description: 'Atendimento feito sob medida para você.', priceLabel: 'Sob consulta' },
        { name: 'Agendamento online', description: 'Escolha o melhor horário sem sair de casa.', priceLabel: 'Grátis' },
        { name: 'Suporte pelo WhatsApp', description: 'Tire dúvidas e peça orçamento rápido.', priceLabel: 'Grátis' },
      ],
      hours: [{ days: 'Segunda a sexta', time: '9h às 18h' }],
      phone: '(14) 99999-0000',
      address: 'Rua Exemplo, 123 — Centro',
      about: 'Um site profissional para o seu negócio aparecer no Google e receber clientes todos os dias.',
    }
  );
}

// Conjuntos de ícones por iconSet (lucide-react).
const ICON_SETS: Record<StoreTemplateIconSet, { icons: LucideIcon[]; strokeWidth: number; filled: boolean; goldSeal: boolean }> = {
  classico: { icons: [Scissors, Heart, Star, Sparkles], strokeWidth: 2.4, filled: true, goldSeal: false },
  moderno: { icons: [Zap, CalendarCheck, MessageCircle, MapPin], strokeWidth: 1.5, filled: false, goldSeal: false },
  minimalista: { icons: [Check, Clock, Phone, MapPin], strokeWidth: 1.8, filled: false, goldSeal: false },
  premium: { icons: [Crown, Gem, Award, Sparkles], strokeWidth: 2, filled: false, goldSeal: true },
};

interface SiteRendererProps {
  template: StoreTemplate;
  segment?: StoreSegment | null;
  /** Conteúdo real do cliente; vazio usa o exemplo do segmento (rotulado). */
  content?: Partial<SiteContent> | null;
  /** Miniatura para galeria: textos menores e capa mais baixa. */
  compact?: boolean;
  /** Mostra o selo de dados de exemplo (prévia pública). */
  showExampleBadge?: boolean;
  /** Prévia viva: botões, agendamento/pedido/orçamento e contato funcionam. */
  interactive?: boolean;
}

export default function SiteRenderer({ template, segment, content, compact = false, showExampleBadge = true, interactive = false }: SiteRendererProps) {
  const fallback = defaultSiteContent(template.segmentSlug, segment?.label);
  const site: SiteContent = {
    ...fallback,
    ...(content || {}),
    services: content?.services && content.services.length > 0 ? content.services : fallback.services,
    hours: content?.hours && content.hours.length > 0 ? content.hours : fallback.hours,
  };
  const usingExample = !content || Object.keys(content).length === 0;
  const palette = template.palette;
  const iconSet = ICON_SETS[template.iconSet] || ICON_SETS.moderno;
  const cover = storePhoto(template.coverPhotoUrl);
  const kind = previewFlowKind(template.segmentSlug);
  const cta = FLOW_CTA[kind];
  const [flow, setFlow] = useState<PreviewFlowRequest | null>(null);
  const [contactSent, setContactSent] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorPrefix = `previa-${template.slug}`;
  function scrollToSection(id: string) {
    rootRef.current?.querySelector(`#${anchorPrefix}-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const live = interactive && !compact;

  const vars = {
    '--site-primary': palette.primary,
    '--site-secondary': palette.secondary,
    '--site-accent': palette.accent,
    '--site-bg': palette.background,
    '--site-surface': palette.surface,
    '--site-text': palette.text,
  } as CSSProperties;

  const text = compact ? { h1: 'text-2xl', h2: 'text-lg', body: 'text-sm', price: 'text-base' } : { h1: 'text-4xl sm:text-5xl', h2: 'text-2xl sm:text-3xl', body: 'text-base sm:text-lg', price: 'text-xl' };
  const pad = compact ? 'px-4 py-4' : 'px-5 py-8 sm:px-8 sm:py-12';

  function serviceIcon(index: number) {
    const Icon = iconSet.icons[index % iconSet.icons.length];
    if (iconSet.goldSeal) {
      return (
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-amber-500 text-amber-900 ring-2 ring-amber-300" aria-hidden="true">
          <Icon className="h-6 w-6" strokeWidth={iconSet.strokeWidth} />
        </span>
      );
    }
    return (
      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: 'var(--site-primary)', color: '#fff' }} aria-hidden="true">
        <Icon className="h-6 w-6" strokeWidth={iconSet.strokeWidth} fill={iconSet.filled ? 'currentColor' : 'none'} />
      </span>
    );
  }

  function serviceCard(service: SiteServiceContent, index: number, extraClass = '') {
    return (
      <article key={`${service.name}-${index}`} className={`rounded-3xl p-5 shadow-sm ${extraClass}`} style={{ backgroundColor: 'var(--site-surface)' }}>
        <div className="flex items-start gap-3">
          {serviceIcon(index)}
          <div className="min-w-0">
            <h3 className={`${compact ? 'text-base' : 'text-xl'} font-black leading-snug`} style={{ color: 'var(--site-text)' }}>{service.name}</h3>
            <p className={`${text.body} leading-6 opacity-75`} style={{ color: 'var(--site-text)' }}>{service.description}</p>
            <p className={`${text.price} mt-2 font-black`} style={{ color: 'var(--site-primary)' }}>{service.priceLabel}</p>
            {live && (
              <button type="button" onClick={() => setFlow({ type: 'main', serviceIndex: index })}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-base font-black text-white transition hover:opacity-90"
                style={{ backgroundColor: 'var(--site-primary)' }}>
                {cta.service}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  function renderServices() {
    if (template.cardLayout === 'lista') {
      return (
        <div className="space-y-3">
          {site.services.map((service, index) => (
            <article key={`${service.name}-${index}`} className="flex items-center gap-3 rounded-2xl p-4 shadow-sm" style={{ backgroundColor: 'var(--site-surface)' }}>
              {serviceIcon(index)}
              <div className="min-w-0 flex-1">
                <h3 className={`${compact ? 'text-base' : 'text-lg'} font-black leading-snug`} style={{ color: 'var(--site-text)' }}>{service.name}</h3>
                <p className={`${text.body} leading-6 opacity-75`} style={{ color: 'var(--site-text)' }}>{service.description}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className={`${text.price} font-black`} style={{ color: 'var(--site-primary)' }}>{service.priceLabel}</p>
                {live && (
                  <button type="button" onClick={() => setFlow({ type: 'main', serviceIndex: index })}
                    className="mt-2 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-black text-white transition hover:opacity-90"
                    style={{ backgroundColor: 'var(--site-primary)' }}>
                    {cta.service}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      );
    }
    if (template.cardLayout === 'destaque') {
      const [first, ...rest] = site.services;
      return (
        <div className="space-y-4">
          {first && (
            <article className="rounded-3xl p-6 shadow-md" style={{ backgroundColor: 'var(--site-primary)', color: '#fff' }}>
              <p className="text-xs font-black uppercase tracking-widest opacity-80">Mais procurado</p>
              <h3 className={`${compact ? 'text-xl' : 'text-3xl'} mt-1 font-black leading-tight`}>{first.name}</h3>
              <p className={`${text.body} mt-1 leading-6 opacity-90`}>{first.description}</p>
              <p className={`${compact ? 'text-xl' : 'text-3xl'} mt-3 font-black`}>{first.priceLabel}</p>
              {live && (
                <button type="button" onClick={() => setFlow({ type: 'main', serviceIndex: 0 })}
                  className="mt-4 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-base font-black transition hover:opacity-90"
                  style={{ color: 'var(--site-primary)' }}>
                  {cta.service}
                </button>
              )}
            </article>
          )}
          <div className="grid gap-4 sm:grid-cols-3">{rest.map((service, index) => serviceCard(service, index + 1))}</div>
        </div>
      );
    }
    if (template.cardLayout === 'mosaico') {
      return (
        <div className="grid grid-cols-2 gap-4">
          {site.services.map((service, index) => serviceCard(service, index, index % 3 === 0 ? 'row-span-2 flex items-center' : ''))}
        </div>
      );
    }
    return <div className="grid gap-4 sm:grid-cols-2">{site.services.map((service, index) => serviceCard(service, index))}</div>;
  }

  function heroContent(centered = false) {
    return (
      <div className={centered ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
        <p className="text-sm font-black uppercase tracking-widest" style={{ color: 'var(--site-accent)' }}>{site.businessName}</p>
        <h1 className={`${text.h1} mt-2 font-black leading-tight`}>{site.headline}</h1>
        <p className={`${text.body} mt-3 leading-7 opacity-90`}>{site.subheadline}</p>
        <div className={`mt-5 flex flex-wrap gap-3 ${centered ? 'justify-center' : ''}`}>
          {live ? (
            <>
              <button type="button" onClick={() => setFlow({ type: 'main' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-base font-black text-white shadow-md transition hover:opacity-90"
                style={{ backgroundColor: 'var(--site-primary)' }}>
                <CalendarCheck className="h-5 w-5" aria-hidden="true" /> {cta.primary}
              </button>
              <button type="button" onClick={() => setFlow({ type: 'whatsapp' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-6 text-base font-black text-white shadow-md transition hover:bg-emerald-700">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> WhatsApp
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-base font-black text-white" style={{ backgroundColor: 'var(--site-primary)' }}>
                <CalendarCheck className="h-5 w-5" aria-hidden="true" /> {cta.primary}
              </span>
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> WhatsApp
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  function renderHero() {
    if (template.heroStyle === 'foto') {
      if (compact) {
        return (
          <div className="relative">
            <img src={cover} alt="" className="h-40 w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent" aria-hidden="true" />
            <div className={`absolute inset-x-0 bottom-0 text-white ${pad}`}>{heroContent()}</div>
          </div>
        );
      }
      // Conteúdo em fluxo (não absoluto): em telas estreitas o título e os
      // botões crescem sem vazar por cima da foto nem serem cortados.
      return (
        <div className="relative flex min-h-[26rem] items-end sm:min-h-96">
          <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent" aria-hidden="true" />
          <div className={`relative w-full pt-28 text-white ${pad}`}>{heroContent()}</div>
        </div>
      );
    }
    if (template.heroStyle === 'dividido') {
      return (
        <div className="grid sm:grid-cols-2">
          <div className={`${pad} flex items-center`} style={{ color: 'var(--site-text)' }}>{heroContent()}</div>
          <img src={cover} alt="" className={`w-full object-cover ${compact ? 'h-36' : 'h-56 sm:h-full'}`} />
        </div>
      );
    }
    if (template.heroStyle === 'centralizado') {
      return (
        <div className={pad} style={{ color: 'var(--site-text)' }}>
          {heroContent(true)}
          <img src={cover} alt="" className={`mx-auto mt-6 w-full max-w-3xl rounded-3xl object-cover ${compact ? 'h-32' : 'h-56 sm:h-72'}`} />
        </div>
      );
    }
    return (
      <div className={pad} style={{ background: `linear-gradient(135deg, ${palette.secondary}, ${palette.primary} 60%, ${palette.accent})`, color: '#fff' }}>
        {heroContent()}
      </div>
    );
  }

  return (
    <div ref={rootRef} style={{ ...vars, backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }} className="w-full overflow-hidden">
      {showExampleBadge && usingExample && (
        <p className="bg-amber-100 px-4 py-2 text-center text-xs font-bold text-amber-900 sm:text-sm">
          Exemplo — seus dados entram na demonstração
        </p>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" style={{ backgroundColor: 'var(--site-surface)' }}>
        <p className={`${compact ? 'text-base' : 'text-xl'} font-black`} style={{ color: 'var(--site-primary)' }}>{site.businessName}</p>
        {live && (
          <nav className="order-3 flex w-full flex-wrap gap-1 sm:order-none sm:w-auto" aria-label="Seções do site">
            {[['servicos', cta.servicesTitle], ['sobre', 'Sobre'], ['depoimentos', 'Depoimentos'], ['contato', 'Contato']].map(([id, label]) => (
              <button key={id} type="button" onClick={() => scrollToSection(id)}
                className="inline-flex min-h-11 items-center rounded-full px-4 text-base font-bold transition hover:bg-black/5"
                style={{ color: 'var(--site-text)' }}>
                {label}
              </button>
            ))}
          </nav>
        )}
        {live ? (
          <button type="button" onClick={() => setFlow({ type: 'main' })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-base font-black text-white transition hover:opacity-90"
            style={{ backgroundColor: 'var(--site-primary)' }}>
            <CalendarCheck className="h-5 w-5" aria-hidden="true" /> {kind === 'booking' ? 'Agendar' : cta.primary}
          </button>
        ) : (
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-sm font-black text-white" style={{ backgroundColor: 'var(--site-primary)' }}>
            <CalendarCheck className="h-4 w-4" aria-hidden="true" /> {kind === 'booking' ? 'Agendar' : cta.primary}
          </span>
        )}
      </header>

      {renderHero()}

      <section id={`${anchorPrefix}-servicos`} className={`${pad} scroll-mt-4`} aria-label={cta.servicesTitle}>
        <h2 className={`${text.h2} font-black`} style={{ color: 'var(--site-text)' }}>{cta.servicesTitle}</h2>
        <div className="mt-4">{renderServices()}</div>
      </section>

      <section id={`${anchorPrefix}-sobre`} className={`${pad} scroll-mt-4`} style={{ backgroundColor: 'var(--site-surface)' }} aria-label="Sobre e horários">
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className={`${text.h2} font-black`} style={{ color: 'var(--site-text)' }}>Sobre nós</h2>
            <p className={`${text.body} mt-2 leading-7 opacity-80`} style={{ color: 'var(--site-text)' }}>{site.about}</p>
          </div>
          <div>
            <h2 className={`${text.h2} flex items-center gap-2 font-black`} style={{ color: 'var(--site-text)' }}>
              <Clock className="h-6 w-6" style={{ color: 'var(--site-primary)' }} aria-hidden="true" /> Horários
            </h2>
            <ul className="mt-2 space-y-1.5">
              {site.hours.map((entry) => (
                <li key={entry.days} className={`${text.body} flex justify-between gap-3`} style={{ color: 'var(--site-text)' }}>
                  <span className="font-semibold opacity-75">{entry.days}</span>
                  <span className="font-black">{entry.time}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {live && (
        <section id={`${anchorPrefix}-depoimentos`} className={`${pad} scroll-mt-4`} aria-label="Depoimentos de clientes">
          <h2 className={`${text.h2} font-black`} style={{ color: 'var(--site-text)' }}>Quem já veio, recomenda</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              { name: 'Mariana S.', text: 'Agendei pelo site em menos de um minuto e recebi a confirmação no WhatsApp. Atendimento impecável!' },
              { name: 'Carlos E.', text: 'Preço claro, horário respeitado e qualidade acima do esperado. Virei cliente fiel.' },
              { name: 'Juliana R.', text: 'Achei pelo Google, vi os serviços e preços no site e já reservei. Recomendo de olhos fechados.' },
            ].map((item) => (
              <figure key={item.name} className="rounded-3xl p-5 shadow-sm" style={{ backgroundColor: 'var(--site-surface)' }}>
                <p className="flex gap-0.5" aria-label="5 de 5 estrelas">
                  {[0, 1, 2, 3, 4].map((star) => (
                    <Star key={star} className="h-5 w-5 text-amber-500" fill="currentColor" aria-hidden="true" />
                  ))}
                </p>
                <blockquote className={`${text.body} mt-2 leading-6 opacity-85`} style={{ color: 'var(--site-text)' }}>“{item.text}”</blockquote>
                <figcaption className="mt-2 text-base font-black" style={{ color: 'var(--site-primary)' }}>{item.name}</figcaption>
              </figure>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3" aria-label="Galeria de fotos">
            {['top', 'center', 'bottom'].map((position) => (
              <img key={position} src={cover} alt={`Foto de ${site.businessName}`} className="h-28 w-full rounded-3xl object-cover sm:h-40" style={{ objectPosition: position }} loading="lazy" />
            ))}
          </div>
        </section>
      )}

      <section id={`${anchorPrefix}-contato`} className={`${pad} scroll-mt-4 text-center`} style={{ backgroundColor: 'var(--site-primary)', color: '#fff' }} aria-label="Contato">
        <h2 className={`${text.h2} font-black`}>{cta.finalTitle}</h2>
        <p className={`${text.body} mt-2 opacity-90`}>Fale com a gente agora{kind === 'booking' ? ' e garanta seu horário' : ''}.</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {live ? (
            <>
              <button type="button" onClick={() => setFlow({ type: 'main' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-base font-black transition hover:opacity-90"
                style={{ color: 'var(--site-primary)' }}>
                <CalendarCheck className="h-5 w-5" aria-hidden="true" /> {cta.primary}
              </button>
              <button type="button" onClick={() => setFlow({ type: 'whatsapp' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-6 text-base font-black text-white transition hover:bg-emerald-700">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> {site.phone}
              </button>
              <button type="button" onClick={() => setFlow({ type: 'address' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white/15 px-6 text-base font-bold text-white transition hover:bg-white/25">
                <MapPin className="h-5 w-5" aria-hidden="true" /> {site.address}
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> {site.phone}
              </span>
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-5 text-base font-bold">
                <MapPin className="h-5 w-5" aria-hidden="true" /> {site.address}
              </span>
            </>
          )}
        </div>
        {live && (
          contactSent ? (
            <p className="mx-auto mt-6 max-w-md rounded-2xl bg-white/15 px-5 py-4 text-base font-bold" role="status">
              Mensagem enviada! No seu site, ela chega no seu painel e WhatsApp — demonstração, nada foi gravado.
            </p>
          ) : (
            <form
              className="mx-auto mt-6 grid max-w-md gap-3 text-left"
              onSubmit={(event) => { event.preventDefault(); setContactSent(true); }}
            >
              <label className="block">
                <span className="mb-1 block text-base font-bold">Seu nome</span>
                <input required className="w-full rounded-2xl border-0 px-4 py-3 text-base text-slate-900 outline-none focus:ring-2 focus:ring-white/70" placeholder="Ex.: Maria Silva" autoComplete="name" />
              </label>
              <label className="block">
                <span className="mb-1 block text-base font-bold">Seu WhatsApp</span>
                <input required className="w-full rounded-2xl border-0 px-4 py-3 text-base text-slate-900 outline-none focus:ring-2 focus:ring-white/70" placeholder="(14) 99999-9999" inputMode="tel" autoComplete="tel" />
              </label>
              <label className="block">
                <span className="mb-1 block text-base font-bold">Mensagem</span>
                <textarea required rows={3} className="w-full rounded-2xl border-0 px-4 py-3 text-base text-slate-900 outline-none focus:ring-2 focus:ring-white/70" placeholder="Como podemos ajudar?" />
              </label>
              <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-base font-black transition hover:opacity-90" style={{ color: 'var(--site-primary)' }}>
                Enviar mensagem
              </button>
            </form>
          )
        )}
      </section>

      <footer className="px-5 py-4 text-center text-sm font-semibold opacity-70" style={{ color: 'var(--site-text)' }}>
        {site.businessName} · {site.address} · {site.phone}
        <span className="block text-xs opacity-70">Site criado com Nextia</span>
      </footer>

      {live && flow && (
        <PreviewFlow segmentSlug={template.segmentSlug} site={site} request={flow} primaryColor={palette.primary} onClose={() => setFlow(null)} />
      )}
    </div>
  );
}
