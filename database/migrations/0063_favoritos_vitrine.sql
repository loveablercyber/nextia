-- Correção Frente A (22/12/2026): a 0062 tentou criar store_favorites, mas
-- essa tabela já existia desde a 0039 (favoritos da loja virtual, com
-- product_id → store_products). O CREATE IF NOT EXISTS virou no-op e o
-- INSERT de favorito da vitrine quebrava com 42703 (500). Favoritos da
-- vitrine (partner_products) ganham tabela própria, sem tocar na da loja
-- virtual. Idempotente.
CREATE TABLE IF NOT EXISTS public.partner_store_favorites (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_product_id UUID NOT NULL REFERENCES public.partner_products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, partner_product_id)
);
