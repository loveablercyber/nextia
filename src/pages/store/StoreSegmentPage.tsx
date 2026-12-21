import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Gift, ShieldCheck, Zap } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import TemplateGallery from '../../components/store/TemplateGallery';
import { formatBRL } from '../../data/storeCatalog';
import { usePlansDetail, useStoreSegments } from '../../hooks/useStoreProducts';

// Categoria do segmento (/loja/segmentos/:slug): os modelos do segmento com
// prévia real, o preço do plano e o teste de 7 dias já com o modelo
// pré-selecionado (TemplateGallery → beginTemplateDemo → /loja/testar).
export default function StoreSegmentPage() {
  const { slug = '' } = useParams();
  const { segments } = useStoreSegments();
  const { detail: plansDetail } = usePlansDetail();
  const segment = segments.find((entry) => entry.slug === slug) || segments[0];

  const salonOffer = segment?.offerMonthlyCents
    ? { monthlyCents: segment.offerMonthlyCents, activationCents: segment.offerActivationCents || 0, name: 'Oferta do segmento' }
    : null;
  const pro = plansDetail.columns.find((column) => column.id === 'pro');
  const price = salonOffer || (pro ? { monthlyCents: pro.monthlyCents, activationCents: pro.activationCents, name: pro.name } : null);

  if (!segment) {
    return (
      <StoreShell activeNav="loja">
        <div className="mx-auto w-full max-w-3xl px-4 py-16 text-center">
          <p className="text-lg font-semibold text-slate-600">Carregando segmento…</p>
        </div>
      </StoreShell>
    );
  }

  return (
    <StoreShell activeNav="loja">
      <Seo
        title={`Modelos de site para ${segment.label} | Nextia`}
        description={`Veja os modelos de site para ${segment.label}, teste grátis por 7 dias e ative com agendamento, WhatsApp e painel de gestão.`}
        path={`/loja/segmentos/${segment.slug}`}
      />
      <div className="w-full px-4 py-8 sm:px-6 lg:px-10">
        <Link
          to="/loja"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-violet-200 bg-white px-4 text-base font-bold text-[#4c1d95] transition hover:bg-violet-50"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar para a loja
        </Link>

        <div className="mt-6 rounded-3xl p-6 text-white sm:p-8" style={{ background: `linear-gradient(135deg, ${segment.accentColor || '#7b2ff7'}, #2A1454)` }}>
          <p className="text-sm font-black uppercase tracking-widest text-white/80">Modelos para {segment.label}</p>
          <h1 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">{segment.heroTitle}</h1>
          <p className="mt-3 max-w-2xl text-lg leading-7 text-white/85">{segment.heroSubtitle}</p>
          {price && (
            <p className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-2xl bg-white/15 px-4 py-3 text-lg font-black">
              <Zap className="h-5 w-5" aria-hidden="true" />
              {formatBRL(price.monthlyCents)}/mês + {formatBRL(price.activationCents)} de ativação
              <span className="text-sm font-semibold text-white/80">({price.name})</span>
            </p>
          )}
          <p className="mt-4 flex items-center gap-2 text-base font-semibold text-white/85">
            <Gift className="h-5 w-5" aria-hidden="true" /> Teste qualquer modelo grátis por 7 dias, sem cartão.
          </p>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Outros segmentos">
          {segments.map((entry) => (
            <Link
              key={entry.slug}
              to={`/loja/segmentos/${entry.slug}`}
              aria-current={entry.slug === segment.slug ? 'page' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-base font-bold transition ${
                entry.slug === segment.slug
                  ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25'
                  : 'border border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
              }`}
            >
              {entry.label}
            </Link>
          ))}
        </div>
      </div>

      <section className="w-full bg-white px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label={`Modelos para ${segment.label}`}>
        <TemplateGallery segment={segment} title={`Escolha o modelo do seu site`} />
        <p className="mt-6 flex items-center gap-2 text-base font-semibold text-slate-500">
          <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          A demonstração nasce do modelo escolhido, com os textos do seu segmento — e a ativação mantém o mesmo modelo.
        </p>
      </section>
    </StoreShell>
  );
}
