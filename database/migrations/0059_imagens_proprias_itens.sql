-- Imagens próprias por item da loja (22/12/2026, reclamação do Antonio):
-- os 24 modelos Premium passam a exibir a prévia REAL do modelo (extraída da
-- CDN pública do fabricante e embutida no servidor em /loja/itens/<slug>.jpg;
-- hotlink direto é bloqueado pelo fabricante com 403) e nenhum item da loja
-- compartilha foto com outro item distinto (serviços próprios, produtos de
-- fornecedor e modelos por segmento ganham foto própria).
-- Idempotente e conservadora: só troca foto genérica repetida; foto
-- customizada no Admin (qualquer outro valor) é preservada.

-- Modelos Premium (24) + produtos de fornecedor (16)
UPDATE public.partner_products AS pp
SET photo_url = v.photo_url, updated_at = NOW()
FROM (VALUES
    ('adesivos-personalizados', '/loja/itens/adesivos-personalizados.jpg'),
    ('azulejo-personalizado', '/loja/itens/azulejo-personalizado.jpg'),
    ('babylook-personalizada', '/loja/itens/babylook-personalizada.jpg'),
    ('banner-bastao', '/loja/itens/banner-bastao.jpg'),
    ('body-bebe-personalizado', '/loja/itens/body-bebe-personalizado.jpg'),
    ('bone-personalizado', '/loja/itens/bone-personalizado.jpg'),
    ('bone-trucker', '/loja/itens/bone-trucker.jpg'),
    ('camiseta-algodao-peruano', '/loja/itens/camiseta-algodao-peruano.jpg'),
    ('camiseta-infantil-personalizada', '/loja/itens/camiseta-infantil-personalizada.jpg'),
    ('caneca-termica', '/loja/itens/caneca-termica.jpg'),
    ('copo-termico-personalizado', '/loja/itens/copo-termico-personalizado.jpg'),
    ('cropped-personalizado', '/loja/itens/cropped-personalizado.jpg'),
    ('garrafa-personalizada', '/loja/itens/garrafa-personalizada.jpg'),
    ('moletom-personalizado', '/loja/itens/moletom-personalizado.jpg'),
    ('panfleto-sulfite', '/loja/itens/panfleto-sulfite.jpg'),
    ('premium-advocacia-lawboss', '/loja/itens/premium-advocacia-lawboss.jpg'),
    ('premium-advocacia-legalor', '/loja/itens/premium-advocacia-legalor.jpg'),
    ('premium-advocacia-respes', '/loja/itens/premium-advocacia-respes.jpg'),
    ('premium-barbearia-barlabs', '/loja/itens/premium-barbearia-barlabs.jpg'),
    ('premium-barbearia-clip-cut', '/loja/itens/premium-barbearia-clip-cut.jpg'),
    ('premium-barbearia-jericho', '/loja/itens/premium-barbearia-jericho.jpg'),
    ('premium-clinica-beclinic', '/loja/itens/premium-clinica-beclinic.jpg'),
    ('premium-clinica-dental', '/loja/itens/premium-clinica-dental.jpg'),
    ('premium-clinica-dentalcare', '/loja/itens/premium-clinica-dentalcare.jpg'),
    ('premium-contabilidade-calcue', '/loja/itens/premium-contabilidade-calcue.jpg'),
    ('premium-contabilidade-cost-accountant', '/loja/itens/premium-contabilidade-cost-accountant.jpg'),
    ('premium-contabilidade-investero', '/loja/itens/premium-contabilidade-investero.jpg'),
    ('premium-estetica-espero', '/loja/itens/premium-estetica-espero.jpg'),
    ('premium-estetica-skinfair', '/loja/itens/premium-estetica-skinfair.jpg'),
    ('premium-estetica-soothery', '/loja/itens/premium-estetica-soothery.jpg'),
    ('premium-loja-mania', '/loja/itens/premium-loja-mania.jpg'),
    ('premium-loja-paletto', '/loja/itens/premium-loja-paletto.jpg'),
    ('premium-loja-woostroid2', '/loja/itens/premium-loja-woostroid2.jpg'),
    ('premium-restaurante-come-eat', '/loja/itens/premium-restaurante-come-eat.jpg'),
    ('premium-restaurante-la-food', '/loja/itens/premium-restaurante-la-food.jpg'),
    ('premium-restaurante-ricardo', '/loja/itens/premium-restaurante-ricardo.jpg'),
    ('premium-salao-durand', '/loja/itens/premium-salao-durand.jpg'),
    ('premium-salao-gracell', '/loja/itens/premium-salao-gracell.jpg'),
    ('premium-salao-stylone', '/loja/itens/premium-salao-stylone.jpg'),
    ('quadro-personalizado', '/loja/itens/quadro-personalizado.jpg')
) AS v(slug, photo_url)
WHERE pp.slug = v.slug
  AND pp.photo_url IN ('/loja/hero.jpg', '/loja/premium.jpg', '/loja/notebook.jpg', '/loja/celular.jpg', '/loja/uniforme.jpg', '/loja/caneca.jpg', '/loja/banner.jpg', '/loja/cartoes.jpg', '/loja/panfletos.jpg', '/loja/ecobag.jpg', '/loja/logo.jpg', '');

-- Serviços próprios (22)
UPDATE public.own_services AS os
SET photo_url = v.photo_url, updated_at = NOW()
FROM (VALUES
    ('anuncio-video-curto', '/loja/itens/anuncio-video-curto.jpg'),
    ('arte-anuncio', '/loja/itens/arte-anuncio.jpg'),
    ('atendente-ia-site', '/loja/itens/atendente-ia-site.jpg'),
    ('bot-atendimento-whatsapp', '/loja/itens/bot-atendimento-whatsapp.jpg'),
    ('capas-destaques-instagram', '/loja/itens/capas-destaques-instagram.jpg'),
    ('cardapio-digital', '/loja/itens/cardapio-digital.jpg'),
    ('cartao-avaliacao-google', '/loja/itens/cartao-avaliacao-google.jpg'),
    ('catalogo-whatsapp', '/loja/itens/catalogo-whatsapp.jpg'),
    ('edicao-reels', '/loja/itens/edicao-reels.jpg'),
    ('gestao-redes-sociais', '/loja/itens/gestao-redes-sociais.jpg'),
    ('identidade-visual', '/loja/itens/identidade-visual.jpg'),
    ('lembretes-whatsapp', '/loja/itens/lembretes-whatsapp.jpg'),
    ('loja-instagram-whatsapp', '/loja/itens/loja-instagram-whatsapp.jpg'),
    ('miniaturas-youtube', '/loja/itens/miniaturas-youtube.jpg'),
    ('organizacao-financeira', '/loja/itens/organizacao-financeira.jpg'),
    ('otimizacao-velocidade', '/loja/itens/otimizacao-velocidade.jpg'),
    ('pagina-campanha', '/loja/itens/pagina-campanha.jpg'),
    ('posts-instagram', '/loja/itens/posts-instagram.jpg'),
    ('respostas-avaliacoes', '/loja/itens/respostas-avaliacoes.jpg'),
    ('seo-local', '/loja/itens/seo-local.jpg'),
    ('tabela-precos', '/loja/itens/tabela-precos.jpg'),
    ('textos-promocao-whatsapp', '/loja/itens/textos-promocao-whatsapp.jpg')
) AS v(slug, photo_url)
WHERE os.slug = v.slug
  AND os.photo_url IN ('/loja/hero.jpg', '/loja/premium.jpg', '/loja/notebook.jpg', '/loja/celular.jpg', '/loja/logo.jpg', '');

-- Modelos por segmento (49)
UPDATE public.site_templates AS st
SET cover_photo_url = v.photo_url, updated_at = NOW()
FROM (VALUES
    ('academias-academia-premium', '/loja/itens/academias-academia-premium.jpg'),
    ('academias-cross-urbano', '/loja/itens/academias-cross-urbano.jpg'),
    ('academias-fitness-energia', '/loja/itens/academias-fitness-energia.jpg'),
    ('advocacia-classico-juridico', '/loja/itens/advocacia-classico-juridico.jpg'),
    ('advocacia-institucional-azul', '/loja/itens/advocacia-institucional-azul.jpg'),
    ('advocacia-minimalista-claro', '/loja/itens/advocacia-minimalista-claro.jpg'),
    ('advocacia-moderno-corporativo', '/loja/itens/advocacia-moderno-corporativo.jpg'),
    ('advocacia-premium-escuro', '/loja/itens/advocacia-premium-escuro.jpg'),
    ('barbearia-classica', '/loja/itens/barbearia-classica.jpg'),
    ('barbearia-navalha-moderna', '/loja/itens/barbearia-navalha-moderna.jpg'),
    ('barbearia-premium-black', '/loja/itens/barbearia-premium-black.jpg'),
    ('barbearia-vintage-urbano', '/loja/itens/barbearia-vintage-urbano.jpg'),
    ('clinica-estetica-glow-premium', '/loja/itens/clinica-estetica-glow-premium.jpg'),
    ('clinica-estetica-natural', '/loja/itens/clinica-estetica-natural.jpg'),
    ('clinica-estetica-pureza-clinica', '/loja/itens/clinica-estetica-pureza-clinica.jpg'),
    ('clinica-estetica-sofisticada-rose', '/loja/itens/clinica-estetica-sofisticada-rose.jpg'),
    ('clinica-estetica-tech-beauty', '/loja/itens/clinica-estetica-tech-beauty.jpg'),
    ('clinicas-saude-clinica-moderna', '/loja/itens/clinicas-saude-clinica-moderna.jpg'),
    ('clinicas-saude-cuidado-premium', '/loja/itens/clinicas-saude-cuidado-premium.jpg'),
    ('clinicas-saude-saude-integral', '/loja/itens/clinicas-saude-saude-integral.jpg'),
    ('contabilidade-classico-contabil', '/loja/itens/contabilidade-classico-contabil.jpg'),
    ('contabilidade-corporativo-azul', '/loja/itens/contabilidade-corporativo-azul.jpg'),
    ('contabilidade-minimal-financeiro', '/loja/itens/contabilidade-minimal-financeiro.jpg'),
    ('contabilidade-moderno-digital', '/loja/itens/contabilidade-moderno-digital.jpg'),
    ('contabilidade-premium-executivo', '/loja/itens/contabilidade-premium-executivo.jpg'),
    ('floricultura-botanico-moderno', '/loja/itens/floricultura-botanico-moderno.jpg'),
    ('floricultura-jardim-romantico', '/loja/itens/floricultura-jardim-romantico.jpg'),
    ('floricultura-premium-floral', '/loja/itens/floricultura-premium-floral.jpg'),
    ('lojas-varejo-colorida-jovem', '/loja/itens/lojas-varejo-colorida-jovem.jpg'),
    ('lojas-varejo-elegante-fashion', '/loja/itens/lojas-varejo-elegante-fashion.jpg'),
    ('lojas-varejo-loja-premium', '/loja/itens/lojas-varejo-loja-premium.jpg'),
    ('lojas-varejo-minimal-store', '/loja/itens/lojas-varejo-minimal-store.jpg'),
    ('lojas-varejo-vitrine-moderna', '/loja/itens/lojas-varejo-vitrine-moderna.jpg'),
    ('pet-shops-banho-tosa-moderno', '/loja/itens/pet-shops-banho-tosa-moderno.jpg'),
    ('pet-shops-pet-amigo', '/loja/itens/pet-shops-pet-amigo.jpg'),
    ('pet-shops-pet-premium', '/loja/itens/pet-shops-pet-premium.jpg'),
    ('restaurantes-chef-contemporaneo', '/loja/itens/restaurantes-chef-contemporaneo.jpg'),
    ('restaurantes-gourmet-premium', '/loja/itens/restaurantes-gourmet-premium.jpg'),
    ('restaurantes-moderno-urbano', '/loja/itens/restaurantes-moderno-urbano.jpg'),
    ('restaurantes-sabor-caseiro', '/loja/itens/restaurantes-sabor-caseiro.jpg'),
    ('restaurantes-tradicional-familia', '/loja/itens/restaurantes-tradicional-familia.jpg'),
    ('saloes-elegance-premium', '/loja/itens/saloes-elegance-premium.jpg'),
    ('saloes-luxo-dourado', '/loja/itens/saloes-luxo-dourado.jpg'),
    ('saloes-minimal-beauty', '/loja/itens/saloes-minimal-beauty.jpg'),
    ('saloes-natural-spa', '/loja/itens/saloes-natural-spa.jpg'),
    ('saloes-rose-moderno', '/loja/itens/saloes-rose-moderno.jpg'),
    ('unhas-design-delicada-rose', '/loja/itens/unhas-design-delicada-rose.jpg'),
    ('unhas-design-moderna-colorida', '/loja/itens/unhas-design-moderna-colorida.jpg'),
    ('unhas-design-nail-art-studio', '/loja/itens/unhas-design-nail-art-studio.jpg')
) AS v(slug, photo_url)
WHERE st.slug = v.slug
  AND st.cover_photo_url IN ('/loja/hero.jpg', '/loja/premium.jpg', '/loja/notebook.jpg', '/loja/celular.jpg', '');
