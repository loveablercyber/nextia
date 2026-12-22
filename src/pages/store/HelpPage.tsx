import { Link } from 'react-router-dom';
import { ChevronDown, Headset, MessageCircle, PackageSearch, Rocket } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import { openNiaChat } from '../../components/store/NiaBubble';
import { getWhatsAppLink } from '../../utils/whatsapp';

const SHORTCUTS = [
  {
    icon: Rocket,
    title: 'Montar minha demonstração grátis',
    text: 'Veja seu site funcionando com o nome do seu negócio, sem pagar nada.',
    to: '/loja/testar',
    external: false,
  },
  {
    icon: PackageSearch,
    title: 'Acompanhar meu pedido',
    text: 'Veja o andamento dos seus serviços e produtos em Meus Serviços.',
    to: '/painel/meus-servicos',
    external: false,
  },
  {
    icon: Headset,
    title: 'Falar com suporte humano',
    text: 'Abra um atendimento no painel e nossa equipe responde por lá.',
    to: '/painel/suporte',
    external: false,
  },
];

const FAQS: [string, string][] = [
  [
    'Como funciona o teste grátis de 7 dias?',
    'Você monta a demonstração do seu site em minutos, navega nela como se já fosse sua e decide sem pressa. Não pedimos cartão de crédito para testar; só contrata se gostar.',
  ],
  [
    'Como pago pelos serviços e produtos?',
    'Serviços digitais são contratados pela plataforma Nextia, com ativação e mensalidade do plano escolhido. Produtos parceiros são pagos no fechamento do pedido, em página de pagamento segura — a produção só começa após a confirmação.',
  ],
  [
    'Como é a entrega dos produtos (cartões, uniformes...)?',
    'Você pede e paga aqui na Nextia; um parceiro selecionado produz e entrega no endereço que você informou. O prazo aparece na página de cada produto e você acompanha tudo em Meus Serviços.',
  ],
  [
    'E se o produto chegar com defeito ou diferente do pedido?',
    'Fale com o suporte pelo painel ou WhatsApp em até 7 dias do recebimento, com fotos do produto. Avaliamos o caso e providenciamos a correção, troca ou reembolso conforme o problema.',
  ],
  [
    'Como funcionam os serviços feitos pela equipe Nextia (posts, vídeos, tabela de preços...)?',
    'Você responde um briefing rápido na página do serviço, vê uma prévia ilustrativa na hora e paga pelo Mercado Pago. A equipe produz, envia a prévia real para você aprovar em Meus Serviços (com rodadas de ajuste incluídas) e entrega os arquivos finais no painel. Dá para enviar foto, logo ou vídeo junto do briefing.',
  ],
  [
    'Serviço mensal: quando cobra de novo? Posso pausar ou cancelar?',
    'No primeiro pagamento entram a montagem (quando houver) + a 1ª mensalidade. Depois você autoriza a mensalidade em Meus Serviços e a próxima cobrança só acontece no fim do período já pago — nunca duas vezes o mesmo mês. Você pode pausar ou cancelar quando quiser no painel; ao cancelar, não há nova cobrança e os recursos mensais (como o bot de WhatsApp) são desligados.',
  ],
  [
    'Onde vejo a prévia, a entrega e avalio o serviço?',
    'Tudo em Meus Serviços: andamento, prévia para aprovar ou pedir ajuste, arquivos da entrega de cada mês e avaliação com estrelas após a entrega. Se o pagamento ficar pendente, o botão "Pagar agora" continua lá para retomar.',
  ],
  [
    'O bot de WhatsApp funciona sem site Nextia?',
    'O bot funciona junto do seu site Nextia (ele usa seus serviços, preços e agenda). Se você ainda não tem site, monte a demonstração gratuita primeiro e depois contrate o bot — ele já nasce ligado no seu número, sem cobrança duplicada no plano.',
  ],
  [
    'Preciso confirmar meu e-mail para pedir?',
    'Sim. A confirmação do e-mail protege sua conta e garante que você receba os avisos do pedido. Se ainda não confirmou, reenvie o link em Minha conta, no painel.',
  ],
];

export default function HelpPage() {
  function handleNia() {
    if (!openNiaChat()) {
      window.location.href = getWhatsAppLink('geral');
    }
  }

  return (
    <StoreShell activeNav="ajuda">
      <Seo
        title="Ajuda | Nextia"
        description="Fale com a Nia, acompanhe seu pedido, monte sua demonstração gratuita e tire dúvidas sobre pagamento, entrega e troca."
        path="/ajuda"
      />

      {/* Nia em destaque — full-bleed */}
      <section className="w-full bg-gradient-to-br from-[#3b0a8f] via-[#6d28d9] to-[#b5179e] text-white">
        <div className="flex w-full flex-col items-start gap-5 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:px-10 lg:py-14">
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white/15 text-4xl font-black" aria-hidden="true">
            N
          </span>
          <div className="flex-1">
            <h1 className="text-3xl font-black leading-tight sm:text-4xl">Oi! Sou a Nia. Como posso ajudar?</h1>
            <p className="mt-2 max-w-2xl text-lg leading-8 text-white/85">
              Posso montar sua demonstração gratuita, explicar preços e prazos e te guiar pela loja. Se preferir uma pessoa de verdade, o suporte humano está logo abaixo.
            </p>
          </div>
          <button
            type="button"
            onClick={handleNia}
            className="inline-flex min-h-14 items-center gap-2 rounded-full bg-white px-6 text-lg font-black text-[#6d28d9] shadow-lg transition hover:bg-violet-50"
          >
            <MessageCircle className="h-6 w-6" aria-hidden="true" /> Conversar com a Nia
          </button>
        </div>
      </section>

      <section className="w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-12" aria-label="Atalhos de ajuda">
        <h2 className="text-3xl font-black text-[#1D0B3D]">O que você precisa?</h2>
        <div className="mt-6 grid w-full gap-4 md:grid-cols-3 md:gap-6">
          {SHORTCUTS.map((shortcut) => {
            const Icon = shortcut.icon;
            return (
              <Link
                key={shortcut.title}
                to={shortcut.to}
                className="flex h-full flex-col rounded-3xl border border-violet-100 bg-white p-6 shadow-[0_10px_30px_rgba(43,16,85,0.06)] transition hover:border-violet-300"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="mt-4 text-xl font-black leading-snug text-[#1D0B3D]">{shortcut.title}</span>
                <span className="mt-1.5 text-base leading-6 text-slate-600">{shortcut.text}</span>
              </Link>
            );
          })}
        </div>

        <a
          href={getWhatsAppLink('geral')}
          target="_blank"
          rel="noreferrer"
          className="mt-6 flex w-full flex-wrap items-center gap-4 rounded-3xl bg-emerald-600 p-6 text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700"
        >
          <MessageCircle className="h-10 w-10 shrink-0" aria-hidden="true" />
          <span className="min-w-48 flex-1">
            <span className="block text-2xl font-black">Prefere WhatsApp?</span>
            <span className="block text-base font-semibold text-white/85">Chame a Nextia no (14) 99640-5496 e fale com uma pessoa de verdade.</span>
          </span>
          <span className="rounded-full bg-white px-5 py-2.5 text-base font-black text-emerald-700">Chamar agora</span>
        </a>
      </section>

      <section className="w-full bg-white px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label="Perguntas frequentes">
        <h2 className="text-3xl font-black text-[#1D0B3D]">Perguntas frequentes</h2>
        <div className="mt-6 w-full space-y-3">
          {FAQS.map(([question, answer]) => (
            <details key={question} className="group w-full rounded-3xl border border-violet-100 bg-[#FBF9FF] px-5 py-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-lg font-black text-[#2A1454] [&::-webkit-details-marker]:hidden">
                {question}
                <ChevronDown className="ml-auto h-5 w-5 shrink-0 transition group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-2 max-w-3xl text-base leading-7 text-slate-700">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </StoreShell>
  );
}
