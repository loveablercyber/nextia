-- DDL de runtime (ensureAppSchema em app-api.js) para bootstrap de banco novo.
-- Idempotente (IF NOT EXISTS); o runtime continua reaplicando sem efeito.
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


-- Tabelas de segurança (ensure em server.js) para bootstrap de banco novo.
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        token TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE public.password_reset_tokens ADD COLUMN IF NOT EXISTS token_hash TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS password_reset_tokens_token_hash_idx ON public.password_reset_tokens(token_hash) WHERE token_hash IS NOT NULL;
      CREATE TABLE IF NOT EXISTS public.email_verification_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        delivery_status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS public.revoked_sessions (
        jti TEXT PRIMARY KEY,
        user_id UUID NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS public.user_recovery_codes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

-- Tabelas de parceiros (ensurePartnerSchema em server.js).
CREATE TABLE IF NOT EXISTS public.partner_profiles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          cpf_cnpj TEXT,
          pix_key TEXT,
          referral_code TEXT UNIQUE,
          status TEXT DEFAULT 'ativo',
          level TEXT DEFAULT 'bronze',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          UNIQUE(user_id)
        );
        CREATE TABLE IF NOT EXISTS public.partner_referrals (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          client_name TEXT NOT NULL,
          client_company TEXT,
          plan TEXT,
          monthly_fee NUMERIC DEFAULT 0,
          status TEXT DEFAULT 'pendente',
          commission_rate NUMERIC DEFAULT 0.25,
          commission_generated NUMERIC DEFAULT 0,
          start_date TIMESTAMPTZ,
          last_payment_date TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS public.partner_commissions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          referral_id UUID REFERENCES public.partner_referrals(id) ON DELETE SET NULL,
          client_name TEXT,
          plan TEXT,
          monthly_fee NUMERIC DEFAULT 0,
          commission_value NUMERIC DEFAULT 0,
          status TEXT DEFAULT 'pendente',
          period TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS public.partner_withdrawals (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          amount NUMERIC NOT NULL,
          pix_key TEXT NOT NULL,
          status TEXT DEFAULT 'pendente',
          requested_at TIMESTAMPTZ DEFAULT NOW(),
          processed_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS public.partner_materials (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          cloudinary_account TEXT NOT NULL,
          cloudinary_asset_id TEXT,
          cloudinary_public_id TEXT NOT NULL,
          resource_type TEXT NOT NULL DEFAULT 'raw',
          format TEXT NOT NULL DEFAULT 'bin',
          bytes BIGINT NOT NULL DEFAULT 0,
          secure_url TEXT NOT NULL,
          thumbnail_url TEXT,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS partner_materials_active_order_idx
          ON public.partner_materials(active, sort_order, created_at DESC);
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS decision_reason TEXT;
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS reviewed_by UUID;
        ALTER TABLE public.partner_referrals ADD COLUMN IF NOT EXISTS referred_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;
        ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS payment_id UUID;
        CREATE UNIQUE INDEX IF NOT EXISTS partner_referrals_referred_user_uidx
          ON public.partner_referrals (referred_user_id)
          WHERE referred_user_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS partner_commissions_payment_uidx
          ON public.partner_commissions (payment_id)
          WHERE payment_id IS NOT NULL;
      ;
