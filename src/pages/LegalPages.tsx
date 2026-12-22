import type { ReactNode } from 'react';
import StoreShell from '../components/store/StoreShell';

// Páginas legais dentro da loja (decisão do Antonio 22/12): nada de site
// antigo — mesmo menu da loja, texto grande e legível, conteúdo da loja
// atual (sem os serviços físicos removidos do catálogo).
function LegalShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <StoreShell activeNav="ajuda">
      <main className="mx-auto w-full max-w-3xl px-4 py-10 text-base leading-7 text-[#1D0B3D] sm:px-6">
        <h1 className="mb-6 text-3xl font-black">{title}</h1>
        <div className="space-y-5">{children}</div>
      </main>
    </StoreShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xl font-black">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function TermosPage() {
  return (
    <LegalShell title="Termos de Uso">
      <p>Estes Termos de Uso regulam a utilização da loja Nextia (nextia.dev.br) e dos serviços e produtos vendidos nela pela NEXTIA (CNPJ: 57.285.901/0001-94).</p>
      <Section title="1. O que a Nextia vende">
        <p>Sites e lojas virtuais prontos para ativar, demonstração gratuita de 7 dias, modelos premium, serviços digitais (como logotipo e presença no Google) e produtos personalizados para o seu negócio, como uniformes, canecas e material impresso.</p>
        <p>Cada item mostra na própria página o preço, o que está incluído e o prazo. Serviços com mensalidade informam o valor mensal e o de ativação antes da contratação; a comparação entre opções fica dentro da demonstração e da página do serviço.</p>
      </Section>
      <Section title="2. Pedidos e pagamento">
        <p>Você pode montar o pedido e ver o resumo completo antes de entrar na sua conta; o login é pedido só para concluir. O pagamento é processado pelo Mercado Pago (Pix ou cartão) e o pedido só é confirmado após a aprovação do pagamento.</p>
        <p>Produtos personalizados entram em produção depois da confirmação do pagamento e da arte aprovada, com o prazo informado na página do produto. Como são feitos sob medida, eles não podem ser cancelados depois que a produção começa, salvo defeito de fabricação.</p>
      </Section>
      <Section title="3. Demonstração gratuita">
        <p>A demonstração de 7 dias é gratuita, sem cartão de crédito e sem compromisso. Ao final do período, você pode ativar o site contratando o serviço ou deixar a demonstração expirar.</p>
      </Section>
      <Section title="4. Contato">
        <p>Para dúvidas sobre estes termos, fale com a gente pelo WhatsApp (14) 99640-5496 ou pela página de Ajuda da loja.</p>
      </Section>
    </LegalShell>
  );
}

export function PrivacidadePage() {
  return (
    <LegalShell title="Política de Privacidade (LGPD)">
      <p>A Nextia tem o compromisso de proteger a privacidade dos seus usuários e clientes, em conformidade com a Lei Geral de Proteção de Dados (LGPD - Lei nº 13.709/2018).</p>
      <Section title="1. Coleta de dados">
        <p>Coletamos os dados que você fornece ao criar sua conta e fazer pedidos na loja (como nome, e-mail, telefone/WhatsApp, dados do seu negócio e endereço de entrega), além das conversas de atendimento com a Nia e com o suporte.</p>
        <p>O pagamento é processado pelo Mercado Pago: a Nextia não guarda os dados do seu cartão.</p>
      </Section>
      <Section title="2. Uso dos dados">
        <p>Usamos seus dados para criar e manter sua conta, processar pedidos e pagamentos, produzir e entregar o que você comprou, prestar suporte e enviar avisos sobre seus pedidos e serviços. Não vendemos nem compartilhamos seus dados com terceiros não autorizados; o compartilhamento acontece apenas com quem é necessário para concluir o pedido (pagamento, produção e entrega).</p>
      </Section>
      <Section title="3. Seus direitos">
        <p>Você pode pedir acesso, correção ou exclusão dos seus dados pessoais pelo WhatsApp (14) 99640-5496 ou pela página de Ajuda da loja.</p>
      </Section>
    </LegalShell>
  );
}

export function CookiesPage() {
  return (
    <LegalShell title="Política de Cookies">
      <p>Usamos cookies essenciais para a loja funcionar (como manter você conectado e guardar suas escolhas do pedido) e cookies analíticos para entender como a loja é usada e melhorar a experiência.</p>
      <Section title="1. Cookies analíticos">
        <p>Utilizamos ferramentas como Google Tag Manager e Google Analytics 4 para contabilizar visitas e entender a navegação de forma anônima.</p>
      </Section>
      <Section title="2. Como controlar">
        <p>Você pode bloquear ou apagar cookies nas configurações do seu navegador; sem os cookies essenciais, algumas partes da loja (como entrar na conta e concluir um pedido) podem não funcionar.</p>
      </Section>
    </LegalShell>
  );
}
