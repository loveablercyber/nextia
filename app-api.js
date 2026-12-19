import { randomBytes, randomUUID } from 'node:crypto';
import { createSlidingWindowLimiter, fetchWithTimeout, requestIp } from './operational-guards.js';
import { ensureCrmSchema } from './crm-api.js';
import { hasPermission } from './permissions.js';
import { forwardSupportTicketToWhatsApp } from './whatsapp-management-api.js';
import { mercadoPagoConfig, pickCheckoutUrl } from './mp-payments.js';
import {
  ensureProjectOperationsSchema,
  fileChecksum,
  handleProjectOperationsApi,
  isAllowedProjectFile,
  recordProjectEvent,
  safeFileName,
} from './project-operations.js';

let appSchemaPromise;
const publicLeadRateLimit = createSlidingWindowLimiter({ maxEntries: 2_000 });

export async function ensureAppSchema(client) {
  if (!appSchemaPromise) {
    appSchemaPromise = client.query(`
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE TABLE IF NOT EXISTS public.projects (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        template TEXT,
        segment TEXT NOT NULL DEFAULT 'Geral',
        status TEXT NOT NULL DEFAULT 'aguardando-briefing',
        plan TEXT NOT NULL DEFAULT 'Pro',
        site_url TEXT,
        preview_url TEXT,
        domain TEXT,
        monthly_fee NUMERIC NOT NULL DEFAULT 0,
        activation_fee NUMERIC NOT NULL DEFAULT 0,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        estimated_delivery TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        published_at TIMESTAMPTZ,
        progress_percent INTEGER NOT NULL DEFAULT 0,
        requests_remaining INTEGER NOT NULL DEFAULT 5,
        requests_total INTEGER NOT NULL DEFAULT 5,
        briefing JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS projects_user_id_idx ON public.projects(user_id);

      CREATE TABLE IF NOT EXISTS public.milestones (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pendente',
        completed_at TIMESTAMPTZ,
        estimated_at TIMESTAMPTZ,
        position INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS milestones_project_id_idx ON public.milestones(project_id);

      CREATE TABLE IF NOT EXISTS public.files (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        size TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT 'other',
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        uploaded_by TEXT NOT NULL DEFAULT '',
        url TEXT
      );
      CREATE INDEX IF NOT EXISTS files_project_id_idx ON public.files(project_id);

      CREATE TABLE IF NOT EXISTS public.change_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'aberto',
        priority TEXT NOT NULL DEFAULT 'normal',
        category TEXT NOT NULL DEFAULT 'geral',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS change_requests_project_id_idx ON public.change_requests(project_id);

      CREATE TABLE IF NOT EXISTS public.payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        amount NUMERIC NOT NULL,
        due_date TIMESTAMPTZ NOT NULL,
        paid_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'pendente',
        type TEXT NOT NULL DEFAULT 'mensalidade',
        invoice_url TEXT,
        provider_preference_id TEXT,
        provider_payment_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS payments_project_id_idx ON public.payments(project_id);

      CREATE TABLE IF NOT EXISTS public.quotes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_type TEXT,
        segment TEXT,
        pages INTEGER NOT NULL DEFAULT 0,
        features JSONB NOT NULL DEFAULT '[]'::jsonb,
        has_identity BOOLEAN,
        urgency TEXT,
        budget_range TEXT,
        contact_name TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        contact_company TEXT,
        city TEXT,
        notes TEXT,
        estimated_min NUMERIC NOT NULL DEFAULT 0,
        estimated_max NUMERIC NOT NULL DEFAULT 0,
        recommended_plan TEXT,
        status TEXT NOT NULL DEFAULT 'novo',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS quotes_created_at_idx ON public.quotes(created_at DESC);

      CREATE TABLE IF NOT EXISTS public.service_engagements (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        public_code TEXT UNIQUE NOT NULL,
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        service_slug TEXT NOT NULL,
        service_name_snapshot TEXT NOT NULL,
        service_category TEXT NOT NULL,
        segment_slug TEXT,
        segment_name_snapshot TEXT,
        template_id TEXT,
        template_slug_snapshot TEXT,
        template_name_snapshot TEXT,
        plan_id TEXT,
        plan_name_snapshot TEXT,
        workflow_key TEXT NOT NULL,
        workflow_version INTEGER NOT NULL DEFAULT 1,
        execution_mode TEXT NOT NULL DEFAULT 'client_admin',
        status TEXT NOT NULL DEFAULT 'awaiting_payment',
        source_kind TEXT NOT NULL DEFAULT 'order',
        source_order_id UUID,
        source_order_item_id UUID,
        source_contract_id UUID,
        migration_state TEXT NOT NULL DEFAULT 'native',
        activation_amount_cents INTEGER NOT NULL DEFAULT 0,
        monthly_amount_cents INTEGER NOT NULL DEFAULT 0,
        currency CHAR(3) NOT NULL DEFAULT 'BRL',
        activated_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_service_engagements_user_created ON public.service_engagements(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS public.service_domains (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        engagement_id UUID NOT NULL REFERENCES public.service_engagements(id) ON DELETE CASCADE,
        fqdn TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'connect',
        registration_fee_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        dns_verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unq_service_domains_engagement UNIQUE (engagement_id)
      );

      CREATE TABLE IF NOT EXISTS public.commercial_order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES public.commercial_orders(id) ON DELETE CASCADE,
        item_kind TEXT NOT NULL,
        item_code TEXT NOT NULL,
        name_snapshot TEXT NOT NULL,
        unit_amount_cents INTEGER NOT NULL DEFAULT 0,
        quantity INTEGER NOT NULL DEFAULT 1,
        total_amount_cents INTEGER NOT NULL DEFAULT 0,
        recurring BOOLEAN NOT NULL DEFAULT FALSE,
        billing_cycle TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.service_workflow_policies (
        workflow_key TEXT PRIMARY KEY,
        version INTEGER NOT NULL DEFAULT 1,
        service_slug TEXT NOT NULL,
        execution_mode TEXT NOT NULL DEFAULT 'client_admin',
        requires_project BOOLEAN NOT NULL DEFAULT TRUE,
        requires_briefing BOOLEAN NOT NULL DEFAULT TRUE,
        requires_domain BOOLEAN NOT NULL DEFAULT TRUE,
        modules JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.commercial_addons (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        billing_cycle TEXT NOT NULL DEFAULT 'one_time',
        service_slug TEXT,
        active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO public.commercial_addons (code, name, description, amount_cents, billing_cycle, active)
      VALUES ('domain-registration', 'Registro de domínio', 'Registro e delegação oficial de domínio por 1 ano (.com.br / .com)', 5000, 'one_time', true)
      ON CONFLICT (code) DO NOTHING;

      CREATE TABLE IF NOT EXISTS public.commercial_pricing_quotes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
        session_draft_id TEXT,
        service_slug TEXT NOT NULL,
        template_slug TEXT,
        plan_id TEXT,
        addon_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
        domain_name TEXT,
        domain_mode TEXT,
        one_time_items JSONB NOT NULL DEFAULT '[]'::jsonb,
        monthly_items JSONB NOT NULL DEFAULT '[]'::jsonb,
        one_time_total_cents INTEGER NOT NULL DEFAULT 0,
        monthly_total_cents INTEGER NOT NULL DEFAULT 0,
        pricing_version TEXT NOT NULL DEFAULT '2026-08-15.1',
        consumed BOOLEAN NOT NULL DEFAULT false,
        consumed_at TIMESTAMPTZ,
        consumed_order_id UUID,
        normalized_selection JSONB NOT NULL DEFAULT '{}'::jsonb,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE public.commercial_pricing_quotes
        ADD COLUMN IF NOT EXISTS consumed_order_id UUID,
        ADD COLUMN IF NOT EXISTS normalized_selection JSONB NOT NULL DEFAULT '{}'::jsonb;

      CREATE TABLE IF NOT EXISTS public.invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        order_id UUID REFERENCES public.commercial_orders(id) ON DELETE SET NULL,
        engagement_id UUID REFERENCES public.service_engagements(id) ON DELETE SET NULL,
        invoice_number TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL,
        subtotal_cents INTEGER NOT NULL DEFAULT 0,
        tax_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL DEFAULT 0,
        currency CHAR(3) NOT NULL DEFAULT 'BRL',
        status TEXT NOT NULL DEFAULT 'pending',
        type TEXT NOT NULL DEFAULT 'ativacao',
        due_date TIMESTAMPTZ NOT NULL,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.invoice_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
        item_code TEXT NOT NULL,
        description TEXT NOT NULL,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        billing_cycle TEXT NOT NULL DEFAULT 'one_time',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.payment_transactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        provider TEXT NOT NULL DEFAULT 'mercadopago',
        provider_transaction_id TEXT NOT NULL,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        currency CHAR(3) NOT NULL DEFAULT 'BRL',
        status TEXT NOT NULL DEFAULT 'pending',
        payment_method TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unq_payment_provider_tx UNIQUE (provider, provider_transaction_id)
      );

      CREATE TABLE IF NOT EXISTS public.provider_webhook_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider TEXT NOT NULL DEFAULT 'mercadopago',
        event_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        resource_id TEXT,
        payload_hash TEXT NOT NULL,
        payload JSONB NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unq_provider_webhook UNIQUE (provider, event_id)
      );

      ALTER TABLE public.provider_webhook_events
        ADD COLUMN IF NOT EXISTS resource_id TEXT;

      CREATE TABLE IF NOT EXISTS public.data_migration_issues (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        issue_code TEXT NOT NULL,
        description TEXT NOT NULL,
        evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
        status TEXT NOT NULL DEFAULT 'needs_review',
        resolution_notes TEXT,
        resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE public.projects
        ADD COLUMN IF NOT EXISTS engagement_id UUID REFERENCES public.service_engagements(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS source_order_id UUID,
        ADD COLUMN IF NOT EXISTS source_contract_id UUID,
        ADD COLUMN IF NOT EXISTS service_slug TEXT,
        ADD COLUMN IF NOT EXISTS workflow_key TEXT,
        ADD COLUMN IF NOT EXISTS workflow_version INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE public.commercial_orders
        ADD COLUMN IF NOT EXISTS subtotal_cents INTEGER,
        ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_cents INTEGER,
        ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'BRL',
        ADD COLUMN IF NOT EXISTS pricing_quote_id UUID,
        ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
        ADD COLUMN IF NOT EXISTS engagement_id UUID REFERENCES public.service_engagements(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS service_slug_snapshot TEXT,
        ADD COLUMN IF NOT EXISTS service_name_snapshot TEXT,
        ADD COLUMN IF NOT EXISTS plan_name_snapshot TEXT,
        ADD COLUMN IF NOT EXISTS template_name_snapshot TEXT,
        ADD COLUMN IF NOT EXISTS domain_fqdn TEXT,
        ADD COLUMN IF NOT EXISTS failure_code TEXT,
        ADD COLUMN IF NOT EXISTS failure_message TEXT;

      INSERT INTO public.service_workflow_policies
        (workflow_key, version, service_slug, execution_mode, requires_project, requires_briefing, requires_domain, modules)
      VALUES
        ('digital_site', 1, 'sites', 'client_admin', TRUE, TRUE, TRUE, '["overview","project","briefing","files","change_requests","payments"]'::jsonb),
        ('digital_ready_site', 1, 'sites-prontos', 'client_admin', TRUE, TRUE, TRUE, '["overview","project","briefing","files","change_requests","payments"]'::jsonb),
        ('digital_ecommerce', 1, 'lojas-virtuais', 'client_admin', TRUE, TRUE, TRUE, '["overview","project","briefing","files","change_requests","payments"]'::jsonb),
        ('automation_ia', 1, 'automacao-ia', 'client_admin', TRUE, TRUE, FALSE, '["overview","project","briefing","files","change_requests","payments"]'::jsonb),
        ('techcare_maintenance', 1, 'techcare', 'client_technician_admin', TRUE, FALSE, FALSE, '["overview","project","change_requests","payments"]'::jsonb)
      ON CONFLICT (workflow_key) DO NOTHING;

      CREATE TABLE IF NOT EXISTS public.notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'info',
        read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS notifications_user_id_created_at_idx
        ON public.notifications(user_id, created_at DESC);

      ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS briefing JSONB;
      ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS source_contract_id UUID;
      CREATE UNIQUE INDEX IF NOT EXISTS projects_source_contract_id_idx
        ON public.projects(source_contract_id) WHERE source_contract_id IS NOT NULL;
      ALTER TABLE public.milestones ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS provider_preference_id TEXT;
      ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS provider_payment_id TEXT;
      ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS city TEXT;
      ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    `).catch((error) => {
      appSchemaPromise = undefined;
      throw error;
    });
  }
  await appSchemaPromise;
  await ensureCrmSchema(client);
  await ensureProjectOperationsSchema(client);
}

async function loadProjects(client, userId = null) {
  const result = await client.query(
    `SELECT * FROM public.projects
     WHERE ($1::uuid IS NULL OR user_id = $1)
     ORDER BY created_at DESC`,
    [userId],
  );
  const projects = result.rows;

  if (projects.length === 0) return [];
  const ids = projects.map((project) => project.id);
  const [milestones, files, requests, payments] = await Promise.all([
    client.query(`SELECT * FROM public.milestones WHERE project_id = ANY($1::uuid[])
      ${userId ? "AND visibility IN ('client','both')" : ''} ORDER BY position, estimated_at`, [ids]),
    client.query(`SELECT id,project_id,engagement_id,name,size,type,uploaded_at,uploaded_by,original_name,mime_type,size_bytes,scan_status,visibility
      FROM public.files WHERE project_id = ANY($1::uuid[]) AND deleted_at IS NULL
      ${userId ? "AND visibility IN ('client','both')" : ''} ORDER BY uploaded_at DESC`, [ids]),
    client.query('SELECT * FROM public.change_requests WHERE project_id = ANY($1::uuid[]) ORDER BY created_at DESC', [ids]),
    client.query('SELECT * FROM public.payments WHERE project_id = ANY($1::uuid[]) ORDER BY created_at DESC', [ids]),
  ]);
  return projects.map((project) => ({
    ...project,
    milestones: milestones.rows.filter((row) => row.project_id === project.id),
    files: files.rows.filter((row) => row.project_id === project.id),
    change_requests: requests.rows.filter((row) => row.project_id === project.id),
    payments: payments.rows.filter((row) => row.project_id === project.id),
  }));
}

function requireAdmin(session, json, res, permission = 'admin.full') {
  if (!session) {
    json(res, 401, { error: 'Usuário não autenticado.' });
    return false;
  }
  if (permission === 'admin.full' ? session.role !== 'admin' : !hasPermission(session, permission)) {
    json(res, 403, { error: 'Você não possui permissão para esta operação.' });
    return false;
  }
  return true;
}

export function isAppApiPath(pathname) {
  return pathname === '/api/quotes'
    || pathname === '/api/leads'
    || pathname.startsWith('/api/payments/')
    || pathname.startsWith('/api/app/')
    || pathname.startsWith('/api/admin/app/')
    || pathname.startsWith('/api/notifications');
}

function allowPublicLeadRequest(req) {
  return publicLeadRateLimit.allow(requestIp(req), 10);
}

function pagination(url, fallbackLimit = 50) {
  const pageValue = Number(url.searchParams.get('page'));
  const limitValue = Number(url.searchParams.get('limit'));
  const page = Number.isInteger(pageValue) && pageValue > 0 ? Math.min(pageValue, 100_000) : 1;
  const limit = Number.isInteger(limitValue) && limitValue > 0 ? Math.min(limitValue, 100) : fallbackLimit;
  return { page, limit, offset: (page - 1) * limit };
}

// Cada conversao vira um registro proprio. Coincidencias sao sinalizadas para revisao
// e nunca mescladas silenciosamente, preservando origem e historico de cada entrada.
async function insertPublicCrmLead(client, data) {
  const email = String(data.email || '').trim().toLowerCase();
  const phone = String(data.phone || '').trim();
  if (!email && !phone) return null;
  await ensureCrmSchema(client);

  const a = data.attribution || {};
  const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const lastSource = str(a.last_touch_source) || str(a.utm_source) || str(data.source) || 'direto';
  const leadId = randomUUID();
  await client.query('BEGIN');
  try {
    const result = await client.query(
    `INSERT INTO public.crm_leads
       (id, public_code, name, email, phone, whatsapp, company_name, city_slug, segment_slug, service_slug,
        source, source_detail, medium, campaign,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term,
        first_touch_source, first_touch_at, last_touch_source, last_touch_at,
        landing_page, conversion_page, referrer, notes, metadata, status)
     VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,NOW(),$22,$23,$24,$25,$26,'new')
     RETURNING id, public_code`,
    [leadId, 'LEAD-' + randomUUID().slice(0, 8).toUpperCase(), String(data.name || '').trim().slice(0, 300),
      email || null, phone || null, data.company || null, data.citySlug || null,
      data.segmentSlug || null, data.serviceSlug || null, data.source || 'website', data.sourceDetail || null,
      str(a.utm_medium) || null, str(a.utm_campaign) || null,
      str(a.utm_source) || null, str(a.utm_medium) || null, str(a.utm_campaign) || null,
      str(a.utm_content) || null, str(a.utm_term) || null,
      str(a.first_touch_source) || lastSource, str(a.first_touch_at) || new Date().toISOString(),
      lastSource, str(a.landing_page) || str(a.conversion_page) || null, str(a.conversion_page) || null,
      str(a.referrer) || null, data.notes || null, JSON.stringify(data.metadata || {})],
  );
  await client.query(
    `INSERT INTO public.crm_lead_duplicate_candidates(lead_id,candidate_lead_id,match_reason)
     SELECT current.id, candidate.id,
       CASE WHEN current.email_normalized<>'' AND current.email_normalized=candidate.email_normalized
                  AND current.phone_normalized<>'' AND current.phone_normalized=candidate.phone_normalized
            THEN 'email_phone'
            WHEN current.email_normalized<>'' AND current.email_normalized=candidate.email_normalized THEN 'email'
            ELSE 'phone' END
     FROM public.crm_leads current JOIN public.crm_leads candidate ON candidate.id<>current.id
      AND candidate.archived_at IS NULL
      AND ((current.email_normalized<>'' AND current.email_normalized=candidate.email_normalized)
        OR (current.phone_normalized<>'' AND current.phone_normalized=candidate.phone_normalized))
     WHERE current.id=$1 ON CONFLICT (lead_id,candidate_lead_id) DO NOTHING`,
    [leadId],
  );
  await client.query(
    `INSERT INTO public.crm_lead_history(lead_id,action,to_status,metadata)
     VALUES ($1,'captured','new',$2)`,
    [leadId, JSON.stringify({ source: data.source || 'website' })],
  );
  await client.query(
    `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
     VALUES ('crm_lead',$1,'lead.created',$2,$3)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [leadId, JSON.stringify({ source: data.source || 'website', publicCode: result.rows[0].public_code }), `lead.created:${leadId}`],
  );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

// O chamador controla a transacao: no /api/quotes o chamado precisa ser atomico com o orcamento.
async function insertPublicFormTicket(client, { name, email, phone, company, subject, message, userId }) {
  const ticketId = randomUUID();
  const guestToken = randomBytes(32).toString('hex');
  await client.query(
    `INSERT INTO public.support_tickets
       (id, name, email, phone, company, subject, message, guest_token, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ticketId, name, email, phone || null, company || null, subject, message, guestToken, userId || null],
  );
  await client.query(
    `INSERT INTO public.ticket_messages
       (id, ticket_id, sender_role, message, sender_name)
     VALUES ($1,$2,'client',$3,$4)`,
    [randomUUID(), ticketId, message, name],
  );
  return { ticketId, guestToken };
}

async function notifyPublicFormTicket(req, client, dependencies, ticket) {
  const { appBaseUrl, sendSupportTicketEmail, tryAutomaticSupportReply } = dependencies;
  const trackingLink = `${appBaseUrl(req)}/suporte/ticket/${ticket.ticketId}?token=${ticket.guestToken}`;
  try {
    await sendSupportTicketEmail({ email: ticket.email, message: ticket.message, name: ticket.name, subject: ticket.subject, trackingLink, ticketId: ticket.ticketId });
  } catch (emailError) {
    console.error('[SUPPORT] Falha ao enviar e-mail do chamado:', emailError.message);
  }
  try {
    await forwardSupportTicketToWhatsApp(client, { ...ticket, trackingLink });
  } catch (whatsappError) {
    console.error('[SUPPORT] Falha ao encaminhar chamado para o WhatsApp:', whatsappError.message);
  }
  const autoReply = await tryAutomaticSupportReply(client, ticket.ticketId);
  return { trackingLink, autoReplyStatus: autoReply.status };
}

// Confirma uma cobrança avulsa (fatura de projeto) a partir do pagamento já
// consultado no Mercado Pago. Usado pelo webhook e pela reconciliação.
export async function confirmLegacyPayment(client, { providerPayment, resourceId, ensurePartnerSchema }) {
  const paymentId = String(providerPayment.external_reference || '');
await ensurePartnerSchema(client);

await client.query('BEGIN');
try {
  const paymentResult = await client.query(
    `SELECT pay.*, p.user_id, p.plan, pr.name AS client_name
     FROM public.payments pay
     JOIN public.projects p ON p.id = pay.project_id
     JOIN public.profiles pr ON pr.id = p.user_id
     WHERE pay.id = $1 FOR UPDATE`,
    [paymentId],
  );
  const payment = paymentResult.rows[0];
  if (!payment) {
    await client.query('ROLLBACK');
    return { status: 'not_found' };
  }
  const receivedAmount = Number(providerPayment.transaction_amount);
  if (providerPayment.currency_id !== 'BRL' || Math.abs(receivedAmount - Number(payment.amount)) > 0.001) {
    throw new Error(`Pagamento divergente: moeda=${providerPayment.currency_id}, valor=${receivedAmount}`);
  }
  if (payment.status === 'pago') {
    await client.query('COMMIT');
    return { status: 'already_paid', paymentId };
  }

  await client.query(
    `UPDATE public.payments
     SET status = 'pago', paid_at = NOW(), provider_payment_id = $2
     WHERE id = $1`,
    [paymentId, String(resourceId)],
  );
  const commissionResult = await client.query(
    `INSERT INTO public.partner_commissions
       (partner_id, referral_id, payment_id, client_name, plan, monthly_fee,
        commission_value, status, period)
     SELECT referral.partner_id, referral.id, $1, $2, $3, $4,
            ROUND(($4::numeric * referral.commission_rate), 2), 'confirmado', TO_CHAR(NOW(), 'YYYY-MM')
     FROM public.partner_referrals referral
     WHERE referral.referred_user_id = $5
     ON CONFLICT (payment_id) DO NOTHING
     RETURNING referral_id`,
    [payment.id, payment.client_name, payment.plan, Number(payment.amount), payment.user_id],
  );
  if (commissionResult.rows[0]) {
    await client.query(
      `UPDATE public.partner_referrals
       SET status = 'ativo', plan = $2, monthly_fee = $3,
           commission_generated = commission_generated + ROUND(($3::numeric * commission_rate), 2),
           start_date = COALESCE(start_date, NOW()), last_payment_date = NOW()
       WHERE id = $1`,
      [commissionResult.rows[0].referral_id, payment.plan, Number(payment.amount)],
    );
  }
  await client.query(
    `INSERT INTO public.notifications(user_id, title, message, type)
     VALUES ($1, 'Pagamento confirmado', $2, 'payment')`,
    [payment.user_id, `A fatura "${payment.description}" foi processada com sucesso.`],
  );
  await client.query(
    `INSERT INTO public.notifications(user_id, title, message, type)
     SELECT id, 'Pagamento recebido', $1, 'payment' FROM public.profiles WHERE role = 'admin'`,
    [`${payment.client_name || 'Cliente'} pagou a fatura "${payment.description}".`],
  );
  await client.query(
    `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
     VALUES ('payment',$1,'payment.confirmed',$2,$3)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [payment.id, JSON.stringify({ paymentId: payment.id, userId: payment.user_id, providerPaymentId: String(resourceId) }), `payment.confirmed:${payment.id}`],
  );
  await client.query('COMMIT');
  console.log(`[PAYMENTS] Payment ${paymentId} confirmed by Mercado Pago transaction ${resourceId}`);
  return { status: 'success', paymentId };
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
}
}

export async function handleAppApi(req, res, url, dependencies) {
  const { dbClient, ensurePartnerSchema, ensureSupportSchema, getSessionProfile, json, readJson, verifyMercadoPagoSignature, requireVerifiedEmail } = dependencies;
  const client = dbClient();
  await client.connect();
  try {
    await ensureAppSchema(client);
    if ((url.pathname === '/api/quotes' || url.pathname === '/api/leads') && req.method === 'POST' && ensureSupportSchema) await ensureSupportSchema(client);

    // ===== LEAD PUBLICO (CRM) - nao autenticado =====
    if (url.pathname === '/api/leads' && req.method === 'POST') {
      if (!allowPublicLeadRequest(req)) return json(res, 429, { error: 'Muitas tentativas. Aguarde um minuto.' });
      const body = await readJson(req);
      if (body.website) return json(res, 201, { ok: true });
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || body.whatsapp || '').trim();
      if (!name || (!email && !phone)) return json(res, 400, { error: 'Informe nome e e-mail ou WhatsApp.' });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { error: 'E-mail invalido.' });
      try {
        const lead = await insertPublicCrmLead(client, {
          name: name.slice(0, 300),
          email,
          phone,
          company: String(body.company || body.company_name || '').trim() || null,
          citySlug: String(body.city_slug || '').trim() || null,
          segmentSlug: String(body.segment_slug || body.segment || '').trim() || null,
          serviceSlug: String(body.service_slug || '').trim() || null,
          source: String(body.source || '').trim() || 'website',
          sourceDetail: String(body.source_detail || '').trim() || null,
          notes: String(body.notes || '').trim().slice(0, 5000) || null,
          attribution: body,
          metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
        });
        let ticket = null;
        let ticketNotice = {};
        // Leads sem e-mail nao tem como abrir chamado (support_tickets.email e NOT NULL); ficam apenas no CRM.
        if (email) {
          try {
            const ticketSubject = `Solicitação comercial: ${String(body.service_slug || body.segment_slug || body.segment || 'Novo atendimento').trim()}`.slice(0, 300);
            const ticketMessage = [
              body.service_slug ? `Serviço: ${body.service_slug}` : '',
              (body.segment_slug || body.segment) ? `Segmento: ${body.segment_slug || body.segment}` : '',
              body.city_slug ? `Cidade: ${body.city_slug}` : '',
              body.source ? `Origem: ${body.source}` : '',
              String(body.notes || '').trim(),
              body.landing_page ? `Página: ${body.landing_page}` : '',
            ].filter(Boolean).join('\n').slice(0, 10000) || 'Solicitação enviada pelo formulário público.';
            const sessionProfile = await getSessionProfile(req, client);
            await client.query('BEGIN');
            try {
              ticket = await insertPublicFormTicket(client, {
                name, email, phone,
                company: String(body.company || body.company_name || '').trim() || null,
                subject: ticketSubject, message: ticketMessage, userId: sessionProfile?.id || null,
              });
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            }
            ticketNotice = await notifyPublicFormTicket(req, client, dependencies, { ...ticket, name, email, subject: ticketSubject, message: ticketMessage });
          } catch (err) {
            console.error('[LEADS] Abertura de chamado de suporte falhou:', err.message);
          }
        }
        return json(res, 201, { ok: true, lead_public_code: lead?.public_code || null, ticketId: ticket?.ticketId || null, ...ticketNotice });
      } catch (err) {
        console.error('[LEADS] Captura de lead publico falhou:', err.message);
        return json(res, 500, { error: 'Nao foi possível registrar o lead.' });
      }
    }


    if (url.pathname === '/api/quotes' && req.method === 'POST') {
      const body = await readJson(req);
      const name = String(body.contact_name || '').trim();
      const email = String(body.contact_email || '').trim().toLowerCase();
      const phone = String(body.contact_phone || '').trim();
      if (!name || !email || !phone) return json(res, 400, { error: 'Nome, e-mail e WhatsApp são obrigatórios.' });
      const sessionProfile = await getSessionProfile(req, client);
      let result;
      let ticket;
      const ticketSubject = `Solicitação comercial: ${String(body.project_type || body.segment || 'Novo atendimento').trim()}`.slice(0, 300);
      const ticketMessage = [
        body.project_type ? `Serviço: ${body.project_type}` : '',
        body.segment ? `Segmento: ${body.segment}` : '',
        body.city ? `Cidade: ${body.city}` : '',
        body.source ? `Origem: ${body.source}` : '',
        '',
        String(body.notes || '').trim(),
        body.landing_page ? `Página: ${body.landing_page}` : '',
      ].filter(Boolean).join('\n').slice(0, 10000) || 'Solicitação enviada pelo formulário público.';
      await client.query('BEGIN');
      try {
      result = await client.query(
        `INSERT INTO public.quotes
           (project_type, segment, pages, features, has_identity, urgency, budget_range,
            contact_name, contact_email, contact_phone, contact_company, city, notes,
            estimated_min, estimated_max, recommended_plan)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING *`,
        [body.project_type || null, body.segment || null, Number(body.pages || 0), JSON.stringify(body.features || []),
          body.has_identity ?? null, body.urgency || null, body.budget_range || null, name, email, phone,
          body.contact_company || body.company || '', body.city || '', body.notes || '', Number(body.estimated_min || 0),
          Number(body.estimated_max || 0), body.recommended_plan || null],
      );

      // Todo formulário público de solicitação também abre um chamado no painel de suporte.
      // O orçamento continua sendo mantido para o fluxo comercial, enquanto o chamado
      // garante que a equipe de suporte consiga acompanhar a solicitação.
      ticket = await insertPublicFormTicket(client, {
        name, email, phone,
        company: body.contact_company || body.company || null,
        subject: ticketSubject, message: ticketMessage, userId: sessionProfile?.id || null,
      });

      await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }

      // Sincroniza o orcamento com o CRM como lead (best-effort, nunca bloqueia o envio)
      try {
        await insertPublicCrmLead(client, {
          name,
          email,
          phone,
          company: body.contact_company || body.company || null,
          segmentSlug: body.segment || null,
          serviceSlug: body.project_type || null,
          source: 'quote_form',
          sourceDetail: 'Orçamento via wizard',
          notes: body.notes || null,
          attribution: body,
          metadata: {
            quote_id: result.rows[0].id,
            pages: Number(body.pages || 0),
            estimated_min: Number(body.estimated_min || 0),
            estimated_max: Number(body.estimated_max || 0),
            recommended_plan: body.recommended_plan || null,
            urgency: body.urgency || null,
            budget_range: body.budget_range || null,
          },
        });
      } catch (err) {
        console.error('[LEADS] Sincronizacao quote -> CRM falhou:', err.message);
      }
      const ticketNotice = await notifyPublicFormTicket(req, client, dependencies, { ...ticket, name, email, subject: ticketSubject, message: ticketMessage });
      return json(res, 201, { quote: result.rows[0], ticketId: ticket.ticketId, guestToken: ticket.guestToken, ...ticketNotice });
    }

    if (url.pathname === '/api/payments/webhook' && req.method === 'POST') {
      const body = await readJson(req);
      const eventType = body.type || url.searchParams.get('type');
      const resourceId = body.data?.id || url.searchParams.get('data.id');
      if (eventType !== 'payment' || !resourceId) return json(res, 200, { status: 'ignored' });
      if (typeof verifyMercadoPagoSignature !== 'function' || !verifyMercadoPagoSignature(req, resourceId)) {
        console.warn('[PAYMENTS] Webhook rejeitado: assinatura inválida ou ausente.');
        return json(res, 401, { error: 'Assinatura inválida.' });
      }

      const mpConfig = mercadoPagoConfig();
      const accessToken = mpConfig.accessToken;
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const paymentResponse = await fetchWithTimeout(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(resourceId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!paymentResponse.ok) {
        console.error('[PAYMENTS] Mercado Pago lookup failed', paymentResponse.status, await paymentResponse.text());
        return json(res, 502, { error: 'Não foi possível validar o pagamento.' });
      }

      const providerPayment = await paymentResponse.json();
      const paymentId = String(providerPayment.external_reference || '');
      if (providerPayment.status !== 'approved' || !paymentId) {
        return json(res, 200, { status: 'not_approved', providerStatus: providerPayment.status || 'unknown' });
      }

      const outcome = await confirmLegacyPayment(client, { providerPayment, resourceId: String(resourceId), ensurePartnerSchema });
      if (outcome.status === 'not_found') return json(res, 404, { error: 'Cobrança não encontrada.' });
      if (outcome.status === 'already_paid') return json(res, 200, { status: 'already_paid' });
      return json(res, 200, { status: 'success', paymentId: outcome.paymentId });
    }

    const session = await getSessionProfile(req, client);
    if (!session) return json(res, 401, { error: 'Usuário não autenticado.' });

    const projectOperationsResult = await handleProjectOperationsApi(req, res, url, { client, session, json, readJson });
    if (projectOperationsResult !== false) return projectOperationsResult;

    if (url.pathname === '/api/app/profile/activity' && req.method === 'GET') {
      const [engagementCount, requestCount, ticketCount, recentRequests] = await Promise.all([
        client.query('SELECT COUNT(*)::int AS count FROM public.service_engagements WHERE user_id=$1', [session.id]),
        client.query(`SELECT COUNT(*)::int AS count FROM public.change_requests r JOIN public.projects p ON p.id=r.project_id WHERE p.user_id=$1`, [session.id]),
        client.query('SELECT COUNT(*)::int AS count FROM public.support_tickets WHERE user_id=$1', [session.id]),
        client.query(
          `SELECT r.id,r.title,r.status,r.created_at,e.service_name_snapshot
           FROM public.change_requests r
           JOIN public.projects p ON p.id=r.project_id
           LEFT JOIN public.service_engagements e ON e.id=p.engagement_id
           WHERE p.user_id=$1 ORDER BY r.created_at DESC LIMIT 4`,
          [session.id],
        ),
      ]);
      return json(res, 200, {
        summary: {
          services: engagementCount.rows[0]?.count || 0,
          requests: requestCount.rows[0]?.count || 0,
          supportTickets: ticketCount.rows[0]?.count || 0,
        },
        recentRequests: recentRequests.rows,
      });
    }

    if (url.pathname === '/api/app/projects' && req.method === 'GET') {
      return json(res, 200, { projects: await loadProjects(client, session.id) });
    }

    if (url.pathname === '/api/app/project' && req.method === 'GET') {
      const projectId = String(url.searchParams.get('projectId') || '').trim();
      if (!projectId) return json(res, 400, { error: 'Informe o projeto que deseja acessar.' });
      const projects = await loadProjects(client, session.id);
      const project = projects.find((item) => item.id === projectId) || null;
      if (!project) return json(res, 404, { error: 'Projeto não encontrado.' });
      return json(res, 200, { project });
    }

    if (url.pathname === '/api/app/project/file' && req.method === 'POST') {
      const body = await readJson(req);
      const name = safeFileName(body.name);
      const dataUrl = String(body.dataUrl || '');
      const dataMatch = dataUrl.match(/^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
      if (!name || !dataMatch) return json(res, 400, { error: 'Arquivo inválido ou ausente.' });
      const allowedMimeTypes = new Set([
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'text/csv',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ]);
      const mimeType = dataMatch[1].toLowerCase();
      const type = mimeType.startsWith('image/') ? 'image' : 'document';
      if (!allowedMimeTypes.has(mimeType)) return json(res, 415, { error: 'Formato de arquivo não permitido.' });
      const fileBuffer = Buffer.from(dataMatch[2], 'base64');
      const sizeBytes = fileBuffer.length;
      if (sizeBytes === 0 || sizeBytes > 20 * 1024 * 1024) {
        return json(res, 400, { error: 'Arquivo excede o limite máximo permitido de 20MB.' });
      }
      if (!isAllowedProjectFile(mimeType, fileBuffer)) {
        return json(res, 415, { error: 'O conteúdo do arquivo não corresponde a um formato permitido.' });
      }
      if (!(process.env.CLOUDINARY_URL || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET))) {
        return json(res, 503, { error: 'Armazenamento de arquivos não configurado.' });
      }

      let uploadRes;
      try {
        const cloudinary = (await import('cloudinary')).v2;
        if (process.env.CLOUDINARY_CLOUD_NAME) {
          cloudinary.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET,
          });
        }
        uploadRes = await cloudinary.uploader.upload(dataUrl, {
          folder: `nextia_uploads/${session.id}`,
          resource_type: 'auto',
          type: 'authenticated',
          use_filename: false,
          unique_filename: true,
          overwrite: false,
        });
      } catch (error) {
        console.error('[CLIENT FILE UPLOAD ERROR]', error.message || error);
        return json(res, 502, { error: 'Não foi possível armazenar o arquivo. Nenhum registro foi criado.' });
      }
      if (!uploadRes?.secure_url || !uploadRes?.public_id) return json(res, 502, { error: 'Armazenamento não confirmou o arquivo.' });
      const checksum = fileChecksum(fileBuffer);

      await client.query('BEGIN');
      try {
        const result = await client.query(
          `INSERT INTO public.files
          (project_id,engagement_id,name,size,type,uploaded_by,url,storage_provider,storage_key,secure_url,
           original_name,mime_type,size_bytes,checksum_sha256,scan_status,uploaded_by_user_id,visibility,released_at,storage_resource_type)
         SELECT p.id,p.engagement_id,$2,$3,$4,$5,$6,'cloudinary',$7,$6,$2,$8,$9,$10,'validated',$11,'both',NOW(),$12
         FROM public.projects p WHERE p.id = $1 AND p.user_id = $11
         RETURNING *`,
          [body.projectId, name, `${(sizeBytes / 1024 / 1024).toFixed(2)} MB`, type, session.name || session.email, uploadRes.secure_url, uploadRes.public_id, mimeType, sizeBytes, checksum, session.id, uploadRes.resource_type || 'raw'],
        );
        if (!result.rows[0]) {
          await client.query('ROLLBACK');
          const cloudinary = (await import('cloudinary')).v2;
          await cloudinary.uploader.destroy(uploadRes.public_id, { resource_type: uploadRes.resource_type, type: 'authenticated' }).catch(() => undefined);
          return json(res, 404, { error: 'Projeto não encontrado.' });
        }
        await recordProjectEvent(client, { projectId: result.rows[0].project_id, actorId: session.id, type: 'file.uploaded', entityType: 'file', entityId: result.rows[0].id, summary: `Arquivo enviado: ${name}` });
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           SELECT id,'Novo arquivo no projeto',$1,'project' FROM public.profiles WHERE role='admin'`,
          [`${session.name || session.email} enviou “${name}”.`],
        );
        await client.query('COMMIT');
        return json(res, 201, { file: result.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK');
        const cloudinary = (await import('cloudinary')).v2;
        await cloudinary.uploader.destroy(uploadRes.public_id, { resource_type: uploadRes.resource_type, type: 'authenticated' }).catch(() => undefined);
        throw error;
      }
    }

    if (url.pathname === '/api/payments/create' && req.method === 'POST') {
      if (typeof requireVerifiedEmail === 'function' && !requireVerifiedEmail(res, session)) return;
      const body = await readJson(req);
      const result = await client.query(
        `SELECT pay.id, pay.amount, pay.description, pay.status, p.name AS project_name,
                pr.name AS user_name, pr.email AS user_email
         FROM public.payments pay
         JOIN public.projects p ON p.id = pay.project_id
         JOIN public.profiles pr ON pr.id = p.user_id
         WHERE pay.id = $1 AND p.user_id = $2`,
        [body.paymentId, session.id],
      );
      const payment = result.rows[0];
      if (!payment) return json(res, 404, { error: 'Fatura não encontrada.' });
      if (payment.status === 'pago') return json(res, 409, { error: 'Esta fatura já foi paga.' });

      const mpConfig = mercadoPagoConfig();
      const accessToken = mpConfig.accessToken;
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const protocol = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (!host) return json(res, 500, { error: 'Host da aplicação não identificado.' });
      const baseUrl = `${protocol}://${host}`;
      const preferenceResponse = await fetchWithTimeout('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `nextia-payment-${payment.id}`,
        },
        body: JSON.stringify({
          items: [{
            id: payment.id,
            title: `${payment.project_name} - ${payment.description}`,
            quantity: 1,
            unit_price: Number(payment.amount),
            currency_id: 'BRL',
          }],
          payer: { name: payment.user_name, email: payment.user_email },
          back_urls: {
            success: `${baseUrl}/painel/pagamentos?success=true`,
            failure: `${baseUrl}/painel/pagamentos?failure=true`,
            pending: `${baseUrl}/painel/pagamentos?pending=true`,
          },
          auto_return: 'approved',
          external_reference: payment.id,
          notification_url: `${baseUrl}/api/payments/webhook`,
        }),
      });
      const preference = await preferenceResponse.json();
      if (!preferenceResponse.ok || !pickCheckoutUrl(preference, mpConfig.sandbox)) {
        console.error('[PAYMENTS] Preference creation failed', preferenceResponse.status, preference);
        return json(res, 502, { error: 'Não foi possível iniciar o checkout.' });
      }
      await client.query(
        'UPDATE public.payments SET provider_preference_id = $2 WHERE id = $1',
        [payment.id, preference.id || null],
      );
      return json(res, 200, { initPoint: pickCheckoutUrl(preference, mpConfig.sandbox) });
    }

    if (url.pathname === '/api/app/project/briefing' && req.method === 'POST') {
      const body = await readJson(req);
      const submittedAt = new Date().toISOString();
      await client.query('BEGIN');
      try {
        let pId = body.projectId;
        let result = await client.query(
          `UPDATE public.projects
           SET briefing = $1::jsonb, status = 'em-desenvolvimento', progress_percent = GREATEST(progress_percent, 35), updated_at = NOW()
           WHERE id = $2 AND user_id = $3 RETURNING id`,
          [JSON.stringify({ ...body.briefing, submitted: true, submittedAt }), pId, session.id],
        );
        if (!result.rows[0]) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Projeto não encontrado.' });
        }
        await client.query(
          `UPDATE public.milestones SET status = CASE WHEN position <= 2 THEN 'concluido' WHEN position = 3 THEN 'em-andamento' ELSE status END,
             completed_at = CASE WHEN position <= 2 THEN NOW() ELSE completed_at END WHERE project_id = $1`,
          [pId],
        );
        await recordProjectEvent(client, { projectId: pId, actorId: session.id, type: 'project.briefing_submitted', summary: 'Briefing enviado pelo cliente.' });
        await client.query('COMMIT');
        const projects = await loadProjects(client, session.id);
        const project = projects.find((item) => item.id === pId) || null;
        if (!project) return json(res, 404, { error: 'Projeto não encontrado.' });
        return json(res, 200, { project });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    if (url.pathname === '/api/notifications' && req.method === 'GET') {
      const result = await client.query('SELECT * FROM public.notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200', [session.id]);
      return json(res, 200, { notifications: result.rows });
    }

    if (url.pathname === '/api/app/engagements' && req.method === 'GET') {
      if (!session) return json(res, 401, { error: 'Faça login para consultar seus serviços.' });
      try {
        await ensureAppSchema(client);
        const engagementsRes = await client.query(
          `SELECT e.*, d.fqdn, d.mode AS domain_mode, d.status AS domain_status, d.registration_fee_cents,
                  p.id AS project_id, p.name AS project_name, p.status AS project_status, p.progress_percent,
                  COALESCE(w.modules, '[]'::jsonb) AS capabilities
           FROM public.service_engagements e
           LEFT JOIN public.service_domains d ON d.engagement_id = e.id
           LEFT JOIN public.projects p ON p.engagement_id = e.id OR p.source_order_id = e.source_order_id
           LEFT JOIN public.service_workflow_policies w ON w.workflow_key = e.workflow_key
           WHERE e.user_id = $1
           ORDER BY e.created_at DESC`,
          [session.id],
        );
        return json(res, 200, { engagements: engagementsRes.rows });
      } catch (err) {
        console.error('[Engagements API Error]', err);
        return json(res, 500, { error: 'Não foi possível consultar seus serviços agora. Tente novamente em instantes.' });
      }
    }

    const engagementModuleMatch = url.pathname.match(/^\/api\/app\/engagements\/([^/]+)\/(overview|briefing|files|requests|invoices)$/);
    if (engagementModuleMatch) {
      const [, idOrCode, moduleName] = engagementModuleMatch;
      const scopeResult = await client.query(
        `SELECT e.*, p.id AS project_id
         FROM public.service_engagements e
         LEFT JOIN public.projects p ON p.engagement_id = e.id
         WHERE (e.id::text = $1 OR e.public_code = $1) AND e.user_id = $2`,
        [idOrCode, session.id],
      );
      const engagement = scopeResult.rows[0];
      if (!engagement) return json(res, 404, { error: 'Serviço não encontrado.' });

      if (moduleName === 'overview' && req.method === 'GET') {
        return json(res, 200, { engagement });
      }

      if (moduleName === 'briefing' && req.method === 'GET') {
        const result = await client.query(
          `SELECT * FROM public.briefing_submissions WHERE engagement_id = $1
           ORDER BY created_at DESC LIMIT 1`,
          [engagement.id],
        );
        return json(res, 200, { briefing: result.rows[0] || null });
      }

      if (moduleName === 'briefing' && ['PUT', 'POST'].includes(req.method)) {
        const body = await readJson(req);
        const responses = body.responses || body.briefing;
        if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
          return json(res, 400, { error: 'Respostas do briefing inválidas.' });
        }
        const schemaKey = String(body.schemaKey || engagement.workflow_key || 'generic_v1').slice(0, 100);
        const schemaVersion = Math.max(1, Number(body.schemaVersion || engagement.workflow_version || 1));
        const targetStatus = req.method === 'POST' ? 'submitted' : 'draft';
        const existingDraft = await client.query(
          `SELECT id FROM public.briefing_submissions
           WHERE engagement_id = $1 AND status = 'draft' ORDER BY created_at DESC LIMIT 1`,
          [engagement.id],
        );
        let result;
        if (existingDraft.rows[0]) {
          result = await client.query(
            `UPDATE public.briefing_submissions
             SET responses=$2,schema_key=$3,schema_version=$4,status=$5,
                 submitted_at=CASE WHEN $5='submitted' THEN NOW() ELSE submitted_at END,
                 submitted_by=CASE WHEN $5='submitted' THEN $6 ELSE submitted_by END,
                 updated_at=NOW()
             WHERE id=$1 RETURNING *`,
            [existingDraft.rows[0].id, JSON.stringify(responses), schemaKey, schemaVersion, targetStatus, session.id],
          );
        } else {
          result = await client.query(
            `INSERT INTO public.briefing_submissions
              (engagement_id,project_id,schema_key,schema_version,responses,status,submitted_at,submitted_by)
             VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $6='submitted' THEN NOW() END,$7)
             RETURNING *`,
            [engagement.id, engagement.project_id, schemaKey, schemaVersion, JSON.stringify(responses), targetStatus, session.id],
          );
        }
        return json(res, req.method === 'POST' ? 201 : 200, { briefing: result.rows[0] });
      }

      if (moduleName === 'files' && req.method === 'GET') {
        const result = await client.query(
          `SELECT id,engagement_id,project_id,original_name,name,mime_type,type,size_bytes,size,secure_url,url,scan_status,version,uploaded_at
           FROM public.files WHERE engagement_id=$1 AND deleted_at IS NULL ORDER BY uploaded_at DESC`,
          [engagement.id],
        );
        return json(res, 200, { files: result.rows });
      }

      if (moduleName === 'requests' && req.method === 'GET') {
        if (!engagement.project_id) return json(res, 200, { requests: [] });
        const result = await client.query('SELECT * FROM public.change_requests WHERE project_id=$1 ORDER BY created_at DESC', [engagement.project_id]);
        return json(res, 200, { requests: result.rows });
      }

      if (moduleName === 'requests' && req.method === 'POST') {
        if (!engagement.project_id) return json(res, 409, { error: 'Este serviço não possui projeto para solicitações.' });
        const body = await readJson(req);
        const title = String(body.title || '').trim();
        const description = String(body.description || '').trim();
        if (!title || !description) return json(res, 400, { error: 'Título e descrição são obrigatórios.' });
        const result = await client.query(
          `INSERT INTO public.change_requests(project_id,title,description,status,priority,category)
           VALUES($1,$2,$3,'aberto',$4,$5) RETURNING *`,
          [engagement.project_id, title.slice(0, 200), description.slice(0, 5000), String(body.priority || 'normal'), String(body.category || 'geral')],
        );
        return json(res, 201, { request: result.rows[0] });
      }

      if (moduleName === 'invoices' && req.method === 'GET') {
        const result = await client.query(
          `SELECT i.*,COALESCE(json_agg(ii ORDER BY ii.created_at) FILTER (WHERE ii.id IS NOT NULL),'[]') AS items
           FROM public.invoices i LEFT JOIN public.invoice_items ii ON ii.invoice_id=i.id
           WHERE i.engagement_id=$1 GROUP BY i.id ORDER BY i.created_at DESC`,
          [engagement.id],
        );
        return json(res, 200, { invoices: result.rows });
      }

      return json(res, 405, { error: 'Método não permitido.' });
    }

    if (url.pathname.startsWith('/api/app/engagements/') && req.method === 'GET') {
      if (!session) return json(res, 401, { error: 'Faça login para consultar este serviço.' });
      const idOrCode = url.pathname.replace('/api/app/engagements/', '').trim();
      const engagementRes = await client.query(
        `SELECT e.*, d.fqdn, d.mode AS domain_mode, d.status AS domain_status, d.registration_fee_cents,
                p.id AS project_id, p.name AS project_name, p.status AS project_status, p.progress_percent,
                COALESCE(w.modules, '[]'::jsonb) AS capabilities
         FROM public.service_engagements e
         LEFT JOIN public.service_domains d ON d.engagement_id = e.id
         LEFT JOIN public.projects p ON p.engagement_id = e.id OR p.source_order_id = e.source_order_id
         LEFT JOIN public.service_workflow_policies w ON w.workflow_key = e.workflow_key
         WHERE (e.id::text = $1 OR e.public_code = $1) AND e.user_id = $2`,
        [idOrCode, session.id],
      );
      if (!engagementRes.rows[0]) return json(res, 404, { error: 'Serviço não encontrado.' });
      return json(res, 200, { engagement: engagementRes.rows[0] });
    }

    if (url.pathname === '/api/notifications' && req.method === 'POST') {
      const body = await readJson(req);
      const target = String(body.targetUserId || session.id);
      if (target !== session.id && target !== 'admins' && session.role !== 'admin'
          && !hasPermission(session, 'finance.manage')) {
        return json(res, 403, { error: 'Destino de notificação não permitido.' });
      }
      const values = [String(body.title || '').trim(), String(body.message || '').trim(), body.type || 'info'];
      if (!values[0] || !values[1]) return json(res, 400, { error: 'Título e mensagem são obrigatórios.' });
      const result = target === 'admins'
        ? await client.query(
            `INSERT INTO public.notifications(user_id, title, message, type)
             SELECT id, $1, $2, $3 FROM public.profiles WHERE role = 'admin' RETURNING *`, values)
        : await client.query(
            `INSERT INTO public.notifications(user_id, title, message, type) VALUES ($1,$2,$3,$4) RETURNING *`,
            [target, ...values],
          );
      return json(res, 201, { notifications: result.rows });
    }

    if (url.pathname === '/api/notifications/read' && req.method === 'POST') {
      const body = await readJson(req);
      await client.query(
        body.all
          ? 'UPDATE public.notifications SET read = TRUE WHERE user_id = $1'
          : 'UPDATE public.notifications SET read = TRUE WHERE id = $2 AND user_id = $1',
        body.all ? [session.id] : [session.id, body.id],
      );
      return json(res, 200, { status: 'success' });
    }

    if (url.pathname === '/api/notifications/delete' && req.method === 'POST') {
      const body = await readJson(req);
      await client.query('DELETE FROM public.notifications WHERE id = $1 AND user_id = $2', [body.id, session.id]);
      return json(res, 200, { status: 'success' });
    }

    if (url.pathname.startsWith('/api/admin/app/')) {
      const requiredPermission = url.pathname === '/api/admin/app/data' && req.method === 'GET'
        ? 'finance.view'
        : ((url.pathname === '/api/admin/app/invoice' || url.pathname === '/api/admin/app/payment/delete') && req.method === 'POST'
          ? 'finance.manage'
          : 'admin.full');
      if (!requireAdmin(session, json, res, requiredPermission)) return;

      if (url.pathname === '/api/admin/app/engagements' && req.method === 'GET') {
        const { page, limit, offset } = pagination(url);
        const [countResult, result] = await Promise.all([client.query('SELECT COUNT(*)::int AS total FROM public.service_engagements'), client.query(`
          SELECT e.*, d.fqdn, d.mode AS domain_mode, d.status AS domain_status, d.registration_fee_cents,
                 p.name AS customer_name, p.email AS customer_email,
                 proj.name AS project_name, proj.status AS project_status
          FROM public.service_engagements e
          JOIN public.profiles p ON p.id = e.user_id
          LEFT JOIN public.service_domains d ON d.engagement_id = e.id
          LEFT JOIN public.projects proj ON proj.engagement_id = e.id
          ORDER BY e.created_at DESC LIMIT $1 OFFSET $2
        `, [limit, offset])]);
        return json(res, 200, { engagements: result.rows, total: countResult.rows[0].total, page, limit });
      }

      if (url.pathname === '/api/admin/app/domains' && req.method === 'GET') {
        const { page, limit, offset } = pagination(url);
        const [countResult, result] = await Promise.all([client.query('SELECT COUNT(*)::int AS total FROM public.service_domains'), client.query(`
          SELECT d.*, e.public_code, e.service_name_snapshot, p.name AS customer_name, p.email AS customer_email
          FROM public.service_domains d
          JOIN public.service_engagements e ON e.id = d.engagement_id
          JOIN public.profiles p ON p.id = e.user_id
          ORDER BY d.created_at DESC LIMIT $1 OFFSET $2
        `, [limit, offset])]);
        return json(res, 200, { domains: result.rows, total: countResult.rows[0].total, page, limit });
      }

      if (url.pathname === '/api/admin/app/domains' && req.method === 'PATCH') {
        const body = await readJson(req);
        const { domainId, status, fqdn } = body;
        const result = await client.query(`
          UPDATE public.service_domains
          SET status = COALESCE($1, status),
              fqdn = COALESCE($2, fqdn),
              dns_verified_at = CASE WHEN $1 = 'verified' THEN NOW() ELSE dns_verified_at END,
              updated_at = NOW()
          WHERE id = $3 RETURNING *
        `, [status, fqdn, domainId]);
        if (!result.rows[0]) return json(res, 404, { error: 'Domínio não encontrado.' });
        return json(res, 200, { domain: result.rows[0] });
      }

      if (url.pathname === '/api/admin/app/migration-issues' && req.method === 'GET') {
        const { page, limit, offset } = pagination(url);
        const [countResult, result] = await Promise.all([client.query('SELECT COUNT(*)::int AS total FROM public.data_migration_issues'), client.query(`
          SELECT i.*, p.name AS reviewer_name
          FROM public.data_migration_issues i
          LEFT JOIN public.profiles p ON p.id = i.resolved_by
          ORDER BY i.created_at DESC LIMIT $1 OFFSET $2
        `, [limit, offset])]);
        return json(res, 200, { issues: result.rows, total: countResult.rows[0].total, page, limit });
      }

      if (url.pathname === '/api/admin/app/migration-issues' && req.method === 'PATCH') {
        const body = await readJson(req);
        const { issueId, status, notes } = body;
        const result = await client.query(`
          UPDATE public.data_migration_issues
          SET status = $1, resolution_notes = $2, resolved_by = $3, resolved_at = NOW()
          WHERE id = $4 RETURNING *
        `, [status || 'resolved', notes || '', session.id, issueId]);
        if (!result.rows[0]) return json(res, 404, { error: 'Ocorrência não encontrada.' });
        return json(res, 200, { issue: result.rows[0] });
      }

      if (url.pathname === '/api/admin/app/data' && req.method === 'GET') {
        const [projects, quotes] = await Promise.all([
          loadProjects(client),
          client.query('SELECT * FROM public.quotes ORDER BY created_at DESC'),
        ]);
        return json(res, 200, { projects, quotes: session.role === 'admin' ? quotes.rows : [] });
      }

      const body = await readJson(req);
      if (url.pathname === '/api/admin/app/project/progress' && req.method === 'POST') {
        return json(res, 410, { error: 'O progresso é calculado pelas etapas concluídas e não pode ser editado manualmente.' });
      } else if (url.pathname === '/api/admin/app/project/status' && req.method === 'POST') {
        return json(res, 410, { error: 'Use a atualização de status com controle de versão.' });
      } else if (url.pathname === '/api/admin/app/request/status' && req.method === 'POST') {
        await client.query(`UPDATE public.change_requests SET status = $1, resolved_at = CASE WHEN $1 = 'concluido' THEN NOW() ELSE NULL END WHERE id = $2`, [body.status, body.requestId]);
      } else if (url.pathname === '/api/admin/app/invoice' && req.method === 'POST') {
        await client.query(`INSERT INTO public.payments(project_id, description, amount, due_date, status, type) VALUES ($1,$2,$3,NOW() + INTERVAL '5 days','pendente',$4)`, [body.projectId, body.description, Number(body.amount), body.type]);
      } else if (url.pathname === '/api/admin/app/quote/status' && req.method === 'POST') {
        await client.query('UPDATE public.quotes SET status = $1, updated_at = NOW() WHERE id = $2', [body.status, body.quoteId]);
      } else if (url.pathname === '/api/admin/app/quote/delete' && req.method === 'POST') {
        await client.query('DELETE FROM public.quotes WHERE id = $1', [body.quoteId]);
      } else if (url.pathname === '/api/admin/app/project/delete' && req.method === 'POST') {
        await client.query('DELETE FROM public.projects WHERE id = $1', [body.projectId]);
      } else if (url.pathname === '/api/admin/app/payment/delete' && req.method === 'POST') {
        await client.query('DELETE FROM public.payments WHERE id = $1', [body.paymentId]);
      } else if (url.pathname === '/api/admin/app/project' && req.method === 'POST') {
        await client.query('BEGIN');
        try {
          const publicCode = `ENG-${randomBytes(4).toString('hex').toUpperCase()}`;
          const serviceSlug = String(body.template || '').includes('loja') || String(body.segment || '').toLowerCase().includes('e-commerce') ? 'lojas-virtuais' : 'sites';
          const serviceCategory = 'digital';
          const workflowKey = serviceSlug === 'lojas-virtuais' ? 'digital_ecommerce' : 'digital_site';

          const eng = await client.query(
            `INSERT INTO public.service_engagements
               (public_code, user_id, service_slug, service_name_snapshot, service_category, workflow_key, status, source_kind, migration_state, activation_amount_cents, monthly_amount_cents)
             VALUES ($1, $2, $3, $4, $5, $6, 'awaiting_briefing', 'manual_admin', 'exact', $7, $8)
             RETURNING id`,
            [
              publicCode,
              body.userId,
              serviceSlug,
              body.name || 'Projeto Digital',
              serviceCategory,
              workflowKey,
              Math.round(Number(body.activationFee || 0) * 100),
              Math.round(Number(body.monthlyFee || 0) * 100),
            ],
          );

          const engagementId = eng.rows[0].id;

          const project = await client.query(
            `INSERT INTO public.projects
               (user_id,engagement_id,name,template,segment,plan,monthly_fee,activation_fee,estimated_delivery,
                source_order_id,source_contract_id,crm_proposal_id,responsible_user_id,service_slug,workflow_key)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
            [body.userId, engagementId, body.name, body.template || '', body.segment || 'Geral', body.plan || 'Pro',
              Number(body.monthlyFee || 0), Number(body.activationFee || 0), body.estimatedDelivery,
              body.sourceOrderId || null, body.sourceContractId || null, body.proposalId || null,
              body.responsibleUserId || session.id, serviceSlug, workflowKey],
          );
          const projectId = project.rows[0].id;
          const milestones = serviceSlug === 'lojas-virtuais' ? [
            ['Briefing e catálogo', 'Informações da loja e catálogo inicial recebidos.', 2],
            ['Identidade e navegação', 'Layout e arquitetura da loja validados.', 5],
            ['Configuração da loja', 'Produtos, pagamentos e frete configurados.', 10],
            ['Homologação do cliente', 'Fluxo de compra disponibilizado para revisão.', 12],
            ['Publicação', 'Loja publicada no domínio contratado.', 14],
          ] : [
            ['Briefing recebido', 'Formulário de briefing preenchido e arquivos enviados.', 2],
            ['Design aprovado', 'Wireframes e identidade visual aprovados.', 5],
            ['Desenvolvimento', 'Construção do site.', 10],
            ['Revisão do cliente', 'Site enviado para revisão.', 12],
            ['Publicação', 'Publicação no domínio contratado.', 14],
          ];
          for (let position = 0; position < milestones.length; position += 1) {
            const [title, description, days] = milestones[position];
            await client.query(
              `INSERT INTO public.milestones(project_id,title,description,estimated_at,position)
               VALUES ($1,$2,$3,NOW() + ($4 || ' days')::interval,$5)`,
              [projectId, title, description, days, position],
            );
          }
          if (Number(body.activationFee || 0) > 0) {
            await client.query(
              `INSERT INTO public.payments(project_id,description,amount,due_date,status,type)
               VALUES ($1,$2,$3,NOW() + INTERVAL '3 days','pendente','ativacao')`,
              [projectId, `Taxa de ativação — Plano ${body.plan}`, Number(body.activationFee)],
            );
          }
          await recordProjectEvent(client, { projectId, actorId: session.id, type: 'project.created', summary: 'Projeto criado pela equipe.', metadata: { engagementId, workflowKey } });
          await client.query('COMMIT');
          const projects = await loadProjects(client);
          return json(res, 201, { project: projects.find((item) => item.id === projectId) });
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      } else {
        return json(res, 404, { error: 'API route not found' });
      }
      return json(res, 200, { status: 'success' });
    }

    return json(res, 404, { error: 'API route not found' });
  } finally {
    await client.end();
  }
}
