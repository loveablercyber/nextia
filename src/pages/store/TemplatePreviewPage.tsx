import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Zap } from 'lucide-react';
import SiteRenderer from '../../components/store/SiteRenderer';
import { findFallbackSegment, type StoreTemplate } from '../../data/storeCatalog';
import { beginTemplateDemo, fetchTemplate, fetchTemplates, saveChosenTemplate, storeDemoHref } from '../../hooks/useStoreProducts';

// Rota a registrar na integração (App.tsx é de outra frente):
//   <Route path="/loja/modelos/:slug" element={<TemplatePreviewPage />} />
// Import: const TemplatePreviewPage = lazy(() => import('./pages/store/TemplatePreviewPage'));

export default function TemplatePreviewPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [template, setTemplate] = useState<StoreTemplate | null>(null);
  const [siblings, setSiblings] = useState<StoreTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    fetchTemplate(slug, controller.signal)
      .then(async (result) => {
        if (!result.template) {
          setNotFound(true);
          return;
        }
        setTemplate(result.template);
        document.title = `${result.template.name} — prévia do modelo | Nextia`;
        const siblingsResult = await fetchTemplates(result.template.segmentSlug, controller.signal);
        setSiblings(siblingsResult.templates);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [slug]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FBF9FF]" aria-label="Carregando prévia">
        <Loader2 className="h-10 w-10 animate-spin text-[#7b2ff7]" aria-hidden="true" />
      </main>
    );
  }

  if (notFound || !template) {
    return (
      <main className="min-h-screen bg-[#FBF9FF] px-4 py-16 text-center">
        <h1 className="text-3xl font-black text-[#1D0B3D]">Este modelo não está disponível</h1>
        <p className="mx-auto mt-3 max-w-md text-lg leading-7 text-slate-600">Ele pode ter saído do catálogo. Veja os modelos disponíveis na loja:</p>
        <Link to="/loja" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
          Voltar para a loja
        </Link>
      </main>
    );
  }

  const segment = findFallbackSegment(template.segmentSlug) || null;

  function handleContract() {
    if (!template) return;
    saveChosenTemplate(template);
    if (['saloes', 'barbearia', 'unhas-design'].includes(template.segmentSlug)) {
      // Oferta de salões: contratação pelo fluxo interno da loja
      // (demonstração com este modelo → checkout interno).
      navigate(storeDemoHref({ segmentSlug: template.segmentSlug, templateSlug: template.slug, planId: 'salao', mode: 'contratar' }));
      return;
    }
    navigate(`/checkout?service=sites-prontos&plan=pro&template=${encodeURIComponent(template.slug)}`);
  }

  return (
    <main className="min-h-screen bg-[#FBF9FF]">
      {/* Barra superior da prévia */}
      <div className="sticky top-0 z-40 w-full border-b border-violet-100 bg-white/95 backdrop-blur">
        <div className="flex w-full flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:px-10">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-violet-200 px-4 text-base font-bold text-[#4c1d95] transition hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-black text-[#1D0B3D]">{template.name}</p>
            <p className="text-sm font-semibold text-slate-500">Prévia do modelo{segment ? ` · ${segment.label}` : ''}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate(beginTemplateDemo(template))}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            Testar grátis 7 dias
          </button>
          <button
            type="button"
            onClick={handleContract}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white shadow-md shadow-violet-600/25 transition hover:bg-[#6825d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
          >
            <Zap className="h-5 w-5" aria-hidden="true" /> Contratar
          </button>
        </div>

        {/* Alternar entre modelos do mesmo segmento sem sair da prévia */}
        {siblings.length > 1 && (
          <div className="flex w-full gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-10" role="tablist" aria-label="Outros modelos deste segmento">
            {siblings.map((sibling) => (
              <button
                key={sibling.slug}
                type="button"
                role="tab"
                aria-selected={sibling.slug === template.slug}
                onClick={() => navigate(`/loja/modelos/${sibling.slug}`, { replace: true })}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                  sibling.slug === template.slug ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
                }`}
              >
                <span className="h-4 w-4 rounded-full border border-white/50" style={{ backgroundColor: sibling.palette.primary }} aria-hidden="true" />
                {sibling.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Site renderizado em tela cheia */}
      <div className="w-full">
        <SiteRenderer template={template} segment={segment} interactive />
      </div>

      {/* Rodapé da prévia */}
      <div className="w-full bg-[#2A1454] px-4 py-8 text-center text-white sm:px-6">
        <p className="text-2xl font-black">Gostou deste modelo?</p>
        <p className="mx-auto mt-2 max-w-xl text-base leading-6 text-white/80">
          Teste grátis por 7 dias com o nome do seu negócio — a demonstração já nasce com este modelo, cores e estrutura.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate(beginTemplateDemo(template))}
            className="inline-flex min-h-12 items-center rounded-full bg-emerald-600 px-6 text-lg font-black text-white transition hover:bg-emerald-700"
          >
            Testar grátis 7 dias
          </button>
          <button
            type="button"
            onClick={handleContract}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]"
          >
            <Zap className="h-5 w-5" aria-hidden="true" /> Contratar agora
          </button>
        </div>
      </div>
    </main>
  );
}
