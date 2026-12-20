-- Carteira da Loja Virtual sobre o Mercado Pago EXISTENTE da Nextia.
-- Migração idempotente (0048): também aplicada por ensureLojaVirtualSchema()
-- em loja-virtual-api.js. Não sobrescreve edições do Admin: a troca da taxa
-- padrão 10% -> 8% só acontece onde o valor ainda é o seed original (10).
--
-- Desenho (decisão do Antonio, 20/12/2026): recebimento centralizado na
-- conta Mercado Pago que a Nextia já usa em produção (mesma integração
-- commerce/preview/orders/webhook já publicada; nenhuma variável nova é
-- exigida). Taxa Nextia de 8% configurável com Margin Guard; a taxa do
-- Mercado Pago é do lojista e aparece separada no extrato (líquido =
-- bruto − taxa Nextia − taxa MP). Retenção D+7 configurável antes do
-- saque. O ledger (store_wallet_entries) é espelho/auditoria do MP.
-- Saque: Pix manual autorizado no Admin, com registro do comprovante.
--
-- Ressalva conhecida (documentada, não bloqueia o lançamento): entre o
-- recebimento e o saque existe custódia transitória do saldo do lojista
-- na conta da Nextia. Evolução futura opcional: split nativo do PSP
-- (MP Marketplace 1:1 ou Pix com split) para custódia zero — fora do
-- escopo desta fase por decisão do Antonio.

-- ===== Lojas: retenção por loja e congelamento de saque =====
ALTER TABLE public.virtual_stores
  ADD COLUMN IF NOT EXISTS payout_hold_days INTEGER,
  ADD COLUMN IF NOT EXISTS withdrawals_frozen BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS frozen_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'virtual_stores_hold_days_chk') THEN
    ALTER TABLE public.virtual_stores
      ADD CONSTRAINT virtual_stores_hold_days_chk
      CHECK (payout_hold_days IS NULL OR (payout_hold_days >= 0 AND payout_hold_days <= 90));
  END IF;
END $$;

-- ===== Pedidos: split espelhado do MP =====
ALTER TABLE public.virtual_store_orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS psp_provider TEXT,
  ADD COLUMN IF NOT EXISTS psp_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS psp_fee_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS psp_net_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS psp_status TEXT,
  ADD COLUMN IF NOT EXISTS money_release_date TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'virtual_store_orders_payment_method_chk') THEN
    ALTER TABLE public.virtual_store_orders
      ADD CONSTRAINT virtual_store_orders_payment_method_chk
      CHECK (payment_method IS NULL OR payment_method IN ('mercadopago', 'mp_nextia_legado'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS virtual_store_orders_psp_payment_idx
  ON public.virtual_store_orders (psp_payment_id) WHERE psp_payment_id IS NOT NULL;

-- ===== Ledger espelho: origem MP e novos tipos =====
ALTER TABLE public.store_wallet_entries
  ADD COLUMN IF NOT EXISTS provider TEXT,
  ADD COLUMN IF NOT EXISTS external_ref TEXT,
  ADD COLUMN IF NOT EXISTS psp_fee_cents INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.store_wallet_entries
  DROP CONSTRAINT IF EXISTS store_wallet_entries_type_check;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'store_wallet_entries_type_chk_v2') THEN
    ALTER TABLE public.store_wallet_entries
      ADD CONSTRAINT store_wallet_entries_type_chk_v2
      CHECK (type IN (
        'venda', 'taxa', 'estorno', 'estorno_taxa', 'saque', 'ajuste',
        'taxa_psp', 'estorno_taxa_psp', 'liberacao',
        'chargeback', 'chargeback_reversao'
      ));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS store_wallet_entries_provider_idx
  ON public.store_wallet_entries (store_id, provider, created_at DESC);

-- ===== Saques: comprovante do Pix manual =====
ALTER TABLE public.store_withdrawals
  ADD COLUMN IF NOT EXISTS provider TEXT,
  ADD COLUMN IF NOT EXISTS proof_reference TEXT,
  ADD COLUMN IF NOT EXISTS proof_note TEXT,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT;

-- ===== Configuração: taxa MP estimada, margem mínima, taxa de saque =====
ALTER TABLE public.virtual_store_settings
  ADD COLUMN IF NOT EXISTS mp_fee_percent NUMERIC NOT NULL DEFAULT 4.99,
  ADD COLUMN IF NOT EXISTS min_margin_cents INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS withdrawal_fee_cents INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'virtual_store_settings_mp_fee_chk') THEN
    ALTER TABLE public.virtual_store_settings
      ADD CONSTRAINT virtual_store_settings_mp_fee_chk
      CHECK (mp_fee_percent >= 0 AND mp_fee_percent <= 30
             AND min_margin_cents >= 0 AND withdrawal_fee_cents >= 0);
  END IF;
END $$;

-- Taxa padrão aprovada: 8% (só onde ainda é o seed original de 10%).
UPDATE public.virtual_store_settings
   SET default_fee_percent = 8, updated_at = NOW()
 WHERE id = 1 AND default_fee_percent = 10;
