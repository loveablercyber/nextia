# 📋 CHECKLIST — Nextia 2.0

Este documento registra o checklist específico enviado para a auditoria do Nextia 2.0.

Legenda:

- `[x]` concluído e comprovado no código ou nos testes
- `[~]` parcialmente concluído ou com validação pendente
- `[ ]` ainda precisa ser feito

## 1. 🤖 Chatbot

- `[x]` Corrigir o chatbot que citava R$ 59,00 para o Nextia Bio.
  - A Nia (agente visual e WhatsApp) recebe os valores por ciclo: mensal R$ 59/99/159 (`commercial_plans`) e anual R$ 49/82/132 (`commercial_bio_plans`), com ativação separada.
  - A migration `0028` removeu o R$ 59,00 genérico de `commercial_services` (`nextia-bio` → R$ 49,00 "planos a partir de").
- `[x]` Injetar a tabela de preços do Nextia Bio no contexto comercial do chatbot.
  - Agente visual: `visual-agent-api.js` com `commercialKnowledge.nextiaBio.plans`.
  - WhatsApp: `whatsapp-ai-service.js` com `planCatalog`, `bioPlanCatalog` e `serviceAddons`.
- `[x]` Instruir a Nia a usar somente os valores presentes na tabela do Bio.
  - Agente visual: migration `database/migrations/0028_nextia_bio_pricing.sql` (instruções no prompt `visual_agent_chat`).
  - WhatsApp: `pricingNote` + regra `doNotInvent` no contexto enviado à IA.
- `[x]` Separar ciclo mensal, ciclo anual e taxa de ativação no contexto enviado à IA.
  - Mensal (`monthly_amount_cents`), anual (`annual_monthly_price_cents` em `commercial_bio_plans`) e ativação (`activation_amount_cents`) em campos distintos.
- `[x]` Ocultar os planos genéricos do site quando a pergunta mencionar Nextia Bio.
- `[x]` Adicionar teste de regressão para a pergunta sobre o plano anual do Nextia Bio.
- `[x]` Executar os testes do agente visual.
  - Resultado verificado novamente em 02/12/2026: 16 testes aprovados em `visual-agent-api.test.js`.
- `[ ]` Fazer smoke test manual na Nia para perguntas mensais e anuais.
- `[ ]` Confirmar no banco de homologação que a migration `0028` foi aplicada.

## 2. 💳 Planos e preços

- `[x]` Confirmar os valores exibidos na página do Nextia Bio para o ciclo anual:
  - Start: R$ 49,00 por mês no ciclo anual.
  - Pro: R$ 82,00 por mês no ciclo anual.
  - Premium: R$ 132,00 por mês no ciclo anual.
- `[x]` Confirmar as taxas de ativação exibidas na página:
  - Start: R$ 197,00.
  - Pro: R$ 247,00.
  - Premium: R$ 297,00.
- `[~]` Alinhar a página, o banco e o catálogo em uma única fonte de verdade.
  - Página: `src/data/nextiaBio.ts` (mensal R$ 59/99/159 + anual R$ 49/82/132).
  - Banco: `commercial_plans` (mensal) e `commercial_bio_plans` (anual), consistentes com a página.
  - Catálogo: seeds de planos e adicionais do Bio em `database/commercial-catalog.sql`.
  - Falta registrar a decisão oficial dos valores mensais e criar teste automatizado que compare as fontes.
- `[ ]` Decidir e registrar oficialmente os preços mensais do Bio.
- `[~]` Atualizar `database/commercial-catalog.sql` para refletir a decisão oficial.
  - Adicionais do Bio (`bio-*`) já inseridos com `ON CONFLICT DO UPDATE`.
  - Atualização final dos valores aguarda a decisão oficial.
- `[x]` Atualizar a migration ou criar nova migration para corrigir dados já existentes.
  - Migration `0028_nextia_bio_pricing.sql` criada: tabela `commercial_bio_plans`, ajuste de `commercial_services.nextia-bio` e instruções no prompt do agente visual.
- `[~]` Remover ou substituir preços antigos duplicados nos componentes e testes.
  - Preço do domínio alinhado ao catálogo (`nextiaBio.ts`: R$ 79 → R$ 50, igual ao banco).
  - Demais verificações aguardam a decisão oficial dos valores mensais.
- `[x]` Revisar os nomes dos planos exibidos:
  - Start, Pro e Premium.
- `[x]` Revisar as descrições e benefícios dos planos na página do Bio.
- `[ ]` Criar teste que compare os preços da página, do catálogo e do checkout.

## 3. 🛒 Checkout

- `[x]` Confirmar que a página do Bio envia o serviço correto:
  - `service=nextia-bio`.
- `[x]` Confirmar que a página envia o plano selecionado:
  - `plan=start`, `plan=pro` ou `plan=business`.
- `[x]` Confirmar que a página envia o ciclo selecionado:
  - `billing=monthly` ou `billing=annual`.
- `[x]` Confirmar que opcionais e domínio são preservados na URL do checkout.
  - O domínio (incluindo o subdomínio grátis) e o modo são sempre enviados pela página do Bio.
- `[x]` Confirmar que o checkout possui estados de carregamento e erro.
- `[x]` Confirmar mensagem para retorno de pagamento falho.
- `[x]` Confirmar que o fluxo usa Mercado Pago como gateway.
- `[~]` Validar o fluxo completo seleção → checkout → confirmação.
  - O fluxo está implementado e existem testes de navegação da página.
  - Ainda falta validar a criação real do pedido e a confirmação em homologação.
- `[~]` Aplicar o ciclo anual ao cálculo do checkout.
  - A página envia `billing=annual` e exibe os valores anuais.
  - O `CheckoutPage` ainda precisa usar esse parâmetro para calcular o valor a partir da fonte oficial.
- `[ ]` Criar teste de checkout anual do Bio com R$ 49,00, R$ 82,00 e R$ 132,00.
- `[ ]` Validar webhook real ou de homologação do Mercado Pago.
- `[ ]` Validar reconciliação do pagamento com o pedido e o contrato.
- `[ ]` Validar tentativa novamente após pagamento falho.

## 4. 🌐 Domínios

- `[x]` Implementar seleção de subdomínio gratuito `*.nextia.dev.br` no fluxo do Bio.
  - Disponível na página do Bio e no checkout (modo "Subdomínio Nextia (grátis)" com campo de nome).
- `[x]` Implementar opções de registrar ou conectar domínio próprio.
- `[x]` Preservar domínio e modo do domínio ao navegar para o checkout.
  - O checkout reconhece `slug.nextia.dev.br` + `domainMode=connect` e restaura o modo subdomínio com o nome preenchido.
- `[ ]` Conferir registros DNS A/CNAME do ambiente publicado.
- `[ ]` Conferir certificados SSL e validade.
- `[ ]` Conferir redirecionamento de `www` para o domínio principal.
- `[ ]` Conferir redirecionamento de HTTP para HTTPS.

## 5. 🔍 SEO

- `[x]` Definir title e meta description para a página do Nextia Bio.
- `[x]` Definir canonical da página do Nextia Bio.
- `[x]` Manter checkout com `noindex`.
- `[x]` Manter infraestrutura de Open Graph e Twitter Cards.
- `[x]` Manter `sitemap.xml` e `robots.txt` no projeto.
- `[x]` Manter manifest de SEO com política de indexação.
  - Manifest e sitemap atualizados com `/nextia-bio` e `/bio/nextia`.
- `[~]` Revisar todas as páginas publicadas para garantir title e description específicos.
- `[~]` Revisar alt text de todas as imagens.
- `[~]` Revisar se cada página possui exatamente um H1.
- `[ ]` Validar canonical, sitemap e robots no domínio de produção.
- `[ ]` Executar auditoria de links quebrados internos.

## 6. ⚙️ Funções gerais e bugs

- `[~]` Revisar handlers sem `try/catch`.
  - Os módulos principais auditados possuem tratamento de erro.
  - Ainda falta uma varredura completa de todos os handlers do projeto.
- `[x]` Confirmar estados de loading e erro no checkout.
- `[~]` Validar responsividade mobile das páginas principais.
  - Há layout responsivo no código e testes de renderização.
  - Ainda falta validação visual manual em dispositivos ou viewport real.
- `[ ]` Validar responsividade desktop das páginas principais.
- `[ ]` Fazer auditoria completa de links internos quebrados.
- `[ ]` Catalogar todas as variáveis de ambiente utilizadas.
- `[ ]` Comparar as variáveis utilizadas com `.env.example`.
- `[ ]` Documentar variáveis obrigatórias ausentes ou sem instrução de configuração.

## 7. 🧪 Validação técnica

- `[x]` Executar `git diff --check` sem erros.
- `[x]` Executar verificação sintática dos arquivos JavaScript alterados.
  - `node --check whatsapp-ai-service.js` sem erros (02/12/2026).
- `[x]` Executar os testes do agente visual.
- `[~]` Executar a suíte completa do Vitest.
  - A primeira execução teve timeouts e falha de worker por limite do ambiente.
  - Suítes específicas passaram com timeout maior e pool de threads: `NextiaBioPage`, `NextiaBioPublicPage`, `LojaVirtualPage` e `TemplateCheckoutRouting`.
- `[ ]` Aplicar a migration `0028` em banco PostgreSQL de homologação.
- `[ ]` Verificar no banco os três valores anuais e o prompt ativo.
- `[ ]` Fazer smoke test mensal e anual através da Nia.
- `[ ]` Fazer teste ponta a ponta do checkout e webhook.

## 8. 📌 Ordem recomendada para concluir

1. Definir se os valores mensais oficiais do Bio serão R$ 59/R$ 99/R$ 159 ou R$ 49/R$ 82/R$ 132.
2. Atualizar o catálogo e eliminar a divergência entre página, chatbot e checkout.
3. Fazer o `CheckoutPage` respeitar `billing=annual` no cálculo e na criação do pedido.
4. Criar testes de integração para página, checkout, pedido e webhook.
5. Aplicar e verificar a migration `0028` em homologação.
6. Executar smoke tests mensais e anuais na Nia.
7. Validar DNS, SSL, redirects, SEO, responsividade e links em ambiente publicado.
8. Marcar os itens restantes como concluídos somente após obter evidência de cada validação.
