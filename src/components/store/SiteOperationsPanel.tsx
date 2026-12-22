import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck2, FileText, Globe2, Loader2, Newspaper, Wrench } from 'lucide-react';

type Appointment = {
  id: string; service_name: string; professional_name: string; customer_name: string;
  customer_phone?: string; customer_email?: string; starts_at: string; status: string; notes?: string;
};
type BookingSettings = {
  enabled: boolean; slotMinutes: number; bufferMinutes: number; advanceDays: number;
  services: Array<{ id: string; name: string; durationMinutes: number; price?: string }>;
  professionals: Array<{ id: string; name: string }>;
  weeklyHours: Record<string, Array<[string, string]>>;
};
type BlogPost = { id: string; title: string; body: string; status: string; published_at?: string };
type CustomPage = { id: string; title: string; slug: string; body: string; status: string };
type ServiceRequest = {
  id: string; addon_name?: string; request_type: string; status: string;
  due_at?: string; delivery_note?: string; delivery_url?: string; delivered_at?: string;
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Aguardando confirmação', confirmed: 'Confirmado', cancelled: 'Cancelado',
  completed: 'Concluído', no_show: 'Faltou',
  solicitado: 'Solicitado', em_producao: 'Em produção', aguardando_cliente: 'Aguardando você',
  entregue: 'Entregue', cancelado: 'Cancelado', draft: 'Rascunho', published: 'Publicado',
};
const DAY_LABEL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir.');
  return data;
}

export default function SiteOperationsPanel({ subdomainUrl }: { subdomainUrl?: string | null }) {
  const [settings, setSettings] = useState<BookingSettings | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [bookingEnabled, setBookingEnabled] = useState(false);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [blogEnabled, setBlogEnabled] = useState(false);
  const [pages, setPages] = useState<CustomPage[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [newService, setNewService] = useState('');
  const [newProfessional, setNewProfessional] = useState('');
  const [postForm, setPostForm] = useState({ title: '', body: '' });
  const [pageForm, setPageForm] = useState({ title: '', body: '' });

  const load = useCallback(async () => {
    const [booking, blog, pageData, requestData] = await Promise.all([
      api('/api/store/my-booking').catch(() => null),
      api('/api/store/my-blog').catch(() => null),
      api('/api/store/my-pages').catch(() => null),
      api('/api/store/my-service-requests').catch(() => null),
    ]);
    if (booking) {
      setSettings(booking.settings);
      setAppointments(booking.appointments || []);
      setBookingEnabled(Boolean(booking.bookingEnabled));
    }
    if (blog) { setPosts(blog.posts || []); setBlogEnabled(Boolean(blog.blogEnabled)); }
    if (pageData) setPages(pageData.pages || []);
    if (requestData) setRequests(requestData.requests || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      setMessage(success);
      await load();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Não foi possível concluir.');
    } finally { setBusy(false); }
  }

  async function saveSettings(next: BookingSettings) {
    setSettings(next);
    await run(
      () => api('/api/store/my-booking/settings', { method: 'PUT', body: JSON.stringify({ settings: next }) }),
      'Agenda salva. Os horários já valem no seu site.',
    );
  }

  const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900';
  const cardClass = 'rounded-3xl border border-slate-200 bg-white p-6 shadow-sm';
  const buttonClass = 'inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-base font-black text-white disabled:opacity-60';
  const ghostClass = 'inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-bold text-slate-900 disabled:opacity-60';

  return (
    <div className="space-y-6">
      {subdomainUrl && (
        <section className={cardClass}>
          <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <Globe2 className="h-7 w-7" /> Endereço do seu site
          </h2>
          <a href={subdomainUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all text-xl font-black text-blue-700">
            {subdomainUrl.replace('https://', '')}
          </a>
          <p className="mt-1 text-base text-slate-700">Compartilhe este endereço com seus clientes.</p>
        </section>
      )}

      {message && <p className="rounded-2xl bg-blue-50 px-5 py-4 text-base font-bold text-blue-950">{message}</p>}

      <section className={cardClass} id="agenda">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <CalendarCheck2 className="h-7 w-7" /> Agenda
        </h2>
        {!bookingEnabled && (
          <p className="mt-2 text-base text-slate-700">
            O agendamento não está ativo no seu plano/add-on. Ative em Meus Serviços para clientes agendarem pelo site.
          </p>
        )}
        {settings && (
          <div className="mt-4 space-y-5">
            <label className="flex items-center gap-3 text-base font-bold text-slate-900">
              <input
                type="checkbox" className="h-6 w-6" checked={settings.enabled}
                onChange={(event) => saveSettings({ ...settings, enabled: event.target.checked })}
              />
              Aceitar agendamentos pelo site
            </label>
            <div>
              <h3 className="text-lg font-black text-slate-900">Serviços</h3>
              <ul className="mt-2 space-y-2">
                {settings.services.map((service, index) => (
                  <li key={service.id || index} className="flex flex-wrap items-center gap-2 text-base text-slate-800">
                    <span className="font-bold">{service.name}</span>
                    <span>{service.durationMinutes} min{service.price ? ` · ${service.price}` : ''}</span>
                    <button
                      type="button" className={ghostClass} disabled={busy}
                      onClick={() => saveSettings({ ...settings, services: settings.services.filter((_, i) => i !== index) })}
                    >Remover</button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <input className={`${inputClass} max-w-sm`} placeholder="Novo serviço (ex.: Corte)" value={newService} onChange={(event) => setNewService(event.target.value)} />
                <button
                  type="button" className={buttonClass} disabled={busy || newService.trim().length < 2}
                  onClick={() => {
                    saveSettings({ ...settings, services: [...settings.services, { id: '', name: newService.trim(), durationMinutes: 60 }] });
                    setNewService('');
                  }}
                >Adicionar serviço</button>
              </div>
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">Profissionais</h3>
              <ul className="mt-2 space-y-2">
                {settings.professionals.map((professional, index) => (
                  <li key={professional.id || index} className="flex flex-wrap items-center gap-2 text-base text-slate-800">
                    <span className="font-bold">{professional.name}</span>
                    <button
                      type="button" className={ghostClass} disabled={busy}
                      onClick={() => saveSettings({ ...settings, professionals: settings.professionals.filter((_, i) => i !== index) })}
                    >Remover</button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <input className={`${inputClass} max-w-sm`} placeholder="Novo profissional" value={newProfessional} onChange={(event) => setNewProfessional(event.target.value)} />
                <button
                  type="button" className={buttonClass} disabled={busy || newProfessional.trim().length < 2}
                  onClick={() => {
                    saveSettings({ ...settings, professionals: [...settings.professionals, { id: '', name: newProfessional.trim() }] });
                    setNewProfessional('');
                  }}
                >Adicionar profissional</button>
              </div>
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">Horários de atendimento</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {DAY_LABEL.map((label, day) => {
                  const range = settings.weeklyHours[String(day)]?.[0];
                  return (
                    <label key={label} className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-800">
                      <span className="w-24">{label}</span>
                      <input
                        type="time" className="rounded-lg border border-slate-300 px-3 py-2 text-base"
                        value={range?.[0] || ''}
                        onChange={(event) => {
                          const weeklyHours = { ...settings.weeklyHours };
                          weeklyHours[String(day)] = event.target.value
                            ? [[event.target.value, range?.[1] || '18:00']] : [];
                          setSettings({ ...settings, weeklyHours });
                        }}
                      />
                      <span>às</span>
                      <input
                        type="time" className="rounded-lg border border-slate-300 px-3 py-2 text-base"
                        value={range?.[1] || ''}
                        onChange={(event) => {
                          const weeklyHours = { ...settings.weeklyHours };
                          weeklyHours[String(day)] = event.target.value
                            ? [[range?.[0] || '09:00', event.target.value]] : [];
                          setSettings({ ...settings, weeklyHours });
                        }}
                      />
                    </label>
                  );
                })}
              </div>
              <button type="button" className={`${buttonClass} mt-3`} disabled={busy} onClick={() => saveSettings(settings)}>
                Salvar horários
              </button>
            </div>
          </div>
        )}
        <h3 className="mt-6 text-lg font-black text-slate-900">Agendamentos recebidos</h3>
        {appointments.length === 0 && <p className="mt-2 text-base text-slate-700">Nenhum agendamento ainda.</p>}
        <ul className="mt-3 space-y-3">
          {appointments.map((appointment) => (
            <li key={appointment.id} className="rounded-2xl border border-slate-200 p-4">
              <p className="text-base font-black text-slate-900">
                {new Date(appointment.starts_at).toLocaleString('pt-BR')} · {appointment.service_name} com {appointment.professional_name}
              </p>
              <p className="text-base text-slate-800">
                {appointment.customer_name}
                {appointment.customer_phone ? ` · ${appointment.customer_phone}` : ''}
                {appointment.customer_email ? ` · ${appointment.customer_email}` : ''}
                {' · '}{STATUS_LABEL[appointment.status] || appointment.status}
              </p>
              {appointment.notes && <p className="text-base text-slate-700">{appointment.notes}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {appointment.status === 'pending' && (
                  <button type="button" className={buttonClass} disabled={busy}
                    onClick={() => run(() => api(`/api/store/my-booking/appointments/${appointment.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) }), 'Agendamento confirmado.')}>
                    Confirmar
                  </button>
                )}
                {['pending', 'confirmed'].includes(appointment.status) && (
                  <>
                    <button type="button" className={ghostClass} disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Novo horário (AAAA-MM-DD HH:MM):', appointment.starts_at.slice(0, 16).replace('T', ' '));
                        if (!value) return;
                        const startsAt = new Date(value.replace(' ', 'T') + ':00-03:00');
                        if (Number.isNaN(startsAt.getTime())) { setMessage('Horário inválido.'); return; }
                        run(() => api(`/api/store/my-booking/appointments/${appointment.id}`, { method: 'PATCH', body: JSON.stringify({ startsAt: startsAt.toISOString() }) }), 'Agendamento remarcado.');
                      }}>
                      Remarcar
                    </button>
                    <button type="button" className={ghostClass} disabled={busy}
                      onClick={() => run(() => api(`/api/store/my-booking/appointments/${appointment.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }), 'Agendamento cancelado.')}>
                      Cancelar
                    </button>
                    <button type="button" className={ghostClass} disabled={busy}
                      onClick={() => run(() => api(`/api/store/my-booking/appointments/${appointment.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) }), 'Agendamento concluído.')}>
                      Concluir
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={cardClass} id="blog">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <Newspaper className="h-7 w-7" /> Blog
        </h2>
        {!blogEnabled && <p className="mt-2 text-base text-slate-700">O blog não está ativo no seu plano/add-on.</p>}
        {blogEnabled && (
          <div className="mt-4 space-y-3">
            <input className={inputClass} placeholder="Título do post" value={postForm.title} onChange={(event) => setPostForm({ ...postForm, title: event.target.value })} />
            <textarea className={inputClass} rows={5} placeholder="Texto do post" value={postForm.body} onChange={(event) => setPostForm({ ...postForm, body: event.target.value })} />
            <button type="button" className={buttonClass} disabled={busy}
              onClick={() => run(async () => {
                await api('/api/store/my-blog', { method: 'POST', body: JSON.stringify(postForm) });
                setPostForm({ title: '', body: '' });
              }, 'Post publicado no seu site.')}>
              Publicar post
            </button>
          </div>
        )}
        <ul className="mt-4 space-y-2">
          {posts.map((post) => (
            <li key={post.id} className="flex flex-wrap items-center gap-2 text-base text-slate-800">
              <span className="font-bold">{post.title}</span>
              <span>{STATUS_LABEL[post.status] || post.status}</span>
              <button type="button" className={ghostClass} disabled={busy}
                onClick={() => run(() => api(`/api/store/my-blog/${post.id}`, { method: 'PATCH', body: JSON.stringify({ status: post.status === 'published' ? 'draft' : 'published' }) }), 'Post atualizado.')}>
                {post.status === 'published' ? 'Despublicar' : 'Publicar'}
              </button>
              <button type="button" className={ghostClass} disabled={busy}
                onClick={() => run(() => api(`/api/store/my-blog/${post.id}`, { method: 'DELETE' }), 'Post excluído.')}>
                Excluir
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={cardClass} id="paginas">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <FileText className="h-7 w-7" /> Páginas extras
        </h2>
        <div className="mt-4 space-y-3">
          <input className={inputClass} placeholder="Título da página" value={pageForm.title} onChange={(event) => setPageForm({ ...pageForm, title: event.target.value })} />
          <textarea className={inputClass} rows={5} placeholder="Texto da página" value={pageForm.body} onChange={(event) => setPageForm({ ...pageForm, body: event.target.value })} />
          <button type="button" className={buttonClass} disabled={busy}
            onClick={() => run(async () => {
              await api('/api/store/my-pages', { method: 'POST', body: JSON.stringify(pageForm) });
              setPageForm({ title: '', body: '' });
            }, 'Página publicada no seu site.')}>
            Publicar página
          </button>
        </div>
        <ul className="mt-4 space-y-2">
          {pages.map((page) => (
            <li key={page.id} className="flex flex-wrap items-center gap-2 text-base text-slate-800">
              <span className="font-bold">{page.title}</span>
              <span>/{page.slug} · {STATUS_LABEL[page.status] || page.status}</span>
              <button type="button" className={ghostClass} disabled={busy}
                onClick={() => run(() => api(`/api/store/my-pages/${page.id}`, { method: 'PATCH', body: JSON.stringify({ status: page.status === 'published' ? 'draft' : 'published' }) }), 'Página atualizada.')}>
                {page.status === 'published' ? 'Despublicar' : 'Publicar'}
              </button>
              <button type="button" className={ghostClass} disabled={busy}
                onClick={() => run(() => api(`/api/store/my-pages/${page.id}`, { method: 'DELETE' }), 'Página excluída.')}>
                Excluir
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={cardClass} id="solicitacoes">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <Wrench className="h-7 w-7" /> Serviços da equipe Nextia
        </h2>
        {requests.length === 0 && <p className="mt-2 text-base text-slate-700">Nenhuma solicitação de serviço (logo, e-mail, Google etc.) ainda.</p>}
        <ul className="mt-3 space-y-3">
          {requests.map((request) => (
            <li key={request.id} className="rounded-2xl border border-slate-200 p-4">
              <p className="text-base font-black text-slate-900">
                {request.addon_name || request.request_type} · {STATUS_LABEL[request.status] || request.status}
              </p>
              {request.due_at && request.status !== 'entregue' && (
                <p className="text-base text-slate-800">Prazo: {new Date(request.due_at).toLocaleDateString('pt-BR')}</p>
              )}
              {request.delivery_note && <p className="text-base text-slate-800">Entrega: {request.delivery_note}</p>}
              {request.delivery_url && (
                <a href={request.delivery_url} target="_blank" rel="noreferrer" className="break-all text-base font-bold text-blue-700">
                  {request.delivery_url}
                </a>
              )}
            </li>
          ))}
        </ul>
        {busy && <p className="mt-3 flex items-center gap-2 text-base font-bold text-slate-800"><Loader2 className="h-5 w-5 animate-spin" /> Salvando…</p>}
      </section>
    </div>
  );
}
