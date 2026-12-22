import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock3, Loader2 } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import PreviewSite, { type AcquisitionPreview, type PreviewPage } from './PreviewSite';
import PublicSiteActions, { emitSiteEvent } from './PublicSiteActions';

type PublicSite = AcquisitionPreview & {
  lifecycle_status?: string;
  suspended?: boolean;
  subdomain?: string | null;
  publicUrl?: string | null;
  blogPosts?: Array<{ id: string; slug: string; title: string; excerpt?: string; body: string }>;
  customPages?: Array<{ id: string; slug: string; title: string; body: string }>;
};

const PLATFORM_HOSTS = new Set(['nextia.dev.br', 'www.nextia.dev.br', 'teste.nextia.dev.br', 'localhost', '127.0.0.1']);

export default function PublicDemoPage() {
  const { shareKey: routeShareKey = '' } = useParams();
  const [preview, setPreview] = useState<PublicSite | null>(null);
  const [page, setPage] = useState<PreviewPage>('inicio');
  const [mobile, setMobile] = useState(() => window.innerWidth < 640);
  const [error, setError] = useState('');
  const visitedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let shareKey = routeShareKey;
        if (!shareKey && !PLATFORM_HOSTS.has(window.location.hostname)) {
          const hostResponse = await fetch(
            `/api/store/public/by-host?host=${encodeURIComponent(window.location.hostname)}`,
            { cache: 'no-store' },
          );
          const hostData = await hostResponse.json().catch(() => ({}));
          if (!hostResponse.ok || !hostData.publicKey) throw new Error('Site não encontrado neste endereço.');
          shareKey = hostData.publicKey;
        }
        const response = await fetch(`/api/public/sites/${encodeURIComponent(shareKey)}`, { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Site indisponível.');
        if (cancelled) return;
        const site = (data.site || data.preview) as PublicSite;
        setPreview(site);
        if (!visitedRef.current && site.public_key) {
          visitedRef.current = true;
          emitSiteEvent(site.public_key, 'visita');
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Site indisponível.');
      }
    })();
    return () => { cancelled = true; };
  }, [routeShareKey]);

  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (error) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-5 text-white">
        <Seo title="Site indisponível" description="Este site não está disponível." noindex />
        <div className="max-w-lg text-center">
          <h1 className="text-3xl font-black">Site indisponível</h1>
          <p className="mt-3 text-lg text-slate-200">{error}</p>
          <Link to="/crie-seu-site" className="mt-6 inline-flex rounded-xl bg-blue-600 px-5 py-3 text-base font-bold">Criar uma nova prévia</Link>
        </div>
      </main>
    );
  }
  if (!preview) {
    return <main className="grid min-h-screen place-items-center bg-slate-950 text-white"><Loader2 className="h-8 w-8 animate-spin" /></main>;
  }

  const isActive = preview.lifecycle_status === 'active';
  const isSuspended = preview.suspended || preview.lifecycle_status === 'suspended';
  const modules = new Map((preview.modules || []).map((module) => [module.code, module.enabled]));
  const bookingEnabled = Boolean(modules.get('booking'));
  const contactEnabled = Boolean(modules.get('contact-form'));
  const whatsappEnabled = Boolean(modules.get('whatsapp'));
  const publicKey = preview.public_key || routeShareKey;
  const content = (preview.content || {}) as { whatsapp?: string };

  if (isSuspended) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-5 text-white">
        <Seo title={`${preview.business_name} | Temporariamente fora do ar`} description="Site temporariamente suspenso." noindex />
        <div className="max-w-lg text-center">
          <h1 className="text-3xl font-black">{preview.business_name}</h1>
          <p className="mt-3 text-lg text-slate-200">Este site está temporariamente fora do ar. Volte em breve.</p>
        </div>
      </main>
    );
  }

  const realFocus = isActive && (page === 'agendamento' || page === 'contato') ? page : null;

  return (
    <main className="min-h-screen bg-slate-100">
      <Seo
        title={isActive ? preview.business_name : `${preview.business_name} | Demonstração`}
        description={isActive ? `Site oficial de ${preview.business_name}.` : 'Demonstração temporária de site criada na Nextia.'}
        noindex={!isActive}
      />
      {!isActive && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 px-5 py-3 text-white">
          <Link to="/" className="text-lg font-black">Nextia</Link>
          <span className="flex items-center gap-2 text-base text-slate-200">
            <Clock3 className="h-5 w-5" />
            Demonstração ativa até {preview.expires_at ? new Date(preview.expires_at).toLocaleDateString('pt-BR') : '7 dias'}
          </span>
          <Link to="/painel/demonstracao" className="rounded-lg bg-blue-600 px-4 py-2 text-base font-bold">Gerenciar no painel</Link>
        </div>
      )}
      {realFocus ? (
        <div>
          <div className="mx-auto w-full max-w-5xl px-4 pt-6">
            <button
              type="button"
              onClick={() => setPage('inicio')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-base font-bold text-white"
            >
              <ArrowLeft className="h-5 w-5" /> Voltar ao site
            </button>
          </div>
          <PublicSiteActions
            publicKey={publicKey}
            businessName={preview.business_name}
            bookingEnabled={bookingEnabled}
            contactEnabled={contactEnabled}
            whatsapp={whatsappEnabled ? content.whatsapp : undefined}
            focus={realFocus}
          />
        </div>
      ) : (
        <>
          <PreviewSite preview={preview} page={page} onPage={setPage} device={mobile ? 'mobile' : 'desktop'} />
          {isActive && (
            <PublicSiteActions
              publicKey={publicKey}
              businessName={preview.business_name}
              bookingEnabled={bookingEnabled}
              contactEnabled={contactEnabled}
              whatsapp={whatsappEnabled ? content.whatsapp : undefined}
              blogPosts={preview.blogPosts || []}
              customPages={preview.customPages || []}
            />
          )}
        </>
      )}
    </main>
  );
}
