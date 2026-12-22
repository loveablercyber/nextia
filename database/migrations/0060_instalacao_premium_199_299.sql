-- Instalação premium por tipo de modelo (decisão do Antonio em 22/12/2026):
-- R$ 199 nos modelos simples e R$ 299 nos modelos com agendamento ou loja
-- (salões, barbearia, clínica de estética, clínicas de saúde e lojas),
-- que exigem configurar agenda, serviços e produtos.
-- Editável por modelo no Admin (install_fee_cents); só altera quem ainda
-- está no padrão antigo de R$ 199, preservando edição manual do Admin.
UPDATE partner_products
SET install_fee_cents = 29900, updated_at = NOW()
WHERE source = 'templatemonster'
  AND segment IN ('saloes', 'barbearia', 'clinica-estetica', 'clinicas-saude', 'lojas-varejo')
  AND install_fee_cents = 19900;
