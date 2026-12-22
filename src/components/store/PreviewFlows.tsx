import { useMemo, useState } from 'react';
import { CalendarCheck, Check, ChevronLeft, Clock, MapPin, MessageCircle, Minus, Plus, Send, ShoppingBag, X } from 'lucide-react';
import type { SiteContent, SiteServiceContent } from './SiteRenderer';

// Fluxos funcionais da prévia dos modelos (22/12/2026): o visitante testa o
// site como o cliente final usaria — agendamento, pedido/carrinho, orçamento
// e contato completos, sem gravar compromisso real (demonstração rotulada).

export type PreviewFlowKind = 'booking' | 'menu' | 'shop' | 'quote';
export type PreviewFlowRequest =
  | { type: 'main'; serviceIndex?: number }
  | { type: 'whatsapp' }
  | { type: 'address' };

const BOOKING_SEGMENTS = ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'clinicas-saude', 'academias', 'pet-shops'];
const SHOP_SEGMENTS = ['lojas-varejo', 'floricultura'];
const QUOTE_SEGMENTS = ['contabilidade', 'advocacia'];

export function previewFlowKind(segmentSlug: string): PreviewFlowKind {
  if (segmentSlug === 'restaurantes') return 'menu';
  if (SHOP_SEGMENTS.includes(segmentSlug)) return 'shop';
  if (QUOTE_SEGMENTS.includes(segmentSlug)) return 'quote';
  if (BOOKING_SEGMENTS.includes(segmentSlug)) return 'booking';
  return 'booking';
}

export const FLOW_CTA: Record<PreviewFlowKind, { primary: string; service: string; servicesTitle: string; finalTitle: string }> = {
  booking: { primary: 'Agendar agora', service: 'Agendar', servicesTitle: 'Nossos serviços', finalTitle: 'Pronto para agendar?' },
  menu: { primary: 'Ver cardápio e pedir', service: 'Adicionar', servicesTitle: 'Cardápio', finalTitle: 'Bateu a fome?' },
  shop: { primary: 'Ver produtos', service: 'Adicionar ao carrinho', servicesTitle: 'Nossos produtos', finalTitle: 'Gostou de algo?' },
  quote: { primary: 'Solicitar orçamento', service: 'Solicitar orçamento', servicesTitle: 'Áreas de atuação', finalTitle: 'Vamos conversar?' },
};

const PROFESSIONALS: Record<string, string[]> = {
  saloes: ['Camila (cabelo)', 'Juliana (cor)', 'Fernanda (unhas)'],
  barbearia: ['Rafael', 'Diego', 'Thiago'],
  'clinica-estetica': ['Dra. Paula', 'Dra. Renata'],
  'unhas-design': ['Beatriz', 'Larissa'],
  'clinicas-saude': ['Dr. André (clínico)', 'Dra. Marina (pediatra)', 'Fisio. Carlos'],
  academias: ['Prof. Lucas', 'Profa. Aline'],
  'pet-shops': ['Equipe banho', 'Equipe tosa'],
};

// Dias abertos (0=domingo) e janela de horários plausível por segmento.
const SCHEDULE: Record<string, { days: number[]; from: number; to: number; step: number }> = {
  saloes: { days: [2, 3, 4, 5, 6], from: 9, to: 19, step: 60 },
  barbearia: { days: [1, 2, 3, 4, 5, 6], from: 9, to: 20, step: 60 },
  'clinica-estetica': { days: [1, 2, 3, 4, 5, 6], from: 8, to: 19, step: 60 },
  'unhas-design': { days: [2, 3, 4, 5, 6], from: 9, to: 18, step: 60 },
  'clinicas-saude': { days: [1, 2, 3, 4, 5, 6], from: 7, to: 19, step: 60 },
  academias: { days: [1, 2, 3, 4, 5, 6], from: 6, to: 22, step: 60 },
  'pet-shops': { days: [1, 2, 3, 4, 5, 6], from: 8, to: 18, step: 60 },
  restaurantes: { days: [2, 3, 4, 5, 6, 0], from: 11, to: 23, step: 60 },
  contabilidade: { days: [1, 2, 3, 4, 5], from: 8, to: 18, step: 60 },
  advocacia: { days: [1, 2, 3, 4, 5], from: 9, to: 18, step: 60 },
};

export function serviceDurationLabel(service: SiteServiceContent): string {
  const name = service.name.toLowerCase();
  if (/progressiva|coloração|alongamento|botox/.test(name)) return '2h';
  if (/combo|limpeza|drenagem|check-up|personal|banho|tosa/.test(name)) return '1h';
  if (/corte|barba|manicure|esmaltação|consulta|clínica|pediatria|fisioterapia|experimental|aula/.test(name)) return '45 min';
  return '1h';
}

export function parsePriceCents(priceLabel: string): number | null {
  if (/grátis|gratis|incluso/i.test(priceLabel)) return 0;
  const match = priceLabel.replace(/\./g, '').match(/R\$\s*([\d]+(?:,\d{2})?)/);
  if (!match) return null;
  return Math.round(parseFloat(match[1].replace(',', '.')) * 100);
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

interface DayOption { key: string; label: string; weekday: string }
export function nextOpenDays(segmentSlug: string, count = 7): DayOption[] {
  const schedule = SCHEDULE[segmentSlug] || SCHEDULE.saloes;
  const days: DayOption[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  while (days.length < count) {
    cursor.setDate(cursor.getDate() + 1);
    if (!schedule.days.includes(cursor.getDay())) continue;
    days.push({
      key: cursor.toISOString().slice(0, 10),
      label: cursor.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      weekday: cursor.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
    });
  }
  return days;
}

export function slotsFor(segmentSlug: string, dayKey: string): { time: string; taken: boolean }[] {
  const schedule = SCHEDULE[segmentSlug] || SCHEDULE.saloes;
  const slots: { time: string; taken: boolean }[] = [];
  // Ocupação determinística por dia/horário: alguns horários "já reservados".
  const seed = dayKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  for (let hour = schedule.from; hour < schedule.to; hour += schedule.step / 60) {
    slots.push({ time: `${String(hour).padStart(2, '0')}:00`, taken: (seed + hour * 7) % 5 === 0 });
  }
  return slots;
}

const inputClass = 'w-full rounded-2xl border border-slate-300 px-4 py-3 text-base text-slate-900 outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-200';
const labelClass = 'mb-1 block text-base font-bold text-slate-800';

interface FlowProps {
  segmentSlug: string;
  site: SiteContent;
  request: PreviewFlowRequest;
  primaryColor: string;
  onClose: () => void;
}

export default function PreviewFlow({ segmentSlug, site, request, primaryColor, onClose }: FlowProps) {
  const kind = previewFlowKind(segmentSlug);
  const [step, setStep] = useState(0);
  const [serviceIndex, setServiceIndex] = useState(request.type === 'main' && request.serviceIndex != null ? request.serviceIndex : 0);
  const [professional, setProfessional] = useState('');
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [note, setNote] = useState('');
  const [quantities, setQuantities] = useState<Record<number, number>>(() =>
    request.type === 'main' && request.serviceIndex != null ? { [request.serviceIndex]: 1 } : {},
  );
  const [fulfillment, setFulfillment] = useState<'entrega' | 'retirada' | 'reserva'>('entrega');
  const [people, setPeople] = useState('2');
  const [meetingMode, setMeetingMode] = useState<'online' | 'presencial'>('online');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const professionals = PROFESSIONALS[segmentSlug] || [];
  const days = useMemo(() => nextOpenDays(segmentSlug), [segmentSlug]);
  const slots = useMemo(() => (day ? slotsFor(segmentSlug, day) : []), [segmentSlug, day]);
  const service = site.services[serviceIndex] || site.services[0];
  const cartItems = site.services.map((item, index) => ({ item, index, qty: quantities[index] || 0 })).filter((entry) => entry.qty > 0);
  const cartTotal = cartItems.reduce((sum, entry) => sum + (parsePriceCents(entry.item.priceLabel) || 0) * entry.qty, 0);
  const dayLabel = days.find((d) => d.key === day);

  const titles: Record<PreviewFlowKind, string> = {
    booking: 'Agendar horário',
    menu: 'Fazer pedido',
    shop: 'Seu carrinho',
    quote: 'Solicitar orçamento',
  };

  function validateContact() {
    if (name.trim().length < 2) { setError('Informe seu nome para continuar.'); return false; }
    if (whatsapp.replace(/\D/g, '').length < 10) { setError('Informe um WhatsApp válido com DDD.'); return false; }
    setError('');
    return true;
  }

  const primaryBtn = 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-black text-white transition disabled:cursor-not-allowed disabled:opacity-40';
  const choiceBtn = (active: boolean) =>
    `min-h-11 rounded-2xl border-2 px-4 py-2 text-base font-bold transition ${active ? 'text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'}`;

  function shell(title: string, children: React.ReactNode) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
        <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-2xl font-black text-slate-900">{title}</h3>
              <p className="text-sm font-semibold text-slate-500">{site.businessName}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300 text-slate-700 hover:bg-slate-50">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-3 rounded-2xl bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900">
            Demonstração: teste o fluxo como seu cliente usaria — nada é gravado de verdade.
          </p>
          <div className="mt-4">{children}</div>
        </div>
      </div>
    );
  }

  function success(title: string, lines: string[]) {
    return shell(title, (
      <div className="text-center">
        <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <Check className="h-9 w-9" aria-hidden="true" />
        </span>
        <div className="mt-4 space-y-1 text-left">
          {lines.map((line) => <p key={line} className="rounded-xl bg-slate-50 px-4 py-2 text-base font-semibold text-slate-800">{line}</p>)}
        </div>
        <p className="mt-4 text-base leading-6 text-slate-600">
          No seu site de verdade, isso chega na hora no seu painel e no seu WhatsApp — e o cliente recebe a confirmação automática.
        </p>
        <button type="button" onClick={onClose} className={`${primaryBtn} mt-5`} style={{ backgroundColor: primaryColor }}>Voltar para a prévia</button>
      </div>
    ));
  }

  if (request.type === 'whatsapp') {
    return shell('WhatsApp', (
      <div>
        <p className="text-base leading-6 text-slate-700">No site do seu negócio, este botão abre a conversa direto no seu WhatsApp:</p>
        <p className="mt-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xl font-black text-emerald-800">
          <MessageCircle className="h-6 w-6" aria-hidden="true" /> {site.phone}
        </p>
        <p className="mt-2 text-sm font-semibold text-slate-500">Número de demonstração — o seu entra na ativação.</p>
        <button type="button" onClick={onClose} className={`${primaryBtn} mt-5`} style={{ backgroundColor: primaryColor }}>Entendi</button>
      </div>
    ));
  }

  if (request.type === 'address') {
    return shell('Como chegar', (
      <div>
        <p className="flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-lg font-black text-slate-900">
          <MapPin className="h-6 w-6 shrink-0" style={{ color: primaryColor }} aria-hidden="true" /> {site.address}
        </p>
        <ul className="mt-3 space-y-1.5">
          {site.hours.map((entry) => (
            <li key={entry.days} className="flex justify-between gap-3 text-base text-slate-700">
              <span className="font-semibold">{entry.days}</span><span className="font-black">{entry.time}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm font-semibold text-slate-500">Endereço de demonstração — no seu site, este botão abre a rota no mapa até o seu negócio.</p>
        <button type="button" onClick={onClose} className={`${primaryBtn} mt-5`} style={{ backgroundColor: primaryColor }}>Entendi</button>
      </div>
    ));
  }

  if (done) {
    if (kind === 'booking') {
      return success('Horário reservado!', [
        `${service.name} · ${service.priceLabel} · ${serviceDurationLabel(service)}`,
        ...(professional ? [`Profissional: ${professional}`] : []),
        `${dayLabel ? `${dayLabel.weekday} ${dayLabel.label}` : day} às ${time}`,
        `${name} · WhatsApp ${whatsapp}`,
      ]);
    }
    if (kind === 'quote') {
      return success('Pedido enviado!', [
        `Assunto: ${service.name}`,
        `Reunião ${meetingMode}${dayLabel ? ` · ${dayLabel.weekday} ${dayLabel.label} às ${time}` : ''}`,
        `${name} · WhatsApp ${whatsapp}`,
      ]);
    }
    if (fulfillment === 'reserva') {
      return success('Mesa reservada!', [
        `${people} pessoas · ${dayLabel ? `${dayLabel.weekday} ${dayLabel.label}` : day} às ${time}`,
        `${name} · WhatsApp ${whatsapp}`,
      ]);
    }
    return success(kind === 'menu' ? 'Pedido confirmado!' : 'Pedido recebido!', [
      ...cartItems.map((entry) => `${entry.qty}× ${entry.item.name} — ${formatCents((parsePriceCents(entry.item.priceLabel) || 0) * entry.qty)}`),
      `Total: ${formatCents(cartTotal)}`,
      fulfillment === 'entrega' ? 'Entrega no endereço informado' : 'Retirada no local',
      `${name} · WhatsApp ${whatsapp}`,
    ]);
  }

  const contactFields = (
    <div className="space-y-3">
      <div>
        <label className={labelClass} htmlFor="preview-name">Seu nome</label>
        <input id="preview-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Maria Silva" autoComplete="name" />
      </div>
      <div>
        <label className={labelClass} htmlFor="preview-whatsapp">Seu WhatsApp (com DDD)</label>
        <input id="preview-whatsapp" className={inputClass} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(14) 99999-9999" inputMode="tel" autoComplete="tel" />
      </div>
      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-base font-bold text-red-700" role="alert">{error}</p>}
    </div>
  );

  const dayTimePicker = (
    <div>
      <p className={labelClass}>Escolha o dia</p>
      <div className="flex flex-wrap gap-2">
        {days.map((d) => (
          <button key={d.key} type="button" onClick={() => { setDay(d.key); setTime(''); }} className={choiceBtn(day === d.key)} style={day === d.key ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>
            {d.weekday} {d.label}
          </button>
        ))}
      </div>
      {day && (
        <>
          <p className={`${labelClass} mt-4`}>Horários disponíveis</p>
          <div className="flex flex-wrap gap-2">
            {slots.map((slot) => (
              <button key={slot.time} type="button" disabled={slot.taken} onClick={() => setTime(slot.time)}
                className={`${choiceBtn(time === slot.time)} ${slot.taken ? 'cursor-not-allowed opacity-40 line-through' : ''}`}
                style={time === slot.time ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>
                {slot.time}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-500">Horários riscados já estão reservados.</p>
        </>
      )}
    </div>
  );

  const backBtn = step > 0 && (
    <button type="button" onClick={() => setStep(step - 1)} className="mb-3 inline-flex min-h-11 items-center gap-1 rounded-full border border-slate-300 px-4 text-base font-bold text-slate-700 hover:bg-slate-50">
      <ChevronLeft className="h-5 w-5" aria-hidden="true" /> Voltar
    </button>
  );

  if (kind === 'booking') {
    const steps = ['servico', ...(professionals.length ? ['profissional'] : []), 'horario', 'dados'];
    const current = steps[step];
    return shell(titles.booking, (
      <div>
        {backBtn}
        {current === 'servico' && (
          <div>
            <p className={labelClass}>1. Escolha o serviço</p>
            <div className="space-y-2">
              {site.services.map((item, index) => (
                <button key={item.name} type="button" onClick={() => setServiceIndex(index)} aria-pressed={serviceIndex === index}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left ${serviceIndex === index ? 'bg-slate-50' : 'border-slate-200 bg-white'}`}
                  style={serviceIndex === index ? { borderColor: primaryColor } : undefined}>
                  <span>
                    <span className="block text-base font-black text-slate-900">{item.name}</span>
                    <span className="flex items-center gap-1 text-sm font-semibold text-slate-500"><Clock className="h-4 w-4" aria-hidden="true" /> {serviceDurationLabel(item)}</span>
                  </span>
                  <span className="shrink-0 text-base font-black" style={{ color: primaryColor }}>{item.priceLabel}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setStep(step + 1)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
          </div>
        )}
        {current === 'profissional' && (
          <div>
            <p className={labelClass}>2. Com quem você quer agendar?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setProfessional('')} className={choiceBtn(professional === '')} style={professional === '' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Sem preferência</button>
              {professionals.map((pro) => (
                <button key={pro} type="button" onClick={() => setProfessional(pro)} className={choiceBtn(professional === pro)} style={professional === pro ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>{pro}</button>
              ))}
            </div>
            <button type="button" onClick={() => setStep(step + 1)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
          </div>
        )}
        {current === 'horario' && (
          <div>
            <p className={labelClass}>{professionals.length ? '3' : '2'}. Dia e horário — {service.name}</p>
            {dayTimePicker}
            <button type="button" disabled={!day || !time} onClick={() => setStep(step + 1)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
          </div>
        )}
        {current === 'dados' && (
          <div>
            <p className={labelClass}>Para confirmar a reserva</p>
            <p className="mb-3 rounded-2xl bg-slate-50 px-4 py-3 text-base font-bold text-slate-800">
              {service.name} · {service.priceLabel}{professional ? ` · ${professional}` : ''} · {dayLabel ? `${dayLabel.weekday} ${dayLabel.label}` : ''} às {time}
            </p>
            {contactFields}
            <button type="button" onClick={() => validateContact() && setDone(true)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>
              <CalendarCheck className="h-5 w-5" aria-hidden="true" /> Confirmar agendamento
            </button>
          </div>
        )}
      </div>
    ));
  }

  if (kind === 'quote') {
    return shell(titles.quote, (
      <div>
        {backBtn}
        {step === 0 && (
          <div>
            <p className={labelClass}>1. Sobre o que você quer falar?</p>
            <div className="space-y-2">
              {site.services.map((item, index) => (
                <button key={item.name} type="button" onClick={() => setServiceIndex(index)} aria-pressed={serviceIndex === index}
                  className={`w-full rounded-2xl border-2 px-4 py-3 text-left ${serviceIndex === index ? 'bg-slate-50' : 'border-slate-200 bg-white'}`}
                  style={serviceIndex === index ? { borderColor: primaryColor } : undefined}>
                  <span className="block text-base font-black text-slate-900">{item.name}</span>
                  <span className="text-sm font-semibold text-slate-500">{item.priceLabel}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setStep(1)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
          </div>
        )}
        {step === 1 && (
          <div>
            <p className={labelClass}>2. Como prefere a primeira conversa?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMeetingMode('online')} className={choiceBtn(meetingMode === 'online')} style={meetingMode === 'online' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Online (videochamada)</button>
              <button type="button" onClick={() => setMeetingMode('presencial')} className={choiceBtn(meetingMode === 'presencial')} style={meetingMode === 'presencial' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Presencial</button>
            </div>
            <div className="mt-4">{dayTimePicker}</div>
            <button type="button" disabled={!day || !time} onClick={() => setStep(2)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
          </div>
        )}
        {step === 2 && (
          <div>
            <p className={labelClass}>3. Seus dados</p>
            {contactFields}
            <div className="mt-3">
              <label className={labelClass} htmlFor="preview-note">Descreva rapidamente sua necessidade</label>
              <textarea id="preview-note" className={inputClass} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: quero abrir uma empresa e entender os custos" />
            </div>
            <button type="button" onClick={() => validateContact() && setDone(true)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>
              <Send className="h-5 w-5" aria-hidden="true" /> Enviar pedido
            </button>
          </div>
        )}
      </div>
    ));
  }

  // menu / shop: catálogo com quantidades, carrinho e fechamento
  return shell(titles[kind], (
    <div>
      {backBtn}
      {step === 0 && (
        <div>
          {kind === 'menu' && (
            <div className="mb-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => setFulfillment('entrega')} className={choiceBtn(fulfillment !== 'reserva')} style={fulfillment !== 'reserva' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Pedir para entrega/retirada</button>
              <button type="button" onClick={() => setFulfillment('reserva')} className={choiceBtn(fulfillment === 'reserva')} style={fulfillment === 'reserva' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Reservar mesa</button>
            </div>
          )}
          {fulfillment === 'reserva' ? (
            <div>
              <p className={labelClass}>Quantas pessoas?</p>
              <div className="flex flex-wrap gap-2">
                {['2', '3', '4', '5', '6+'].map((option) => (
                  <button key={option} type="button" onClick={() => setPeople(option)} className={choiceBtn(people === option)} style={people === option ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>{option}</button>
                ))}
              </div>
              <div className="mt-4">{dayTimePicker}</div>
              <button type="button" disabled={!day || !time} onClick={() => setStep(1)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>Continuar</button>
            </div>
          ) : (
            <div>
              <p className={labelClass}>{kind === 'menu' ? 'Monte seu pedido' : 'Escolha os produtos'}</p>
              <div className="space-y-2">
                {site.services.map((item, index) => {
                  const qty = quantities[index] || 0;
                  const cents = parsePriceCents(item.priceLabel);
                  return (
                    <div key={item.name} className="flex items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-black text-slate-900">{item.name}</p>
                        <p className="text-sm font-semibold text-slate-500">{item.priceLabel}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button type="button" aria-label={`Diminuir ${item.name}`} disabled={qty === 0}
                          onClick={() => setQuantities({ ...quantities, [index]: Math.max(0, qty - 1) })}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 text-slate-700 disabled:opacity-30">
                          <Minus className="h-5 w-5" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center text-lg font-black" aria-label={`Quantidade de ${item.name}`}>{qty}</span>
                        <button type="button" aria-label={`Adicionar ${item.name}`}
                          onClick={() => setQuantities({ ...quantities, [index]: qty + 1 })}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-white" style={{ backgroundColor: primaryColor }}>
                          <Plus className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </div>
                      {cents != null && qty > 0 && <span className="hidden shrink-0 text-base font-black sm:block" style={{ color: primaryColor }}>{formatCents(cents * qty)}</span>}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 flex items-center justify-between text-lg font-black text-slate-900">
                <span className="flex items-center gap-2"><ShoppingBag className="h-5 w-5" aria-hidden="true" /> Total</span>
                <span>{formatCents(cartTotal)}</span>
              </p>
              <button type="button" disabled={cartItems.length === 0} onClick={() => setStep(1)} className={`${primaryBtn} mt-3`} style={{ backgroundColor: primaryColor }}>
                {cartItems.length === 0 ? 'Adicione um item para continuar' : 'Continuar para fechar'}
              </button>
            </div>
          )}
        </div>
      )}
      {step === 1 && (
        <div>
          {fulfillment !== 'reserva' && (
            <>
              <p className={labelClass}>Como você quer receber?</p>
              <div className="mb-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => setFulfillment('entrega')} className={choiceBtn(fulfillment === 'entrega')} style={fulfillment === 'entrega' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Entrega</button>
                <button type="button" onClick={() => setFulfillment('retirada')} className={choiceBtn(fulfillment === 'retirada')} style={fulfillment === 'retirada' ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}>Retirar no local</button>
              </div>
              <div className="mb-3 space-y-1 rounded-2xl bg-slate-50 px-4 py-3">
                {cartItems.map((entry) => (
                  <p key={entry.index} className="flex justify-between text-base font-semibold text-slate-800">
                    <span>{entry.qty}× {entry.item.name}</span><span>{formatCents((parsePriceCents(entry.item.priceLabel) || 0) * entry.qty)}</span>
                  </p>
                ))}
                <p className="flex justify-between border-t border-slate-200 pt-1 text-lg font-black text-slate-900"><span>Total</span><span>{formatCents(cartTotal)}</span></p>
              </div>
            </>
          )}
          {contactFields}
          <button type="button" onClick={() => validateContact() && setDone(true)} className={`${primaryBtn} mt-4`} style={{ backgroundColor: primaryColor }}>
            <Check className="h-5 w-5" aria-hidden="true" /> {fulfillment === 'reserva' ? 'Confirmar reserva' : 'Confirmar pedido'}
          </button>
          <p className="mt-2 text-center text-sm font-semibold text-slate-500">Pagamento combinado na entrega/retirada, como no seu site.</p>
        </div>
      )}
    </div>
  ));
}
