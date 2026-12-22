import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Loader2, MessageCircle, Send } from 'lucide-react';

type Service = { id: string; name: string; durationMinutes: number; price?: string; priceCents?: number | null };
type Professional = { id: string; name: string };
type Slot = { time: string; startsAt: string; endsAt: string };
type BlogPost = { id: string; slug: string; title: string; excerpt?: string; body: string; published_at?: string };
type CustomPage = { id: string; slug: string; title: string; body: string };

export function emitSiteEvent(siteKey: string, eventType: string) {
  if (!siteKey) return;
  fetch('/api/store/site-events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteKey, eventType }),
    keepalive: true,
  }).catch(() => undefined);
}

function todayKey(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return date.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export default function PublicSiteActions({
  publicKey,
  businessName,
  bookingEnabled,
  contactEnabled,
  whatsapp,
  blogPosts = [],
  customPages = [],
  focus = 'all',
}: {
  publicKey: string;
  businessName: string;
  bookingEnabled: boolean;
  contactEnabled: boolean;
  whatsapp?: string;
  blogPosts?: BlogPost[];
  customPages?: CustomPage[];
  focus?: 'all' | 'agendamento' | 'contato';
}) {
  const [services, setServices] = useState<Service[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [date, setDate] = useState(todayKey(1));
  const [serviceId, setServiceId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '', notes: '' });
  const [bookingStatus, setBookingStatus] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [contact, setContact] = useState({ name: '', email: '', phone: '', message: '', consent: false });
  const [contactStatus, setContactStatus] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [openPage, setOpenPage] = useState<string | null>(null);

  const loadAvailability = useCallback(async () => {
    if (!bookingEnabled) return;
    const params = new URLSearchParams({ date });
    if (serviceId) params.set('serviceId', serviceId);
    if (professionalId) params.set('professionalId', professionalId);
    const response = await fetch(
      `/api/store/public/booking/${encodeURIComponent(publicKey)}/availability?${params}`,
      { cache: 'no-store' },
    ).catch(() => null);
    if (!response?.ok) { setSlots([]); return; }
    const data = await response.json().catch(() => ({}));
    setServices(Array.isArray(data.services) ? data.services : []);
    setProfessionals(Array.isArray(data.professionals) ? data.professionals : []);
    setSlots(Array.isArray(data.slots) ? data.slots : []);
    if (!serviceId && data.services?.[0]) setServiceId(data.services[0].id);
    if (!professionalId && data.professionals?.[0]) setProfessionalId(data.professionals[0].id);
  }, [bookingEnabled, publicKey, date, serviceId, professionalId]);

  useEffect(() => { loadAvailability(); }, [loadAvailability]);

  const whatsappHref = useMemo(() => {
    const digits = String(whatsapp || '').replace(/\D/g, '');
    return digits ? `https://wa.me/${digits}` : '';
  }, [whatsapp]);

  async function submitBooking() {
    if (!selectedSlot) { setBookingStatus('Escolha um horário livre.'); return; }
    setBookingBusy(true);
    setBookingStatus('');
    try {
      const response = await fetch(`/api/store/public/booking/${encodeURIComponent(publicKey)}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId, professionalId, startsAt: selectedSlot,
          customerName: customer.name, customerPhone: customer.phone,
          customerEmail: customer.email, notes: customer.notes,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Não foi possível agendar.');
      setBookingStatus(data.message || 'Agendamento recebido. O negócio confirma em seguida.');
      setSelectedSlot('');
      loadAvailability();
    } catch (cause) {
      setBookingStatus(cause instanceof Error ? cause.message : 'Não foi possível agendar.');
    } finally { setBookingBusy(false); }
  }

  async function submitContact() {
    setContactBusy(true);
    setContactStatus('');
    try {
      const response = await fetch(`/api/public/sites/${encodeURIComponent(publicKey)}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...contact, subject: `Contato pelo site — ${businessName}` }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Não foi possível enviar.');
      setContactStatus(data.message || 'Mensagem recebida.');
      setContact({ name: '', email: '', phone: '', message: '', consent: false });
    } catch (cause) {
      setContactStatus(cause instanceof Error ? cause.message : 'Não foi possível enviar.');
    } finally { setContactBusy(false); }
  }

  const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900';
  const showBooking = bookingEnabled && focus !== 'contato';
  const showContact = contactEnabled && focus !== 'agendamento';

  return (
    <section className="mx-auto w-full max-w-5xl space-y-8 px-4 py-10">
      {showBooking && (
        <div className="rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <CalendarCheck2 className="h-7 w-7" /> Agende seu horário
          </h2>
          <p className="mt-2 text-base text-slate-700">Escolha serviço, profissional e horário. Você recebe a confirmação do negócio.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="text-base font-bold text-slate-800">Serviço
              <select className={inputClass} value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}{service.price ? ` — ${service.price}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-base font-bold text-slate-800">Profissional
              <select className={inputClass} value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
                {professionals.map((professional) => (
                  <option key={professional.id} value={professional.id}>{professional.name}</option>
                ))}
              </select>
            </label>
            <label className="text-base font-bold text-slate-800">Dia
              <input type="date" className={inputClass} value={date} min={todayKey()} onChange={(event) => setDate(event.target.value)} />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {slots.length === 0 && <p className="text-base text-slate-700">Sem horários livres neste dia. Tente outro dia.</p>}
            {slots.map((slot) => (
              <button
                key={slot.startsAt}
                type="button"
                onClick={() => setSelectedSlot(slot.startsAt)}
                className={`rounded-xl px-4 py-3 text-base font-bold ${selectedSlot === slot.startsAt ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-900'}`}
              >
                {slot.time}
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <input className={inputClass} placeholder="Seu nome" value={customer.name} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} />
            <input className={inputClass} placeholder="Seu WhatsApp/telefone" value={customer.phone} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} />
            <input className={inputClass} placeholder="Seu e-mail (opcional)" value={customer.email} onChange={(event) => setCustomer({ ...customer, email: event.target.value })} />
            <input className={inputClass} placeholder="Observação (opcional)" value={customer.notes} onChange={(event) => setCustomer({ ...customer, notes: event.target.value })} />
          </div>
          <button
            type="button"
            disabled={bookingBusy}
            onClick={submitBooking}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-base font-black text-white disabled:opacity-60"
          >
            {bookingBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CalendarCheck2 className="h-5 w-5" />}
            Confirmar agendamento
          </button>
          {bookingStatus && <p className="mt-3 text-base font-bold text-slate-900">{bookingStatus}</p>}
        </div>
      )}

      {showContact && (
        <div className="rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <Send className="h-7 w-7" /> Fale com {businessName}
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <input className={inputClass} placeholder="Seu nome" value={contact.name} onChange={(event) => setContact({ ...contact, name: event.target.value })} />
            <input className={inputClass} placeholder="Seu telefone/WhatsApp" value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} />
            <input className={`${inputClass} sm:col-span-2`} placeholder="Seu e-mail" value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} />
            <textarea className={`${inputClass} sm:col-span-2`} rows={4} placeholder="Sua mensagem" value={contact.message} onChange={(event) => setContact({ ...contact, message: event.target.value })} />
          </div>
          <label className="mt-4 flex items-start gap-3 text-base text-slate-800">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={contact.consent} onChange={(event) => setContact({ ...contact, consent: event.target.checked })} />
            Aceito o uso dos meus dados para atendimento.
          </label>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={contactBusy}
              onClick={submitContact}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-base font-black text-white disabled:opacity-60"
            >
              {contactBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              Enviar mensagem
            </button>
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                onClick={() => emitSiteEvent(publicKey, 'whatsapp_click')}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-base font-black text-white"
              >
                <MessageCircle className="h-5 w-5" /> WhatsApp
              </a>
            )}
          </div>
          {contactStatus && <p className="mt-3 text-base font-bold text-slate-900">{contactStatus}</p>}
        </div>
      )}

      {focus === 'all' && blogPosts.length > 0 && (
        <div className="rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-2xl font-black text-slate-900">Blog</h2>
          <div className="mt-4 space-y-4">
            {blogPosts.map((post) => (
              <article key={post.id} className="rounded-2xl border border-slate-200 p-5">
                <button type="button" className="text-left text-xl font-black text-slate-900" onClick={() => setOpenPost(openPost === post.id ? null : post.id)}>
                  {post.title}
                </button>
                {post.excerpt && <p className="mt-1 text-base text-slate-700">{post.excerpt}</p>}
                {openPost === post.id && <p className="mt-3 whitespace-pre-wrap text-base leading-7 text-slate-800">{post.body}</p>}
              </article>
            ))}
          </div>
        </div>
      )}

      {focus === 'all' && customPages.length > 0 && (
        <div className="rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-2xl font-black text-slate-900">Páginas</h2>
          <div className="mt-4 space-y-4">
            {customPages.map((page) => (
              <article key={page.id} className="rounded-2xl border border-slate-200 p-5">
                <button type="button" className="text-left text-xl font-black text-slate-900" onClick={() => setOpenPage(openPage === page.id ? null : page.id)}>
                  {page.title}
                </button>
                {openPage === page.id && <p className="mt-3 whitespace-pre-wrap text-base leading-7 text-slate-800">{page.body}</p>}
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
