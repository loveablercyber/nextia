// Frente C — regras compartilhadas de sites/planos/add-ons.
// Fonte única de: entitlements por plano, módulos de cada add-on, fila de
// solicitações de serviço, provisionamento real (loja/blog/bot/backup),
// subdomínio, agendamento (disponibilidade) e suspensão/reativação por
// mensalidade. Usado por server.js, site-platform-api.js e
// customer-success.js para nenhum fluxo divergir do outro.

export const AUTHORIZATION_GRACE_DAYS = 7;
export const PAST_DUE_GRACE_DAYS = 7;

export const PLAN_ENTITLEMENTS = {
  salao: ['site-pages', 'contact-form', 'whatsapp', 'gallery', 'analytics', 'inbox', 'booking', 'team', 'maps'],
  start: ['site-pages', 'contact-form', 'whatsapp', 'maps', 'inbox', 'analytics'],
  pro: ['site-pages', 'contact-form', 'whatsapp', 'gallery', 'blog', 'analytics', 'seo', 'inbox', 'maps', 'team'],
  business: ['site-pages', 'contact-form', 'whatsapp', 'gallery', 'blog', 'analytics', 'seo', 'inbox', 'booking', 'catalog', 'orders', 'team', 'maps'],
};

// Efeito de cada add-on: módulos que ele liga (além dos do plano) e, quando
// é serviço executado pela equipe, o tipo de solicitação que entra na fila
// do Admin. Segurança extra NÃO liga analytics (relatórios são do plano):
// o efeito real é backup restaurável + monitoramento registrado.
export const ADDON_EFFECTS = {
  'addon-agendamento': { modules: ['booking'], activeLabel: 'Agenda online ligada no seu site — gerencie horários em Meu site', inactiveLabel: 'Agenda online desligada' },
  'addon-bot-whatsapp': { modules: ['whatsapp', 'inbox'], request: 'bot-whatsapp', activeLabel: 'Bot de WhatsApp solicitado — nossa equipe configura no seu número e avisa', inactiveLabel: 'Bot de WhatsApp pausado' },
  'addon-loja-virtual': { modules: ['catalog', 'orders'], activeLabel: 'Loja virtual provisionada — gerencie em Minha loja', inactiveLabel: 'Loja virtual pausada' },
  'addon-blog': { modules: ['blog'], activeLabel: 'Blog liberado — publique artigos em Meu site', inactiveLabel: 'Blog pausado' },
  'addon-email-profissional': { modules: [], request: 'email', activeLabel: 'E-mail profissional solicitado — nossa equipe configura e avisa', inactiveLabel: 'Solicitação de e-mail cancelada' },
  'addon-google-meu-negocio': { modules: ['maps'], request: 'google', activeLabel: 'Perfil do Google solicitado — nossa equipe configura e avisa', inactiveLabel: 'Solicitação do Google cancelada' },
  'addon-logo-profissional': { modules: [], request: 'logo', activeLabel: 'Logo solicitada — nossa equipe produz e entrega no painel', inactiveLabel: 'Solicitação de logo cancelada' },
  'addon-redes-sociais': { modules: [], request: 'redes-sociais', activeLabel: 'Gestão de redes ativa — entregas acompanhadas no seu painel', inactiveLabel: 'Gestão de redes pausada' },
  'addon-seguranca-extra': { modules: [], activeLabel: 'Backup reforçado ativo — gere e restaure cópias em Meu site', inactiveLabel: 'Backup reforçado pausado' },
  'addon-pagina-extra': { modules: ['site-pages'], request: 'pagina-extra', activeLabel: 'Página extra solicitada — nossa equipe publica e avisa', inactiveLabel: 'Solicitação de página cancelada' },
  'addon-migracao-site': { modules: [], request: 'migracao', activeLabel: 'Migração solicitada — nossa equipe executa e avisa', inactiveLabel: 'Solicitação de migração cancelada' },
  'addon-suporte-instalacao': { modules: [], request: 'suporte-instalacao', activeLabel: 'Suporte de instalação ativo — acompanhe na fila do painel', inactiveLabel: 'Suporte de instalação encerrado' },
};

export function addonEffectFor(code) {
  return ADDON_EFFECTS[String(code || '').trim().toLowerCase()]
    || { modules: [], activeLabel: 'Add-on ativo no seu site', inactiveLabel: 'Add-on pausado' };
}

export function modulesForAddonCodes(codes) {
  const modules = new Set();
  for (const code of codes || []) for (const m of addonEffectFor(code).modules) modules.add(m);
  return modules;
}

// Módulos que um site NÃO-demo deve ter ligados: plano + add-ons ativos.
// Trocar modelo/segmento nunca passa por aqui com 'demo'.
export function entitledModules({ planId, activeAddonCodes = [] } = {}) {
  const modules = new Set(PLAN_ENTITLEMENTS[planId] || []);
  for (const m of modulesForAddonCodes(activeAddonCodes)) modules.add(m);
  return modules;
}

export const SERVICE_REQUEST_DUE_DAYS = {
  email: 2, google: 3, logo: 5, 'pagina-extra': 3, migracao: 7,
  'redes-sociais': 2, 'suporte-instalacao': 2, 'bot-whatsapp': 3,
};

export function slugifySubdomain(value = '') {
  const slug = String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || 'meu-site';
}

const RESERVED_SUBDOMAINS = new Set(['www', 'teste', 'nextia', 'admin', 'api', 'loja', 'painel', 'mail', 'app']);

// Host de cliente: seunegocio.nextia.dev.br ou domínio próprio ligado.
// Retorna o subdomínio quando é *.nextia.dev.br de cliente; senão null.
export function clientSubdomainFromHost(host) {
  const clean = String(host || '').split(':')[0].trim().toLowerCase();
  const match = clean.match(/^([a-z0-9-]+)\.nextia\.dev\.br$/);
  if (!match || RESERVED_SUBDOMAINS.has(match[1])) return null;
  return match[1];
}

// ===== Agendamento: disponibilidade pura (testável sem banco) =====
export const DEFAULT_WEEKLY_HOURS = {
  0: [], 1: [['09:00', '18:00']], 2: [['09:00', '18:00']], 3: [['09:00', '18:00']],
  4: [['09:00', '18:00']], 5: [['09:00', '18:00']], 6: [['09:00', '13:00']],
};

export function normalizeBookingSettings(raw = {}, contentServices = []) {
  const services = (Array.isArray(raw.services) && raw.services.length ? raw.services : contentServices)
    .map((s, index) => ({
      id: String(s?.id || slugifySubdomain(s?.name || s?.title || `servico-${index + 1}`)).slice(0, 60),
      name: String(s?.name || s?.title || '').trim().slice(0, 80),
      durationMinutes: Math.min(480, Math.max(10, Number(s?.durationMinutes) || 60)),
      price: s?.price === undefined || s?.price === null ? '' : String(s.price).slice(0, 40),
      priceCents: Number.isFinite(Number(s?.priceCents)) && s?.priceCents !== null && s?.priceCents !== undefined
        ? Math.max(0, Math.round(Number(s.priceCents))) : null,
    })).filter((s) => s.name).slice(0, 30);
  const professionals = (Array.isArray(raw.professionals) ? raw.professionals : [])
    .map((p, index) => ({
      id: String(p?.id || slugifySubdomain(p?.name || p || `profissional-${index + 1}`)).slice(0, 60),
      name: String(p?.name || p || '').trim().slice(0, 80),
    }))
    .filter((p) => p.name).slice(0, 30);
  const weekly = {};
  for (let day = 0; day < 7; day += 1) {
    const provided = raw.weeklyHours || raw.weekly_hours;
    const ranges = provided ? (provided[day] ?? provided[String(day)] ?? []) : DEFAULT_WEEKLY_HOURS[day];
    weekly[day] = (Array.isArray(ranges) ? ranges : [])
      .map((r) => [String(r?.[0] || '').slice(0, 5), String(r?.[1] || '').slice(0, 5)])
      .filter(([a, b]) => /^\d{2}:\d{2}$/.test(a) && /^\d{2}:\d{2}$/.test(b) && a < b)
      .slice(0, 4);
  }
  return {
    enabled: raw.enabled !== false,
    timezone: String(raw.timezone || 'America/Sao_Paulo').slice(0, 60),
    slotMinutes: Math.min(480, Math.max(10, Number(raw.slotMinutes ?? raw.slot_minutes) || 60)),
    bufferMinutes: Math.min(240, Math.max(0, Number(raw.bufferMinutes ?? raw.buffer_minutes) || 0)),
    advanceDays: Math.min(180, Math.max(1, Number(raw.advanceDays ?? raw.advance_days) || 30)),
    services: services.length ? services : [{ id: 'atendimento', name: 'Atendimento', durationMinutes: 60, price: '', priceCents: null }],
    professionals: professionals.length ? professionals : [{ id: 'equipe', name: 'Equipe' }],
    weeklyHours: weekly,
  };
}

function minutesOf(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
function hhmmOf(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Horários livres de um dia (YYYY-MM-DD no fuso do negócio, tratado como
// data civil): grade do expediente menos agendamentos que ocupam o
// profissional (ou qualquer um, quando não há profissional escolhido).
export function availableSlots(settingsOrArgs, dateArg, appointmentsArg = [], options = {}) {
  const args = settingsOrArgs && typeof settingsOrArgs === 'object' && 'settings' in settingsOrArgs
    ? settingsOrArgs
    : { settings: settingsOrArgs, date: dateArg, appointments: appointmentsArg, ...options };
  const { settings, date, professionalName = '', professionalId = '', service = null,
    appointments = [], now = new Date() } = args;
  const config = normalizeBookingSettings(settings);
  if (!config.enabled) return [];
  const dayDate = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(dayDate.getTime())) return [];
  const ranges = config.weeklyHours[dayDate.getUTCDay()] || [];
  const duration = Math.min(480, Math.max(10, Number(service?.durationMinutes) || config.slotMinutes));
  const taken = (appointments || [])
    .filter((a) => !a.status || ['pending', 'confirmed'].includes(a.status))
    .filter((a) => {
      if (professionalId) return !a.professional_id || a.professional_id === professionalId;
      if (professionalName) return !a.professional_name || a.professional_name === professionalName;
      return true;
    })
    .map((a) => [new Date(a.starts_at || a.startsAt).getTime(), new Date(a.ends_at || a.endsAt).getTime()]);
  const slots = [];
  for (const [open, close] of ranges) {
    for (let start = minutesOf(open); start + duration <= minutesOf(close); start += config.slotMinutes + config.bufferMinutes) {
      const startsAt = new Date(`${date}T${hhmmOf(start)}:00-03:00`);
      const endsAt = new Date(startsAt.getTime() + duration * 60000);
      if (startsAt.getTime() <= now.getTime()) continue;
      if (taken.some(([a, b]) => startsAt.getTime() < b && endsAt.getTime() > a)) continue;
      slots.push({ time: hhmmOf(start), startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
    }
  }
  return slots;
}

// ===== Banco =====
async function notify(client, userId, title, message, type = 'info') {
  if (!userId) return;
  await client.query(
    'INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,$2,$3,$4)',
    [userId, title, message, type],
  ).catch(() => undefined);
}

export async function notifyAdmins(client, title, message, type = 'info') {
  const admins = await client.query("SELECT id FROM public.profiles WHERE role='admin'").catch(() => ({ rows: [] }));
  for (const admin of admins.rows) await notify(client, admin.id, title, message, type);
}

export async function siteOwnerUserId(client, siteId) {
  const result = await client.query(
    `SELECT m.user_id FROM public.site_instances si
     JOIN public.organization_members m ON m.organization_id=si.organization_id AND m.status='active'
     WHERE si.id=$1 ORDER BY (m.role='owner') DESC LIMIT 1`,
    [siteId],
  ).catch(() => ({ rows: [] }));
  return result.rows[0]?.user_id || null;
}

export async function ownerSite(client, userId) {
  const result = await client.query(
    `SELECT si.* FROM public.site_instances si
     JOIN public.organization_members m ON m.organization_id=si.organization_id AND m.user_id=$1 AND m.status='active'
     ORDER BY si.created_at DESC LIMIT 1`,
    [userId],
  ).catch(() => ({ rows: [] }));
  return result.rows[0] || null;
}

// Recalcula site_modules a partir da verdade (demo / plano+add-ons ativos /
// suspenso). Desligamento manual do dono (configuration.manual='off') é
// respeitado; módulo sem direito nunca religa por troca de modelo.
export async function recomputeSiteModules(client, siteId) {
  const site = (await client.query('SELECT * FROM public.site_instances WHERE id=$1', [siteId])).rows[0];
  if (!site) return { applied: false };
  const isDemo = site.lifecycle_status === 'demo';
  const suspended = site.lifecycle_status === 'suspended' || site.lifecycle_status === 'archived';
  let entitled;
  if (isDemo) {
    const defs = await client.query(
      `SELECT code FROM public.module_definitions WHERE active=TRUE AND demo_available=TRUE
       AND (cardinality(eligible_segments)=0 OR $1=ANY(eligible_segments))`,
      [site.segment_slug],
    );
    entitled = new Set(defs.rows.map((r) => r.code));
  } else if (suspended) {
    entitled = new Set();
  } else {
    const planRows = await client.query(
      'SELECT module_code FROM public.plan_module_entitlements WHERE plan_id=$1 AND enabled=TRUE',
      [site.selected_plan_id],
    ).catch(() => ({ rows: [] }));
    entitled = new Set(planRows.rows.map((r) => r.module_code));
    if (entitled.size === 0 && PLAN_ENTITLEMENTS[site.selected_plan_id]) {
      for (const m of PLAN_ENTITLEMENTS[site.selected_plan_id]) entitled.add(m);
    }
    const addonRows = await client.query(
      "SELECT addon_code FROM public.site_addons WHERE site_id=$1 AND status='active'",
      [siteId],
    ).catch(() => ({ rows: [] }));
    for (const m of modulesForAddonCodes(addonRows.rows.map((r) => r.addon_code))) entitled.add(m);
  }
  const definitions = await client.query('SELECT code FROM public.module_definitions WHERE active=TRUE');
  for (const { code } of definitions.rows) {
    const shouldEnable = entitled.has(code);
    const source = isDemo ? 'demo' : 'plan';
    await client.query(
      `INSERT INTO public.site_modules(site_id,module_code,enabled,source)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT(site_id,module_code) DO UPDATE SET
         enabled=CASE WHEN public.site_modules.configuration->>'manual'='off' AND $3=TRUE THEN FALSE ELSE $3 END,
         source=CASE WHEN $3=TRUE AND public.site_modules.source='addon' AND public.site_modules.enabled=TRUE THEN 'addon' ELSE $4 END,
         updated_at=NOW()`,
      [siteId, code, shouldEnable, source],
    );
  }
  return { applied: true, entitled: [...entitled] };
}

// Fila Admin: cria (ou reabre) a solicitação do add-on de serviço e avisa
// a equipe + o cliente. Entrega/status vivem em addon_service_requests.
export async function ensureAddonServiceRequest(client, { userId, siteId, clientAddonId = null, addonCode, addonName = '' }) {
  const effect = addonEffectFor(addonCode);
  if (!effect.request) return null;
  const existing = await client.query(
    `SELECT * FROM public.addon_service_requests
     WHERE user_id=$1 AND addon_code=$2 AND status<>'cancelado' ORDER BY created_at DESC LIMIT 1`,
    [userId, addonCode],
  ).catch(() => ({ rows: [] }));
  if (existing.rows[0]) return existing.rows[0];
  const dueDays = SERVICE_REQUEST_DUE_DAYS[effect.request] || 3;
  const inserted = await client.query(
    `INSERT INTO public.addon_service_requests
       (user_id,site_id,client_addon_id,addon_code,request_type,title,due_at,history)
     VALUES ($1,$2,$3,$4,$5,$6,NOW()+($7||' days')::interval,$8)
     RETURNING *`,
    [userId, siteId || null, clientAddonId, addonCode, effect.request,
      addonName || addonCode, String(dueDays),
      JSON.stringify([{ status: 'solicitado', at: new Date().toISOString(), by: 'sistema' }])],
  );
  const request = inserted.rows[0];
  await notifyAdmins(client, 'Nova solicitação de add-on',
    `${addonName || addonCode} entrou na fila de serviços (prazo ${dueDays} dia(s)). Veja em Admin → Add-ons.`, 'info');
  await notify(client, userId, 'Solicitação registrada',
    `Recebemos seu pedido de ${addonName || addonCode}. Acompanhe o andamento em Meus Serviços; avisamos aqui a cada etapa.`, 'info');
  return request;
}

const SEGMENT_STORE_TYPE = {
  saloes: 'beleza-cosmeticos', barbearia: 'beleza-cosmeticos', 'clinica-estetica': 'beleza-cosmeticos',
  'unhas-design': 'beleza-cosmeticos', 'pet-shops': 'pet-shop', restaurantes: 'alimentos-delivery',
  'lojas-varejo': 'moda-vestuario', floricultura: 'artesanato-presentes',
};

// Provisionamento real ao ativar o add-on (loja virtual, agenda padrão,
// backup inicial). Blog/bot/página têm tabelas/fila próprios.
export async function provisionAddonRealEffect(client, { userId, site, addonCode }) {
  if (!site) return {};
  if (addonCode === 'addon-loja-virtual') {
    const existing = await client.query(
      'SELECT * FROM public.virtual_stores WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 1',
      [userId],
    ).catch(() => ({ rows: [] }));
    if (existing.rows[0]) {
      // Não força 'active': pausa do lojista é dele; o gate por add-on
      // (loja-virtual-api) é quem abre/fecha a vitrine conforme o pagamento.
      return { virtualStoreSlug: existing.rows[0].slug };
    }
    const base = slugifySubdomain(site.business_name);
    const businessType = SEGMENT_STORE_TYPE[site.segment_slug] || 'moda-vestuario';
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const inserted = await client.query(
        `INSERT INTO public.virtual_stores(owner_user_id,slug,name,business_type,status,description)
         VALUES ($1,$2,$3,$4,'active',$5) ON CONFLICT(slug) DO NOTHING RETURNING slug`,
        [userId, slug, site.business_name, businessType, `Loja de ${site.business_name}`],
      ).catch(() => ({ rows: [] }));
      if (inserted.rows[0]) return { virtualStoreSlug: inserted.rows[0].slug };
    }
    return {};
  }
  if (addonCode === 'addon-agendamento') {
    await ensureBookingSettings(client, site);
    return { booking: true };
  }
  if (addonCode === 'addon-seguranca-extra') {
    await createSiteBackup(client, { userId, site, reason: 'seguranca_extra_ativada' });
    return { backup: true };
  }
  return {};
}

export async function deprovisionAddonRealEffect(client, { userId, addonCode }) {
  // Loja virtual: suspender é efeito do gate dinâmico (add-on pausado/
  // cancelado/inadimplente tira a vitrine do ar preservando os dados e
  // reativa ao pagar). Não mexemos no status que o lojista controla.
  void userId; void addonCode;
}

export async function ensureBookingSettings(client, site) {
  const existing = await client.query(
    'SELECT * FROM public.site_booking_settings WHERE site_id=$1', [site.id],
  ).catch(() => ({ rows: [] }));
  if (existing.rows[0]) return existing.rows[0];
  const content = (await client.query(
    'SELECT content FROM public.site_content WHERE site_id=$1', [site.id],
  ).catch(() => ({ rows: [] }))).rows[0]?.content || {};
  const config = normalizeBookingSettings({}, Array.isArray(content.services) ? content.services : []);
  const inserted = await client.query(
    `INSERT INTO public.site_booking_settings
       (site_id,enabled,timezone,slot_minutes,buffer_minutes,advance_days,services,professionals,weekly_hours)
     VALUES ($1,TRUE,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT(site_id) DO UPDATE SET updated_at=NOW() RETURNING *`,
    [site.id, config.timezone, config.slotMinutes, config.bufferMinutes, config.advanceDays,
      JSON.stringify(config.services), JSON.stringify(config.professionals), JSON.stringify(config.weeklyHours)],
  );
  return inserted.rows[0];
}

export async function createSiteBackup(client, { userId, site, reason = 'manual' }) {
  const content = (await client.query(
    'SELECT content FROM public.site_content WHERE site_id=$1', [site.id],
  ).catch(() => ({ rows: [] }))).rows[0]?.content || site.content || {};
  const inserted = await client.query(
    `INSERT INTO public.site_content_snapshots(user_id,source_type,source_id,content)
     VALUES ($1,'backup',$2,$3) RETURNING id,created_at`,
    [userId, String(site.id), JSON.stringify({ ...content, _backupReason: reason, _templateSlug: site.template_slug, _segmentSlug: site.segment_slug })],
  ).catch(() => ({ rows: [] }));
  return inserted.rows[0] || null;
}

// Subdomínio do site ativo: reserva seunegocio.nextia.dev.br (único) e liga
// ao site. Serving por host lê client_domains (ver PublicDemoPage/by-host).
export async function ensureClientSubdomain(client, { userId, site }) {
  if (!site) return null;
  const existing = await client.query(
    `SELECT * FROM public.client_domains WHERE user_id=$1
     ORDER BY (site_id=$2) DESC, created_at DESC LIMIT 1`,
    [userId, site.id],
  ).catch((err) => { console.error('[Subdomain] lookup falhou', err.message); return { rows: [] }; });
  if (existing.rows[0]) {
    if (!existing.rows[0].site_id) {
      await client.query('UPDATE public.client_domains SET site_id=$2,updated_at=NOW() WHERE id=$1',
        [existing.rows[0].id, site.id]).catch(() => undefined);
      existing.rows[0].site_id = site.id;
    }
    return existing.rows[0];
  }
  const base = slugifySubdomain(site.business_name);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const subdomain = RESERVED_SUBDOMAINS.has(base) && attempt === 0
      ? `${base}-site` : (attempt === 0 ? base : `${base}-${attempt + 1}`);
    const inserted = await client.query(
      `INSERT INTO public.client_domains(user_id,site_id,subdomain,domain_status,ssl_status)
       VALUES ($1,$2,$3,'subdominio_ativo','automatico')
       ON CONFLICT(subdomain) DO NOTHING RETURNING *`,
      [userId, site.id, subdomain],
    ).catch((err) => { console.error('[Subdomain] insert falhou', subdomain, err.message); return { rows: [] }; });
    if (inserted.rows[0]) return inserted.rows[0];
  }
  return null;
}

// Suspensão por mensalidade: site sai do ar (página de suspenso) e add-ons
// mensais ativos viram 'suspenso' (distinto de pausa do cliente, para
// reativar só quem o sistema suspendeu).
export async function suspendSiteForBilling(client, { userId, reason }) {
  const site = await ownerSite(client, userId);
  if (site && site.lifecycle_status === 'active') {
    await client.query(
      "UPDATE public.site_instances SET lifecycle_status='suspended',suspended_at=NOW(),updated_at=NOW() WHERE id=$1",
      [site.id],
    );
    await recomputeSiteModules(client, site.id);
  }
  const suspended = await client.query(
    `UPDATE public.client_addons SET status='suspenso',updated_at=NOW()
     WHERE user_id=$1 AND status='active' AND billing_cycle='monthly' RETURNING addon_code`,
    [userId],
  ).catch(() => ({ rows: [] }));
  for (const row of suspended.rows) {
    if (site) {
      await client.query(
        "UPDATE public.site_addons SET status='suspended',updated_at=NOW() WHERE site_id=$1 AND addon_code=$2",
        [site.id, row.addon_code],
      ).catch(() => undefined);
    }
    await deprovisionAddonRealEffect(client, { userId, addonCode: row.addon_code });
  }
  await notify(client, userId, 'Site suspenso por mensalidade',
    `Seu site e os add-ons mensais foram suspensos (${reason}). Autorize/pague a mensalidade em Meus Serviços para reativar tudo automaticamente.`, 'payment');
  return { siteId: site?.id || null, suspendedAddons: suspended.rows.map((r) => r.addon_code) };
}

export async function reactivateSiteForBilling(client, { userId }) {
  const site = await ownerSite(client, userId);
  if (site && site.lifecycle_status === 'suspended') {
    await client.query(
      "UPDATE public.site_instances SET lifecycle_status='active',suspended_at=NULL,updated_at=NOW() WHERE id=$1",
      [site.id],
    );
  }
  const reactivated = await client.query(
    `UPDATE public.client_addons SET status='active',started_at=COALESCE(started_at,NOW()),updated_at=NOW()
     WHERE user_id=$1 AND status='suspenso' RETURNING addon_code, addon_name`,
    [userId],
  ).catch(() => ({ rows: [] }));
  for (const row of reactivated.rows) {
    if (site) {
      await client.query(
        `INSERT INTO public.site_addons(site_id,addon_code,status) VALUES ($1,$2,'active')
         ON CONFLICT(site_id,addon_code) DO UPDATE SET status='active',updated_at=NOW()`,
        [site.id, row.addon_code],
      ).catch(() => undefined);
      await provisionAddonRealEffect(client, { userId, site, addonCode: row.addon_code });
    }
  }
  if (site) await recomputeSiteModules(client, site.id);
  if (site && site.lifecycle_status === 'suspended') {
    await notify(client, userId, 'Site reativado',
      'Mensalidade confirmada: seu site e os add-ons voltaram ao ar.', 'payment');
  }
  return { siteId: site?.id || null, reactivatedAddons: reactivated.rows.map((r) => r.addon_code) };
}

// Varredura de consequências (reconciliação periódica + Admin): autorização
// vencida, past_due além da carência, cancelamento com data efetiva e
// add-on avulso sem autorização após o 1º mês pago.
export async function sweepBillingConsequences(client) {
  const summary = { suspended: 0, cancelled: 0, addonSuspended: 0, notices: 0 };
  const overdue = await client.query(
    `SELECT * FROM public.commercial_plan_contracts
     WHERE (status='subscription_pending' AND grace_until IS NOT NULL AND grace_until<NOW() AND suspended_at IS NULL)
        OR (status='past_due' AND grace_until IS NOT NULL AND grace_until<NOW() AND suspended_at IS NULL)`,
  ).catch(() => ({ rows: [] }));
  for (const contract of overdue.rows) {
    await client.query(
      'UPDATE public.commercial_plan_contracts SET suspended_at=NOW(),version=version+1,updated_at=NOW() WHERE id=$1',
      [contract.id],
    );
    await suspendSiteForBilling(client, {
      userId: contract.user_id,
      reason: contract.status === 'past_due'
        ? `mensalidade em atraso além da carência de ${PAST_DUE_GRACE_DAYS} dias`
        : `mensalidade não autorizada em ${AUTHORIZATION_GRACE_DAYS} dias`,
    });
    summary.suspended += 1;
  }
  const effectiveCancels = await client.query(
    `SELECT * FROM public.commercial_plan_contracts
     WHERE status NOT IN ('cancelled','failed') AND cancel_effective_at IS NOT NULL AND cancel_effective_at<=NOW()`,
  ).catch(() => ({ rows: [] }));
  for (const contract of effectiveCancels.rows) {
    await client.query(
      `UPDATE public.commercial_plan_contracts SET status='cancelled',cancelled_at=COALESCE(cancelled_at,NOW()),
       version=version+1,updated_at=NOW() WHERE id=$1`,
      [contract.id],
    );
    await suspendSiteForBilling(client, { userId: contract.user_id, reason: 'plano cancelado' });
    summary.cancelled += 1;
  }
  const staleAddons = await client.query(
    `UPDATE public.client_addons SET status='suspenso',updated_at=NOW()
     WHERE status='active' AND billing_cycle='monthly' AND subscription_id IS NOT NULL
       AND authorized_at IS NULL AND current_period_end IS NOT NULL AND current_period_end<NOW()
     RETURNING user_id, addon_code, addon_name`,
  ).catch(() => ({ rows: [] }));
  for (const addon of staleAddons.rows) {
    const site = await ownerSite(client, addon.user_id);
    if (site) {
      await client.query(
        "UPDATE public.site_addons SET status='suspended',updated_at=NOW() WHERE site_id=$1 AND addon_code=$2",
        [site.id, addon.addon_code],
      ).catch(() => undefined);
      await recomputeSiteModules(client, site.id);
    }
    await deprovisionAddonRealEffect(client, { userId: addon.user_id, addonCode: addon.addon_code });
    await notify(client, addon.user_id, 'Add-on suspenso',
      `O add-on ${addon.addon_name || addon.addon_code} foi suspenso porque a cobrança mensal não foi autorizada. Autorize em Meus Serviços para reativar.`, 'payment');
    summary.addonSuspended += 1;
  }
  return summary;
}

// Expiração da demo com aviso D-2/D-0 (dedupe em site_lifecycle_notices) e
// avisos de renovação de domínio D-30/D-7. Roda na reconciliação periódica.
export async function sweepDemoAndDomainNotices(client) {
  const summary = { demosExpired: 0, demoNotices: 0, domainNotices: 0 };
  const demos = await client.query(
    `SELECT p.id, p.owner_user_id, p.business_name, p.expires_at, p.engagement_id, p.demo_status
     FROM public.acquisition_preview_projects p
     WHERE p.owner_user_id IS NOT NULL AND p.demo_status='active'
       AND p.expires_at <= NOW() + INTERVAL '2 days'`,
  ).catch(() => ({ rows: [] }));
  for (const demo of demos.rows) {
    const expired = new Date(demo.expires_at).getTime() <= Date.now();
    const noticeKey = expired ? `demo-expired:${demo.id}` : `demo-expiring:${demo.id}`;
    const inserted = await client.query(
      `INSERT INTO public.site_lifecycle_notices(user_id,notice_key) VALUES($1,$2)
       ON CONFLICT(user_id,notice_key) DO NOTHING RETURNING id`,
      [demo.owner_user_id, noticeKey],
    ).catch(() => ({ rows: [] }));
    if (inserted.rows[0]) {
      summary.demoNotices += 1;
      await client.query(
        `INSERT INTO public.notifications(user_id,title,message,type) VALUES($1,$2,$3,'project')`,
        [demo.owner_user_id,
          expired ? 'Sua demonstração expirou' : 'Sua demonstração expira em breve',
          expired
            ? `A demonstração de ${demo.business_name || 'seu site'} expirou. Seu conteúdo continua guardado — ative um plano em Minha demonstração para publicar.`
            : `A demonstração de ${demo.business_name || 'seu site'} expira em ${new Date(demo.expires_at).toLocaleDateString('pt-BR')}. Ative um plano para manter o site no ar.`],
      ).catch(() => undefined);
    }
    if (expired) {
      await client.query(
        "UPDATE public.acquisition_preview_projects SET demo_status='expired',updated_at=NOW() WHERE id=$1 AND demo_status='active'",
        [demo.id],
      ).catch(() => undefined);
      await client.query(
        `UPDATE public.site_instances SET lifecycle_status='archived',updated_at=NOW()
         WHERE acquisition_preview_id=$1 AND lifecycle_status='demo'`,
        [demo.id],
      ).catch(() => undefined);
      if (demo.engagement_id) {
        await client.query(
          "UPDATE public.service_engagements SET status='demo_expired',updated_at=NOW() WHERE id=$1 AND status='demo_active'",
          [demo.engagement_id],
        ).catch(() => undefined);
      }
      summary.demosExpired += 1;
    }
  }
  const domains = await client.query(
    `SELECT id, user_id, custom_domain, subdomain, expires_at FROM public.client_domains
     WHERE expires_at IS NOT NULL AND expires_at <= NOW() + INTERVAL '30 days' AND expires_at > NOW()`,
  ).catch(() => ({ rows: [] }));
  for (const domain of domains.rows) {
    const days = Math.ceil((new Date(domain.expires_at).getTime() - Date.now()) / 86400000);
    const bucket = days <= 7 ? 'd7' : 'd30';
    const inserted = await client.query(
      `INSERT INTO public.site_lifecycle_notices(user_id,notice_key) VALUES($1,$2)
       ON CONFLICT(user_id,notice_key) DO NOTHING RETURNING id`,
      [domain.user_id, `domain-renewal-${bucket}:${domain.id}:${String(domain.expires_at).slice(0, 10)}`],
    ).catch(() => ({ rows: [] }));
    if (inserted.rows[0]) {
      summary.domainNotices += 1;
      await client.query(
        `INSERT INTO public.notifications(user_id,title,message,type) VALUES($1,'Domínio vencendo',$2,'project')`,
        [domain.user_id, `O domínio ${domain.custom_domain || `${domain.subdomain}.nextia.dev.br`} vence em ${days} dia(s). Renove em Meu site → Domínio para não sair do ar.`],
      ).catch(() => undefined);
    }
  }
  return summary;
}
