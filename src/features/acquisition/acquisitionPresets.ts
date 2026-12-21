export type PreviewService = { title: string; description: string };

export type PreviewContent = {
  eyebrow: string;
  headline: string;
  description: string;
  cta: string;
  aboutTitle: string;
  aboutText: string;
  servicesTitle: string;
  services: PreviewService[];
  bookingTitle: string;
  bookingText: string;
  bookingButton: string;
  phone: string;
  whatsapp: string;
  address: string;
};

export type SegmentPreset = {
  slug: string;
  name: string;
  description: string;
  templateSlug: string;
  image: string;
  accent: string;
  nav: string[];
  bookingLabel: string;
  content: PreviewContent;
};

export const segmentPresets: Record<string, SegmentPreset> = {
  contabilidade: {
    slug: 'contabilidade', name: 'Contabilidade', description: 'Confiança, documentos e atendimento', templateSlug: 'contabilidade', image: '/images/templates/contabilidade.webp', accent: '#0f766e', nav: ['Início', 'Soluções', 'Empresa', 'Contato'], bookingLabel: 'Agendar diagnóstico',
    content: { eyebrow: 'Contabilidade que impulsiona negócios', headline: 'Decisões mais seguras para sua empresa crescer', description: 'Rotinas contábeis, fiscais e estratégicas com atendimento próximo e informações claras.', cta: 'Falar com um especialista', aboutTitle: 'Mais clareza, menos burocracia', aboutText: 'Cuidamos da operação contábil para você ganhar tempo, reduzir riscos e tomar decisões com confiança.', servicesTitle: 'Soluções para cada fase do negócio', services: [{ title: 'Abertura de empresas', description: 'Enquadramento e formalização com orientação completa.' }, { title: 'Contabilidade mensal', description: 'Obrigações em dia e números organizados para sua gestão.' }, { title: 'Consultoria tributária', description: 'Análise responsável para melhorar eficiência e previsibilidade.' }], bookingTitle: 'Converse com um contador', bookingText: 'Escolha um horário para uma avaliação inicial do seu negócio.', bookingButton: 'Agendar conversa', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  advocacia: {
    slug: 'advocacia', name: 'Advocacia', description: 'Autoridade e contato responsável', templateSlug: 'servicos-profissionais', image: '/images/templates/servicos-profissionais.webp', accent: '#7c2d12', nav: ['Início', 'Atuação', 'Escritório', 'Contato'], bookingLabel: 'Agendar consulta',
    content: { eyebrow: 'Atuação jurídica responsável', headline: 'Estratégia, transparência e atenção em cada caso', description: 'Atendimento jurídico personalizado para pessoas e empresas, com comunicação clara do início ao fim.', cta: 'Solicitar atendimento', aboutTitle: 'Experiência a serviço das suas decisões', aboutText: 'Analisamos cada contexto com cuidado técnico, ética e uma estratégia jurídica adequada aos seus objetivos.', servicesTitle: 'Áreas de atuação', services: [{ title: 'Direito empresarial', description: 'Prevenção de riscos e suporte jurídico para empresas.' }, { title: 'Contratos', description: 'Elaboração e revisão de instrumentos com segurança.' }, { title: 'Consultoria jurídica', description: 'Orientação estratégica para decisões importantes.' }], bookingTitle: 'Agende uma consulta inicial', bookingText: 'Informe a área e escolha o melhor horário para conversar com o escritório.', bookingButton: 'Escolher horário', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  clinicas: {
    slug: 'clinicas', name: 'Clínicas', description: 'Serviços, equipe e agendamento', templateSlug: 'clinica-estetica', image: '/images/templates/clinica-estetica.webp', accent: '#0e7490', nav: ['Início', 'Tratamentos', 'Equipe', 'Agendar'], bookingLabel: 'Agendar consulta',
    content: { eyebrow: 'Cuidado próximo e profissional', headline: 'Sua saúde merece atenção em cada detalhe', description: 'Especialidades, equipe qualificada e agendamento simples em uma experiência acolhedora.', cta: 'Agendar atendimento', aboutTitle: 'Cuidado pensado para você', aboutText: 'Unimos atendimento humanizado, estrutura moderna e acompanhamento próximo para uma jornada mais tranquila.', servicesTitle: 'Especialidades e tratamentos', services: [{ title: 'Avaliação personalizada', description: 'Escuta cuidadosa e plano de atendimento individual.' }, { title: 'Equipe especializada', description: 'Profissionais preparados para diferentes necessidades.' }, { title: 'Acompanhamento', description: 'Orientação antes, durante e depois do atendimento.' }], bookingTitle: 'Reserve seu atendimento', bookingText: 'Selecione a especialidade, a data e o horário de sua preferência.', bookingButton: 'Ver horários', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  restaurantes: {
    slug: 'restaurantes', name: 'Restaurantes', description: 'Cardápio, reservas e WhatsApp', templateSlug: 'restaurante-premium', image: '/images/templates/restaurante-premium.webp', accent: '#b45309', nav: ['Início', 'Cardápio', 'Reservas', 'Localização'], bookingLabel: 'Reservar mesa',
    content: { eyebrow: 'Sabores que criam memórias', headline: 'Uma experiência especial começa antes da primeira garfada', description: 'Conheça o cardápio, descubra nossos destaques e reserve sua mesa em poucos passos.', cta: 'Ver cardápio', aboutTitle: 'Ingredientes, cuidado e identidade', aboutText: 'Uma cozinha feita com ingredientes selecionados, ambiente acolhedor e atenção em todos os detalhes.', servicesTitle: 'Destaques da casa', services: [{ title: 'Menu autoral', description: 'Pratos preparados com ingredientes frescos e sazonais.' }, { title: 'Reservas online', description: 'Garanta sua mesa com confirmação rápida.' }, { title: 'Pedidos pelo WhatsApp', description: 'Peça para retirar ou receber com praticidade.' }], bookingTitle: 'Reserve sua mesa', bookingText: 'Escolha a data, o horário e a quantidade de pessoas.', bookingButton: 'Consultar mesas', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  hoteis: {
    slug: 'hoteis', name: 'Hotéis e pousadas', description: 'Quartos, reservas e localização', templateSlug: 'hotel-pousada', image: '/images/templates/hotel-pousada.png', accent: '#166534', nav: ['Início', 'Acomodações', 'Experiências', 'Reservar'], bookingLabel: 'Reservar quarto',
    content: { eyebrow: 'Uma estadia para lembrar', headline: 'Conforto, natureza e hospitalidade em cada detalhe', description: 'Conheça as acomodações, explore experiências e consulte disponibilidade diretamente pelo site.', cta: 'Ver acomodações', aboutTitle: 'Seu descanso começa aqui', aboutText: 'Ambientes acolhedores, atendimento próximo e uma localização especial para transformar cada estadia em uma boa lembrança.', servicesTitle: 'Viva a experiência completa', services: [{ title: 'Acomodações confortáveis', description: 'Quartos equipados, fotos detalhadas e informações claras.' }, { title: 'Reserva online', description: 'Consulte datas, hóspedes e disponibilidade pelo site.' }, { title: 'Experiências locais', description: 'Descubra serviços, passeios e atrativos próximos.' }], bookingTitle: 'Consulte sua estadia', bookingText: 'Informe entrada, saída e número de hóspedes para consultar acomodações disponíveis.', bookingButton: 'Consultar disponibilidade', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Região turística, São Paulo - SP' },
  },
  'saloes-de-beleza': {
    slug: 'saloes-de-beleza', name: 'Beleza', description: 'Portfólio, serviços e agenda', templateSlug: 'salao-elegance', image: '/images/templates/salao-elegance.webp', accent: '#a21caf', nav: ['Início', 'Serviços', 'Resultados', 'Agenda'], bookingLabel: 'Agendar serviço',
    content: { eyebrow: 'Beleza, cuidado e confiança', headline: 'Um atendimento pensado para realçar sua melhor versão', description: 'Conheça nossos serviços, resultados e profissionais. Agende seu horário sem precisar ligar.', cta: 'Agendar agora', aboutTitle: 'Seu momento de cuidado', aboutText: 'Técnica, produtos de qualidade e atendimento personalizado em um espaço criado para você se sentir bem.', servicesTitle: 'Serviços em destaque', services: [{ title: 'Cabelo e tratamentos', description: 'Corte, cor e tratamentos escolhidos para você.' }, { title: 'Estética e bem-estar', description: 'Protocolos para valorizar sua beleza natural.' }, { title: 'Agenda online', description: 'Escolha serviço, profissional e horário pelo site.' }], bookingTitle: 'Escolha seu próximo horário', bookingText: 'Selecione o serviço, o profissional e a melhor data para você.', bookingButton: 'Abrir agenda', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  'prestadores-de-servicos': {
    slug: 'prestadores-de-servicos', name: 'Serviços', description: 'Trabalhos, regiões e orçamento', templateSlug: 'servicos-profissionais', image: '/images/templates/servicos-profissionais.webp', accent: '#1d4ed8', nav: ['Início', 'Serviços', 'Projetos', 'Orçamento'], bookingLabel: 'Solicitar visita',
    content: { eyebrow: 'Serviço profissional do início ao fim', headline: 'Soluções confiáveis para o que você precisa', description: 'Atendimento ágil, orçamento transparente e serviços realizados com cuidado e garantia.', cta: 'Solicitar orçamento', aboutTitle: 'Compromisso com um bom resultado', aboutText: 'Entendemos sua necessidade, explicamos cada etapa e executamos o serviço com organização e responsabilidade.', servicesTitle: 'Como podemos ajudar', services: [{ title: 'Atendimento especializado', description: 'Diagnóstico claro e solução adequada à necessidade.' }, { title: 'Orçamento rápido', description: 'Escopo e valores apresentados de forma transparente.' }, { title: 'Suporte pós-serviço', description: 'Acompanhamento para você ficar tranquilo.' }], bookingTitle: 'Solicite uma visita', bookingText: 'Informe o serviço e escolha uma janela de atendimento.', bookingButton: 'Consultar agenda', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Bauru e região - SP' },
  },
  lojas: {
    slug: 'lojas', name: 'Comércio', description: 'Produtos, atendimento e localização', templateSlug: 'loja-catalogo', image: '/images/templates/loja-catalogo.webp', accent: '#be123c', nav: ['Início', 'Produtos', 'Novidades', 'Contato'], bookingLabel: 'Falar com a loja',
    content: { eyebrow: 'Novidades selecionadas para você', headline: 'Produtos que combinam qualidade, estilo e praticidade', description: 'Explore os destaques, consulte disponibilidade e compre com atendimento rápido pelo WhatsApp.', cta: 'Ver produtos', aboutTitle: 'Uma curadoria feita com cuidado', aboutText: 'Selecionamos produtos de qualidade e oferecemos atendimento próximo para facilitar cada escolha.', servicesTitle: 'O que você encontra', services: [{ title: 'Produtos em destaque', description: 'Uma seleção atualizada dos itens mais procurados.' }, { title: 'Compra assistida', description: 'Tire dúvidas e finalize pelo WhatsApp.' }, { title: 'Retirada e entrega', description: 'Escolha a opção mais conveniente para receber.' }], bookingTitle: 'Precisa de ajuda para escolher?', bookingText: 'Conte o que procura e nossa equipe prepara uma seleção para você.', bookingButton: 'Pedir atendimento', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
};

// Segmentos da loja (store_segments): cada um com conteúdo inicial próprio
// (textos, serviços e botão do segmento) e o primeiro modelo real da loja
// (site_templates). A demonstração interna e o editor usam exatamente estes
// presets — nenhum texto de outro segmento vaza para o fluxo da loja.
// O funil institucional continua oferecendo só os segmentos originais
// (segmentOptions abaixo).
const storeSegmentPresets: Record<string, SegmentPreset> = {
  saloes: {
    slug: 'saloes', name: 'Salões de Beleza', description: 'Portfólio, serviços e agenda', templateSlug: 'saloes-elegance-premium', image: '/images/templates/salao-elegance.webp', accent: '#EC4899', nav: ['Início', 'Serviços', 'Resultados', 'Agenda'], bookingLabel: 'Agendar serviço',
    content: { eyebrow: 'Beleza, cuidado e confiança', headline: 'Um atendimento pensado para realçar sua melhor versão', description: 'Conheça nossos serviços, resultados e profissionais. Agende seu horário sem precisar ligar.', cta: 'Agendar agora', aboutTitle: 'Seu momento de cuidado', aboutText: 'Técnica, produtos de qualidade e atendimento personalizado em um espaço criado para você se sentir bem.', servicesTitle: 'Serviços em destaque', services: [{ title: 'Cabelo e tratamentos', description: 'Corte, cor e tratamentos escolhidos para você.' }, { title: 'Estética e bem-estar', description: 'Protocolos para valorizar sua beleza natural.' }, { title: 'Agenda online', description: 'Escolha serviço, profissional e horário pelo site.' }], bookingTitle: 'Escolha seu próximo horário', bookingText: 'Selecione o serviço, o profissional e a melhor data para você.', bookingButton: 'Abrir agenda', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  barbearia: {
    slug: 'barbearia', name: 'Barbearias', description: 'Serviços, preços e agendamento', templateSlug: 'barbearia-classica', image: '/images/templates/salao-elegance.webp', accent: '#F59E0B', nav: ['Início', 'Serviços', 'Barbeiros', 'Agendar'], bookingLabel: 'Agendar horário',
    content: { eyebrow: 'Tradição e estilo em cada corte', headline: 'Corte alinhado, sem esperar na fila', description: 'Agende seu horário online, escolha o barbeiro e chegue direto para a cadeira.', cta: 'Agendar horário', aboutTitle: 'Barbearia feita para você', aboutText: 'Barbeiros especialistas, ambiente confortável e atendimento no horário marcado — sem perder tempo esperando.', servicesTitle: 'Serviços da barbearia', services: [{ title: 'Corte degradê', description: 'Degradê na máquina e tesoura, com acabamento.' }, { title: 'Barba desenhada', description: 'Barba na navalha com toalha quente.' }, { title: 'Combo corte + barba', description: 'O pacote completo da casa com preço fechado.' }], bookingTitle: 'Reserve seu horário', bookingText: 'Escolha o serviço, o barbeiro e o horário que funciona para você.', bookingButton: 'Ver horários', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  'clinica-estetica': {
    slug: 'clinica-estetica', name: 'Clínicas de Estética', description: 'Tratamentos, preços e agendamento', templateSlug: 'clinica-estetica-pureza-clinica', image: '/images/templates/clinica-estetica.webp', accent: '#A855F7', nav: ['Início', 'Tratamentos', 'Resultados', 'Agendar'], bookingLabel: 'Agendar avaliação',
    content: { eyebrow: 'Estética avançada com segurança', headline: 'Sua melhor versão, com avaliação gratuita', description: 'Tratamentos faciais e corporais com equipe especializada, preços claros e agendamento online.', cta: 'Agendar avaliação', aboutTitle: 'Cuidado e resultado', aboutText: 'Protocolos personalizados, tecnologia atual e acompanhamento em cada etapa do seu tratamento.', servicesTitle: 'Tratamentos em destaque', services: [{ title: 'Limpeza de pele', description: 'Limpeza profunda com extração e máscara calmante.' }, { title: 'Botox e preenchimento', description: 'Resultado natural com avaliação individual.' }, { title: 'Depilação a laser', description: 'Sessões avulsas ou pacotes por região.' }], bookingTitle: 'Agende sua avaliação', bookingText: 'Escolha o tratamento e o melhor horário para conhecer a clínica.', bookingButton: 'Ver horários', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  'unhas-design': {
    slug: 'unhas-design', name: 'Unhas e Design', description: 'Serviços, galeria e agenda', templateSlug: 'unhas-design-nail-art-studio', image: '/images/templates/salao-elegance.webp', accent: '#F472B6', nav: ['Início', 'Serviços', 'Modelos', 'Agendar'], bookingLabel: 'Agendar horário',
    content: { eyebrow: 'Unhas impecáveis toda semana', headline: 'Escolha o modelo e agende em segundos', description: 'Alongamento, esmaltação em gel e nail art com galeria de modelos e preços claros.', cta: 'Agendar agora', aboutTitle: 'Seu estúdio de unhas', aboutText: 'Técnica, produtos de qualidade e retorno garantido para suas unhas durarem de verdade.', servicesTitle: 'Serviços do estúdio', services: [{ title: 'Alongamento em gel', description: 'Alongamento com curvatura e acabamento natural.' }, { title: 'Esmaltação em gel', description: 'Cor que dura até 3 semanas sem lascar.' }, { title: 'Nail art', description: 'Desenhos e francesinha personalizados.' }], bookingTitle: 'Garanta seu horário', bookingText: 'Escolha o serviço, o modelo e a data — a confirmação é automática.', bookingButton: 'Abrir agenda', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  contabilidade: {
    slug: 'contabilidade', name: 'Contabilidade', description: 'Confiança, documentos e atendimento', templateSlug: 'contabilidade-corporativo-azul', image: '/images/templates/contabilidade.webp', accent: '#2563EB', nav: ['Início', 'Soluções', 'Empresa', 'Contato'], bookingLabel: 'Agendar diagnóstico',
    content: segmentPresets.contabilidade.content,
  },
  advocacia: {
    slug: 'advocacia', name: 'Advocacia', description: 'Autoridade e contato responsável', templateSlug: 'advocacia-classico-juridico', image: '/images/templates/servicos-profissionais.webp', accent: '#1E3A8A', nav: ['Início', 'Atuação', 'Escritório', 'Contato'], bookingLabel: 'Agendar consulta',
    content: segmentPresets.advocacia.content,
  },
  floricultura: {
    slug: 'floricultura', name: 'Floriculturas', description: 'Arranjos, encomendas e entrega', templateSlug: 'floricultura-jardim-romantico', image: '/images/templates/loja-catalogo.webp', accent: '#16A34A', nav: ['Início', 'Arranjos', 'Encomendas', 'Entrega'], bookingLabel: 'Pedir pelo WhatsApp',
    content: { eyebrow: 'Flores frescas todos os dias', headline: 'Arranjos que dizem o que as palavras não alcançam', description: 'Buquês, arranjos e cestas com entrega local no mesmo dia. Peça pelo site ou pelo WhatsApp.', cta: 'Ver arranjos', aboutTitle: 'Feito à mão, com carinho', aboutText: 'Selecionamos flores frescas e montamos cada arranjo na hora, para chegar perfeito a quem você ama.', servicesTitle: 'Destaques da floricultura', services: [{ title: 'Buquês e arranjos', description: 'Modelos prontos e personalizados para cada ocasião.' }, { title: 'Cestas e presentes', description: 'Cestas de café da manhã, chocolates e pelúcias.' }, { title: 'Entrega local', description: 'Entrega rápida na cidade com cartão de mensagem.' }], bookingTitle: 'Faça sua encomenda', bookingText: 'Escolha o arranjo, a data e o endereço de entrega.', bookingButton: 'Pedir agora', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  restaurantes: {
    slug: 'restaurantes', name: 'Restaurantes & Lanchonetes', description: 'Cardápio, reservas e WhatsApp', templateSlug: 'restaurantes-gourmet-premium', image: '/images/templates/restaurante-premium.webp', accent: '#EA580C', nav: ['Início', 'Cardápio', 'Reservas', 'Localização'], bookingLabel: 'Reservar mesa',
    content: segmentPresets.restaurantes.content,
  },
  'lojas-varejo': {
    slug: 'lojas-varejo', name: 'Lojas & Varejo', description: 'Produtos, atendimento e localização', templateSlug: 'lojas-varejo-vitrine-moderna', image: '/images/templates/loja-catalogo.webp', accent: '#7C3AED', nav: ['Início', 'Produtos', 'Novidades', 'Contato'], bookingLabel: 'Falar com a loja',
    content: segmentPresets.lojas.content,
  },
  'clinicas-saude': {
    slug: 'clinicas-saude', name: 'Clínicas & Saúde', description: 'Especialidades, equipe e agendamento', templateSlug: 'clinicas-saude-saude-integral', image: '/images/templates/clinica-estetica.webp', accent: '#0891B2', nav: ['Início', 'Especialidades', 'Equipe', 'Agendar'], bookingLabel: 'Agendar consulta',
    content: { eyebrow: 'Cuidado próximo e profissional', headline: 'Sua saúde merece atenção em cada detalhe', description: 'Especialidades, convênios aceitos e agendamento online em uma experiência acolhedora.', cta: 'Agendar consulta', aboutTitle: 'Cuidado pensado para você', aboutText: 'Atendimento humanizado, estrutura moderna e acompanhamento próximo para uma jornada mais tranquila.', servicesTitle: 'Especialidades e tratamentos', services: [{ title: 'Avaliação personalizada', description: 'Escuta cuidadosa e plano de atendimento individual.' }, { title: 'Equipe especializada', description: 'Profissionais preparados para diferentes necessidades.' }, { title: 'Acompanhamento', description: 'Orientação antes, durante e depois do atendimento.' }], bookingTitle: 'Reserve seu atendimento', bookingText: 'Selecione a especialidade, a data e o horário de sua preferência.', bookingButton: 'Ver horários', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  'pet-shops': {
    slug: 'pet-shops', name: 'Pet Shops', description: 'Produtos, banho e tosa e atendimento', templateSlug: 'pet-shops-pet-amigo', image: '/images/templates/servicos-profissionais.webp', accent: '#65A30D', nav: ['Início', 'Banho e tosa', 'Produtos', 'Agendar'], bookingLabel: 'Agendar banho',
    content: { eyebrow: 'Seu pet bem cuidado, sem filas', headline: 'Banho, tosa e produtos com agendamento online', description: 'Agende o banho do seu pet, veja produtos em destaque e receba lembretes automáticos.', cta: 'Agendar banho', aboutTitle: 'Cuidado de verdade com seu pet', aboutText: 'Equipe que ama animais, produtos de qualidade e agenda organizada para você não perder o horário.', servicesTitle: 'Serviços do pet shop', services: [{ title: 'Banho e tosa', description: 'Banho completo, tosa higiênica e na tesoura.' }, { title: 'Produtos em destaque', description: 'Rações, brinquedos e acessórios selecionados.' }, { title: 'Lembretes automáticos', description: 'Aviso no WhatsApp quando chegar a hora do próximo banho.' }], bookingTitle: 'Agende o banho do seu pet', bookingText: 'Escolha o serviço, o porte do pet e o horário.', bookingButton: 'Ver horários', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
  academias: {
    slug: 'academias', name: 'Academias', description: 'Planos, horários e matrícula', templateSlug: 'academias-fitness-energia', image: '/images/templates/servicos-profissionais.webp', accent: '#DC2626', nav: ['Início', 'Planos', 'Aulas', 'Matrícula'], bookingLabel: 'Fazer matrícula',
    content: { eyebrow: 'Treine com estrutura e acompanhamento', headline: 'Sua melhor forma começa com um clique', description: 'Planos claros, grade de aulas atualizada e matrícula online sem sair de casa.', cta: 'Ver planos', aboutTitle: 'Estrutura para todos os níveis', aboutText: 'Equipamentos modernos, professores presentes e aulas para quem está começando ou já treina há anos.', servicesTitle: 'O que a academia oferece', services: [{ title: 'Musculação completa', description: 'Equipamentos novos e treino montado para você.' }, { title: 'Aulas coletivas', description: 'Funcional, spinning, dança e muito mais.' }, { title: 'Avaliação física', description: 'Acompanhamento de evolução com metas claras.' }], bookingTitle: 'Faça sua matrícula', bookingText: 'Escolha o plano e agende sua aula experimental gratuita.', bookingButton: 'Agendar aula grátis', phone: '(14) 99999-0000', whatsapp: '5514999990000', address: 'Centro, Bauru - SP' },
  },
};

for (const [slug, preset] of Object.entries(storeSegmentPresets)) {
  segmentPresets[slug] = preset;
}

export const STORE_SEGMENT_SLUGS = Object.keys(storeSegmentPresets);

export const storeSegmentOptions = STORE_SEGMENT_SLUGS
  .map((slug) => segmentPresets[slug])
  .filter(Boolean)
  .map((preset) => [preset.slug, preset.name, preset.description] as const);

const FUNNEL_SEGMENT_SLUGS = ['contabilidade', 'advocacia', 'clinicas', 'restaurantes', 'hoteis', 'saloes-de-beleza', 'prestadores-de-servicos', 'lojas'];

export const segmentOptions = FUNNEL_SEGMENT_SLUGS
  .map((slug) => segmentPresets[slug])
  .filter(Boolean)
  .map((preset) => [preset.slug, preset.name, preset.description] as const);

export function createPreviewContent(segment: string, businessName: string): PreviewContent {
  const preset = segmentPresets[segment] || segmentPresets['prestadores-de-servicos'];
  return { ...preset.content, services: preset.content.services.map((service) => ({ ...service })), headline: preset.content.headline.replace('Sua empresa', businessName) };
}
