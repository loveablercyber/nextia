import { useMemo } from 'react';
import { Check, MessageCircle, Phone, Play, Star } from 'lucide-react';
import { ownServicePalette, type OwnServiceData } from '../../data/ownServices';
import { formatBRL } from '../../data/storeCatalog';

// Prévias ao vivo dos serviços próprios: geradas a partir do briefing que o
// cliente está preenchendo. São ilustrativas — a entrega final é produzida
// pela equipe Nextia após o pagamento (texto declarado na página).

function parseItems(text: string | undefined, fallback: Array<{ name: string; price: string }>) {
  const lines = (text || '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 8);
  if (lines.length === 0) return fallback;
  return lines.map((line) => {
    const [name, price] = line.split('—').map((part) => part.trim());
    return { name: name || line, price: price || '' };
  });
}

function QrIllustrative({ color }: { color: string }) {
  const cells = useMemo(() => {
    const pattern = [
      1, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1,
      1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1,
      1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0,
      0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1,
      1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0,
      0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1,
      1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1,
      0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0,
      1, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1,
      1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0,
      1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1,
      0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1,
    ];
    return pattern;
  }, []);
  return (
    <div className="mx-auto grid w-24 grid-cols-12 gap-[2px] rounded-lg bg-white p-2 shadow-sm" aria-label="QR Code ilustrativo">
      {cells.map((cell, index) => (
        <span key={index} className="aspect-square rounded-[1px]" style={{ background: cell ? color : '#E5E7EB' }} />
      ))}
    </div>
  );
}

const POST_TOPICS = ['Promoção da semana', 'Antes e depois', 'Dica rápida', 'Serviço em destaque', 'Depoimento de cliente', 'Agenda aberta'];

export function OwnServicePreview({ service, briefing, purchaseMode }: { service: OwnServiceData; briefing: Record<string, string>; purchaseMode: string }) {
  const palette = ownServicePalette(briefing);
  const business = briefing.businessName || briefing.channelName || 'Seu negócio';
  const shell = 'rounded-3xl border border-violet-100 p-4 shadow-sm';
  const shellStyle = { background: palette.background };

  switch (service.previewKind) {
    case 'posts-grid': {
      const topics = parseItems(briefing.services, POST_TOPICS.map((name) => ({ name, price: '' }))).map((item) => item.name);
      const cards = [...topics, ...POST_TOPICS].slice(0, 6);
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Prévia do feed de {business}</p>
          <p className="mt-0.5 text-center text-xs font-semibold text-slate-500">{briefing.instagram || '@seunegocio'} · 12 artes por mês</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {cards.map((topic, index) => (
              <div key={index} className="flex aspect-square flex-col justify-between rounded-2xl p-2 text-white shadow-sm" style={{ background: `linear-gradient(140deg, ${index % 2 ? palette.secondary : palette.primary}, ${index % 2 ? palette.primary : palette.secondary})` }}>
                <span className="text-[9px] font-black uppercase tracking-wide opacity-90">{business}</span>
                <span className="text-[11px] font-black leading-tight">{topic}</span>
                <span className="text-[9px] font-bold opacity-90">Agende pelo WhatsApp</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Exemplo ilustrativo — as artes finais são criadas com suas fotos e aprovadas por você.</p>
        </div>
      );
    }
    case 'social-plan':
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Plano do mês de {business}</p>
          <div className="mt-3 space-y-2">
            {[['Semana 1', 'Promoção + bastidores'], ['Semana 2', 'Antes e depois + dicas'], ['Semana 3', 'Depoimentos + agenda aberta'], ['Semana 4', 'Oferta do mês + stories de perguntas']].map(([week, content]) => (
              <div key={week} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2 shadow-sm">
                <span className="rounded-full px-2.5 py-1 text-[11px] font-black text-white" style={{ background: palette.primary }}>{week}</span>
                <span className="text-xs font-bold text-slate-700">{content}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">12 posts + 8 stories + legendas prontas, todo mês.</p>
        </div>
      );
    case 'reels':
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Seu Reels editado — {briefing.videoTheme || 'Antes e depois'}</p>
          <div className="mx-auto mt-3 aspect-[9/16] max-w-[170px] rounded-[1.6rem] p-3 text-white shadow-md" style={{ background: `linear-gradient(160deg, ${palette.primary}, ${palette.secondary})` }}>
            <div className="flex h-full flex-col items-center justify-between py-3 text-center">
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black">{business}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-slate-800"><Play className="h-6 w-6" fill="currentColor" /></span>
              <span className="rounded-lg bg-black/55 px-2 py-1 text-[11px] font-black leading-tight">legenda palavra por palavra</span>
            </div>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Você grava no celular; entregamos com cortes, legenda e capa.</p>
        </div>
      );
    case 'covers': {
      const highlights = (briefing.highlights || 'Serviços, Preços, Antes e depois, Avaliações, Localização').split(',').map((entry) => entry.trim()).filter(Boolean).slice(0, 5);
      return (
        <div className={shell} style={shellStyle}>
          <div className="flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-black text-white" style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}>{business.slice(0, 1).toUpperCase()}</span>
            <div>
              <p className="text-sm font-black text-slate-800">{business}</p>
              <p className="text-xs font-semibold text-slate-500">{briefing.instagram || '@seunegocio'} · Agende pelo link abaixo 👇</p>
            </div>
          </div>
          <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
            {highlights.map((highlight) => (
              <div key={highlight} className="flex shrink-0 flex-col items-center gap-1">
                <span className="flex h-14 w-14 items-center justify-center rounded-full border-4 bg-white text-base font-black" style={{ borderColor: palette.primary, color: palette.primary }}>{highlight.slice(0, 1)}</span>
                <span className="max-w-[64px] text-center text-[10px] font-bold leading-tight text-slate-600">{highlight}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-xs font-semibold text-slate-500">Prévia ilustrativa das capas dos seus destaques.</p>
        </div>
      );
    }
    case 'thumbnails': {
      const titles = (briefing.titles || '5 erros que você comete\nComo eu faço em 10 minutos\nResultado real: antes e depois').split('\n').map((entry) => entry.trim()).filter(Boolean).slice(0, 3);
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Capas do canal {business}</p>
          <div className="mt-3 space-y-2">
            {titles.map((title, index) => (
              <div key={index} className="relative overflow-hidden rounded-2xl p-3 text-white shadow-sm" style={{ background: `linear-gradient(120deg, ${palette.primary}, ${palette.secondary})` }}>
                <span className="text-[10px] font-black uppercase tracking-wide opacity-90">{briefing.niche || 'Seu canal'}</span>
                <p className="mt-1 max-w-[75%] text-base font-black leading-tight drop-shadow">{title.toUpperCase()}</p>
                <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold">10:24</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Texto grande e legível no celular — pacote com 5 capas.</p>
        </div>
      );
    }
    case 'whatsapp-catalog': {
      const items = parseItems(briefing.items, [{ name: 'Escova progressiva', price: 'R$ 149' }, { name: 'Manicure completa', price: 'R$ 45' }, { name: 'Corte feminino', price: 'R$ 60' }]);
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Catálogo de {business}</p>
          <p className="mt-0.5 text-center text-xs font-semibold text-slate-500">{briefing.hours || 'Seg a sáb, 9h às 19h'}</p>
          <div className="mt-3 space-y-2">
            {items.slice(0, 4).map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-white" style={{ background: palette.primary }}>{item.name.slice(0, 1).toUpperCase()}</span>
                  <span className="text-sm font-bold text-slate-800">{item.name}</span>
                </div>
                <span className="text-sm font-black" style={{ color: palette.primary }}>{item.price || 'Consultar'}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Prévia ilustrativa — montamos com suas fotos e preços reais.</p>
        </div>
      );
    }
    case 'bot-chat':
    case 'ai-chat': {
      const firstService = parseItems(briefing.services, [{ name: 'Escova progressiva', price: 'R$ 149' }])[0];
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Conversa de exemplo — {business}</p>
          <div className="mx-auto mt-3 max-w-[320px] space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">Oi! Quanto custa {firstService.name.toLowerCase()}?</p>
            <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm px-3 py-2 text-xs font-semibold text-white shadow-sm" style={{ background: palette.primary }}>
              Olá! {firstService.name} sai por {firstService.price || 'um valor especial'}. Quer que eu reserve um horário para você? 😊
            </p>
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">Quero! Amanhã de manhã</p>
            <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm px-3 py-2 text-xs font-semibold text-white shadow-sm" style={{ background: palette.primary }}>
              Perfeito! Tenho 9h ou 10h30. Qual prefere? Atendemos {briefing.hours || 'de seg a sáb, 9h às 19h'}.
            </p>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Responde na hora, 24h — você assume a conversa quando quiser.</p>
        </div>
      );
    }
    case 'promo-texts': {
      const offer = briefing.offer || '20% de desconto esta semana';
      const firstService = parseItems(briefing.services, [{ name: 'progressiva', price: '' }])[0];
      const messages = [
        `Oi! 💜 Esta semana tem ${offer} aqui no ${business}. Garanta seu horário respondendo esta mensagem!`,
        `Agenda aberta! Temos horários para ${firstService.name.toLowerCase()} nesta semana. Quer reservar o seu?`,
        `Faz tempo que não te vemos por aqui! Que tal voltar com um cuidado especial? Chama a gente e agende 💅`,
      ];
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">3 das suas 10 mensagens</p>
          <div className="mt-3 space-y-2">
            {messages.map((message, index) => (
              <p key={index} className="rounded-2xl bg-white px-3 py-2.5 text-xs font-semibold leading-relaxed text-slate-700 shadow-sm">{message}</p>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Prontas para copiar e enviar — sem parecer spam.</p>
        </div>
      );
    }
    case 'price-table': {
      const items = parseItems(briefing.items, [{ name: 'Corte feminino', price: 'R$ 60' }, { name: 'Escova progressiva', price: 'R$ 149' }, { name: 'Manicure completa', price: 'R$ 45' }, { name: 'Coloração', price: 'R$ 120' }]);
      return (
        <div className={shell} style={shellStyle}>
          <div className="rounded-3xl bg-white p-4 shadow-sm">
            <p className="text-center text-base font-black" style={{ color: palette.primary }}>{business}</p>
            <p className="text-center text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">Tabela de preços</p>
            <div className="mt-3 space-y-1.5">
              {items.map((item) => (
                <div key={item.name} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-200 pb-1.5">
                  <span className="text-sm font-bold text-slate-800">{item.name}</span>
                  <span className="text-sm font-black" style={{ color: palette.primary }}>{item.price || '—'}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-center text-[11px] font-bold text-slate-500">Agende pelo WhatsApp</p>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Prévia ao vivo: digite seus serviços e preços no briefing e veja mudar.</p>
        </div>
      );
    }
    case 'menu': {
      const items = parseItems(briefing.items, [{ name: 'X-Burger', price: 'R$ 25' }, { name: 'X-Bacon', price: 'R$ 32' }, { name: 'Batata frita', price: 'R$ 18' }, { name: 'Suco natural', price: 'R$ 12' }]);
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-base font-black" style={{ color: palette.primary }}>{business}</p>
          <p className="text-center text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">Cardápio digital</p>
          <div className="mt-3 space-y-2">
            {items.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-sm">
                <span className="text-sm font-bold text-slate-800">{item.name}</span>
                <span className="text-sm font-black" style={{ color: palette.primary }}>{item.price || '—'}</span>
              </div>
            ))}
          </div>
          <button type="button" className="mt-3 flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-black text-white" style={{ background: palette.primary }}>
            <MessageCircle className="h-4 w-4" /> Pedir pelo WhatsApp
          </button>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">O cliente escaneia o QR Code da mesa e pede daqui.</p>
        </div>
      );
    }
    case 'identity':
      return (
        <div className={shell} style={shellStyle}>
          <div className="rounded-3xl bg-white p-4 text-center shadow-sm">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl text-2xl font-black text-white" style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}>{business.slice(0, 1).toUpperCase()}</span>
            <p className="mt-2 text-lg font-black text-slate-800">{business}</p>
            <p className="text-[11px] font-black uppercase tracking-[0.25em]" style={{ color: palette.primary }}>{briefing.segment || 'Sua marca'}</p>
            <div className="mt-3 flex justify-center gap-2">
              {[palette.primary, palette.secondary, '#111827', '#F3F4F6'].map((color) => (
                <span key={color} className="h-8 w-8 rounded-full border border-slate-200" style={{ background: color }} />
              ))}
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-500">Logo + cores + fontes + aplicações</p>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Prévia ilustrativa — criamos conceitos exclusivos para a sua marca.</p>
        </div>
      );
    case 'ad-creatives': {
      const offer = briefing.offer || 'Progressiva R$ 99 só esta semana';
      return (
        <div className={shell} style={shellStyle}>
          <div className="grid grid-cols-3 gap-2">
            {['Feed', 'Stories', 'Google'].map((format, index) => (
              <div key={format} className={`flex flex-col justify-between rounded-2xl p-2 text-white shadow-sm ${index === 1 ? 'aspect-[9/16]' : 'aspect-square'}`} style={{ background: `linear-gradient(150deg, ${index % 2 ? palette.secondary : palette.primary}, ${index % 2 ? palette.primary : palette.secondary})` }}>
                <span className="text-[9px] font-black uppercase tracking-wide opacity-90">{format}</span>
                <span className="text-[11px] font-black leading-tight">{offer}</span>
                <span className="w-fit rounded-full bg-white px-2 py-0.5 text-[9px] font-black text-slate-800">Agendar agora</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">3 criativos nos formatos certos para anunciar.</p>
        </div>
      );
    }
    case 'google-card':
      return (
        <div className={shell} style={shellStyle}>
          <div className="rounded-3xl bg-white p-4 text-center shadow-sm">
            <p className="text-sm font-black text-slate-800">Gostou do atendimento?</p>
            <div className="mt-1 flex justify-center gap-1 text-amber-400">
              {[1, 2, 3, 4, 5].map((star) => <Star key={star} className="h-5 w-5" fill="currentColor" />)}
            </div>
            <p className="mt-1 text-xs font-bold text-slate-600">Avalie o {business} no Google</p>
            <div className="mt-3"><QrIllustrative color="#111827" /></div>
            <p className="mt-2 text-[11px] font-bold text-slate-500">Aponte a câmera e avalie em segundos</p>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">QR Code ilustrativo — o final leva direto à sua avaliação no Google.</p>
        </div>
      );
    case 'seo-report':
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Relatório de exemplo — {business}</p>
          <div className="mt-3 space-y-2">
            {[['Perfil no Google completo', '68%', '#F59E0B'], ['Avaliações e nota média', '82%', palette.primary], ['Fotos e categorias', '45%', '#DC2626'], ['Posição vs. concorrentes', '3º lugar', palette.primary]].map(([label, value, color]) => (
              <div key={label} className="rounded-2xl bg-white px-3 py-2.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">{label}</span>
                  <span className="text-xs font-black" style={{ color }}>{value}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: value.includes('%') ? value : '60%', background: color }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Você recebe o relatório real do seu negócio + correções aplicadas.</p>
        </div>
      );
    case 'reviews':
      return (
        <div className={shell} style={shellStyle}>
          <div className="space-y-2">
            <div className="rounded-2xl bg-white px-3 py-2.5 shadow-sm">
              <div className="flex gap-0.5 text-amber-400">{[1, 2, 3, 4, 5].map((s) => <Star key={s} className="h-3.5 w-3.5" fill="currentColor" />)}</div>
              <p className="mt-1 text-xs font-semibold text-slate-700">“Atendimento maravilhoso, voltarei com certeza!”</p>
              <p className="mt-1.5 rounded-xl bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600"><strong>Resposta do {business}:</strong> Muito obrigada pelo carinho! Será um prazer te receber de novo 💜</p>
            </div>
            <div className="rounded-2xl bg-white px-3 py-2.5 shadow-sm">
              <div className="flex gap-0.5 text-amber-400">{[1, 2, 3].map((s) => <Star key={s} className="h-3.5 w-3.5" fill="currentColor" />)}</div>
              <p className="mt-1 text-xs font-semibold text-slate-700">“Demorou um pouco para ser atendida.”</p>
              <p className="mt-1.5 rounded-xl bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600"><strong>Resposta do {business}:</strong> Pedimos desculpas pela espera! Já ajustamos nossa agenda para te atender no horário. Obrigada pelo retorno 🙏</p>
            </div>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Toda avaliação respondida com educação — elogio e crítica.</p>
        </div>
      );
    case 'campaign-page': {
      const offer = briefing.offer || 'Primeira progressiva por R$ 99';
      const benefits = (briefing.benefits || 'Resultado na primeira visita\nProfissionais especialistas\nAgendamento em 1 minuto').split('\n').map((entry) => entry.trim()).filter(Boolean).slice(0, 4);
      return (
        <div className={shell} style={shellStyle}>
          <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
            <div className="p-4 text-center text-white" style={{ background: `linear-gradient(140deg, ${palette.primary}, ${palette.secondary})` }}>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-90">{business}</p>
              <p className="mt-1 text-xl font-black leading-tight">{offer}</p>
            </div>
            <div className="space-y-1.5 p-4">
              {benefits.map((benefit) => (
                <p key={benefit} className="flex items-center gap-2 text-sm font-bold text-slate-700"><Check className="h-4 w-4 shrink-0" style={{ color: palette.primary }} /> {benefit}</p>
              ))}
              <button type="button" className="mt-2 w-full rounded-full py-2.5 text-sm font-black text-white" style={{ background: palette.primary }}>Quero agendar agora</button>
            </div>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Prévia ao vivo da sua página de campanha.</p>
        </div>
      );
    }
    case 'storefront': {
      const products = parseItems(briefing.products, [{ name: 'Produto em destaque', price: 'R$ 49,90' }, { name: 'Kit promocional', price: 'R$ 89,90' }, { name: 'Novidade da semana', price: 'R$ 34,90' }, { name: 'Mais vendido', price: 'R$ 59,90' }]);
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-base font-black" style={{ color: palette.primary }}>{business}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {products.slice(0, 4).map((product) => (
              <div key={product.name} className="rounded-2xl bg-white p-2.5 shadow-sm">
                <span className="flex h-14 items-center justify-center rounded-xl text-lg font-black text-white" style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}>{product.name.slice(0, 1).toUpperCase()}</span>
                <p className="mt-1.5 text-xs font-bold leading-tight text-slate-800">{product.name}</p>
                <p className="text-sm font-black" style={{ color: palette.primary }}>{product.price || 'Consultar'}</p>
              </div>
            ))}
          </div>
          <button type="button" className="mt-3 flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-black text-white" style={{ background: palette.primary }}>
            <MessageCircle className="h-4 w-4" /> Pedir pelo WhatsApp
          </button>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Sem taxa por venda — o pedido cai no seu WhatsApp.</p>
        </div>
      );
    }
    case 'speed-report':
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Relatório de velocidade — exemplo</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white p-3 text-center shadow-sm">
              <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Antes</p>
              <p className="mt-1 text-2xl font-black text-red-500">42</p>
              <p className="text-xs font-bold text-slate-600">abre em 6,8s</p>
            </div>
            <div className="rounded-2xl bg-white p-3 text-center shadow-sm">
              <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Depois</p>
              <p className="mt-1 text-2xl font-black text-emerald-500">93</p>
              <p className="text-xs font-bold text-slate-600">abre em 1,4s</p>
            </div>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Medimos o seu site ({briefing.siteUrl || 'seu site'}) antes e depois da otimização.</p>
        </div>
      );
    case 'reminders':
      return (
        <div className={shell} style={shellStyle}>
          <div className="mx-auto max-w-[320px] space-y-2">
            <p className="w-fit max-w-[90%] rounded-2xl rounded-bl-sm bg-white px-3 py-2.5 text-xs font-semibold leading-relaxed text-slate-700 shadow-sm">
              Oi, Maria! 💜 Seu horário no <strong>{business}</strong> é amanhã às 14h. Confirma presença?
            </p>
            <div className="flex gap-2">
              <span className="rounded-full px-3 py-1.5 text-xs font-black text-white" style={{ background: palette.primary }}>Confirmar ✓</span>
              <span className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-slate-600 shadow-sm">Remarcar</span>
            </div>
            <p className="ml-auto w-fit rounded-2xl rounded-br-sm px-3 py-2 text-xs font-semibold text-white shadow-sm" style={{ background: palette.primary }}>Confirmado! Até amanhã 😊</p>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">{briefing.reminderWhen || '1 dia antes e no dia'} — menos faltas na sua agenda.</p>
        </div>
      );
    case 'video-ad': {
      const offer = briefing.offer || 'Progressiva R$ 99 só esta semana';
      const scenes = [
        ['0–3s', `Abertura: “${offer}” em destaque`],
        ['3–18s', briefing.offerText || 'Mostramos o serviço, o resultado e o benefício principal'],
        ['18–30s', `Chamada final: agende pelo WhatsApp ${briefing.whatsapp || ''}`.trim()],
      ];
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Roteiro do seu vídeo — {purchaseMode === 'avulso' ? '1 vídeo avulso' : 'pacote mensal (4 vídeos)'}</p>
          <div className="mx-auto mt-3 aspect-[9/16] max-w-[170px] rounded-[1.6rem] p-3 text-white shadow-md" style={{ background: `linear-gradient(160deg, ${palette.primary}, ${palette.secondary})` }}>
            <div className="flex h-full flex-col items-center justify-between py-3 text-center">
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black">{business}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-slate-800"><Play className="h-6 w-6" fill="currentColor" /></span>
              <span className="rounded-lg bg-black/55 px-2 py-1 text-[11px] font-black leading-tight">{offer}</span>
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            {scenes.map(([time, text]) => (
              <p key={time} className="flex gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">
                <span className="shrink-0 font-black" style={{ color: palette.primary }}>{time}</span> {text}
              </p>
            ))}
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Você aprova o roteiro e a primeira versão antes da entrega em MP4.</p>
        </div>
      );
    }
    case 'finance-sheet': {
      const segment = (briefing.segment || 'seu negócio').toLowerCase();
      const revenues = parseItems(briefing.revenues?.split(',').join('\n'), [{ name: 'Serviços', price: '' }, { name: 'Produtos', price: '' }]).slice(0, 2);
      const expenses = parseItems(briefing.expenses?.split(',').join('\n'), [{ name: 'Aluguel', price: '' }, { name: 'Produtos/insumos', price: '' }]).slice(0, 2);
      const rows: Array<[string, string, boolean]> = [
        ...revenues.map((item, index): [string, string, boolean] => [item.name, index === 0 ? '+ R$ 4.850' : '+ R$ 1.240', true]),
        ...expenses.map((item, index): [string, string, boolean] => [item.name, index === 0 ? '− R$ 1.500' : '− R$ 890', false]),
      ];
      return (
        <div className={shell} style={shellStyle}>
          <p className="text-center text-sm font-black text-slate-800">Fluxo de caixa de {business}</p>
          <p className="mt-0.5 text-center text-xs font-semibold text-slate-500">Modelo de exemplo para {segment} — com dados fictícios</p>
          <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm">
            {rows.map(([label, value, positive]) => (
              <div key={label} className="flex items-center justify-between border-b border-slate-100 px-3 py-2 last:border-0">
                <span className="text-xs font-bold text-slate-700">{label}</span>
                <span className={`text-xs font-black ${positive ? 'text-emerald-600' : 'text-red-500'}`}>{value}</span>
              </div>
            ))}
            <div className="flex items-center justify-between px-3 py-2.5" style={{ background: palette.primary }}>
              <span className="text-xs font-black text-white">Sobrou no mês</span>
              <span className="text-sm font-black text-white">R$ 3.700</span>
            </div>
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">Sua planilha é montada com os seus dados reais + guia rápido de uso.</p>
        </div>
      );
    }
    default:
      return (
        <div className={shell} style={shellStyle}>
          <p className="flex items-center justify-center gap-2 text-center text-sm font-black text-slate-800"><Phone className="h-4 w-4" /> {business}</p>
          <p className="mt-2 text-center text-xs font-semibold text-slate-500">Preencha o briefing e veja aqui uma prévia do seu serviço.</p>
        </div>
      );
  }
}

export function ownServicePriceLabel(service: OwnServiceData) {
  if (service.oneTimePriceCents > 0 && service.billingType === 'recurring') {
    return {
      main: formatBRL(service.oneTimePriceCents),
      detail: `${service.oneTimeLabel || 'Avulso'} · ou ${formatBRL(service.monthlyCents)}/mês`,
    };
  }
  if (service.billingType === 'recurring') {
    return {
      main: `${formatBRL(service.monthlyCents)}/mês`,
      detail: service.priceCents > 0 ? `+ ${formatBRL(service.priceCents)} de montagem` : 'sem taxa de entrada',
    };
  }
  return { main: formatBRL(service.priceCents), detail: 'pagamento único' };
}
