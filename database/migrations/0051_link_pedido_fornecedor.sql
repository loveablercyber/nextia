-- Rastreabilidade do pedido no fornecedor (pedido do Antonio, 20/12/2026):
-- cada pedido de fornecedor guarda o LINK direto do pedido no painel do
-- fornecedor, para abrir exatamente aquele pedido sem procurar na conta.
-- O link é interno (Admin); o cliente final nunca vê link nem nome do
-- fornecedor — só o acompanhamento da Nextia.

ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS supplier_order_url TEXT;

-- Área de pedidos de cada fornecedor (atalho usado quando o link direto
-- ainda não foi colado no pedido). Editável no banco/Admin no futuro;
-- o servidor também tem o mesmo mapa como reserva.
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS orders_area_url TEXT;

UPDATE public.suppliers
SET orders_area_url = 'https://www.atualcard.com.br/', updated_at = NOW()
WHERE source = 'atualcard' AND orders_area_url IS NULL;

UPDATE public.suppliers
SET orders_area_url = 'https://umapenca.com/painel/home', updated_at = NOW()
WHERE source = 'umapenca' AND orders_area_url IS NULL;

UPDATE public.suppliers
SET orders_area_url = 'https://account.templatemonster.com/#/downloads', updated_at = NOW()
WHERE source = 'templatemonster' AND orders_area_url IS NULL;
