import { useState } from 'react';
import { Check, MapPin, MessageCircle, Navigation, Phone, Star } from 'lucide-react';
import {
  GOOGLE_CATEGORIES,
  GOOGLE_CHECKLIST,
  GOOGLE_FLOW_STEPS,
  GOOGLE_PREVIEW_NOTE,
  ONE_OFF_BRIEFING_KEY,
  googleProfileSummary,
  type GoogleProfileDraft,
} from '../../data/storeCatalog';

export default function GoogleProfileFlow({ orderHref }: { orderHref: string }) {
  const [draft, setDraft] = useState<GoogleProfileDraft>({
    businessName: '',
    category: GOOGLE_CATEGORIES[0],
    neighborhood: '',
    whatsapp: '',
  });

  function updateDraft(patch: Partial<GoogleProfileDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function orderProfile() {
    try {
      window.sessionStorage.setItem(ONE_OFF_BRIEFING_KEY, googleProfileSummary(draft));
    } catch {
      // sem sessionStorage: o pedido segue sem o resumo (a equipe pede de novo)
    }
    window.location.href = orderHref;
  }

  const previewName = draft.businessName.trim() || 'Seu Negócio';
  const previewPlace = draft.neighborhood.trim() || 'Seu bairro';

  return (
    <section id="fluxo-google" className="mt-8 scroll-mt-6" aria-label="Ativar meu perfil no Google">
      <h2 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
        <MapPin className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> Ativar meu perfil no Google
      </h2>
      <p className="mt-2 text-lg leading-7 text-slate-700">
        Este serviço não tem demonstração de site — ele tem prévia do seu cartão no Google: preencha rapidinho e veja como seu negócio
        vai aparecer para quem procura <strong>"perto de mim"</strong>, sem pagar nada.
      </p>

      <ol className="mt-4 space-y-2.5 text-lg leading-7 text-slate-700">
        {GOOGLE_FLOW_STEPS.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7b2ff7] text-base font-black text-white">{index + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-5">
        <h3 className="text-xl font-black text-slate-800">O que a Nextia faz por você</h3>
        <ul className="mt-3 space-y-2 text-lg leading-7 text-slate-700">
          {GOOGLE_CHECKLIST.map((entry) => (
            <li key={entry} className="flex gap-2">
              <Check className="mt-1 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> {entry}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-violet-200 bg-[#FBF9FF] p-5">
          <h3 className="text-xl font-black text-[#1D0B3D]">Conte sobre o seu negócio</h3>

          <label className="mt-4 block">
            <span className="text-base font-black text-[#2A1454]">Nome do negócio</span>
            <input
              type="text"
              value={draft.businessName}
              onChange={(event) => updateDraft({ businessName: event.target.value })}
              placeholder="Ex.: Studio Bella"
              maxLength={50}
              className="mt-1.5 min-h-14 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-[#7b2ff7]"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-base font-black text-[#2A1454]">Categoria</span>
            <select
              value={draft.category}
              onChange={(event) => updateDraft({ category: event.target.value })}
              className="mt-1.5 min-h-14 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-[#7b2ff7]"
            >
              {GOOGLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label className="mt-4 block">
            <span className="text-base font-black text-[#2A1454]">Bairro e cidade</span>
            <input
              type="text"
              value={draft.neighborhood}
              onChange={(event) => updateDraft({ neighborhood: event.target.value })}
              placeholder="Ex.: Centro, Bauru"
              maxLength={50}
              className="mt-1.5 min-h-14 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-[#7b2ff7]"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-base font-black text-[#2A1454]">WhatsApp do negócio</span>
            <input
              type="tel"
              value={draft.whatsapp}
              onChange={(event) => updateDraft({ whatsapp: event.target.value })}
              placeholder="Ex.: (14) 99999-0000"
              maxLength={20}
              className="mt-1.5 min-h-14 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-[#7b2ff7]"
            />
          </label>

          <button
            type="button"
            onClick={orderProfile}
            className="mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
          >
            <MapPin className="h-5 w-5" aria-hidden="true" /> Ativar meu perfil por R$ 149,90
          </button>
          <p className="mt-3 text-base leading-6 text-slate-600">{GOOGLE_PREVIEW_NOTE}</p>
        </div>

        <div aria-label="Prévia do cartão no Google">
          <h3 className="text-xl font-black text-[#1D0B3D]">Prévia: como aparece no Google</h3>
          <div className="mt-3 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg">
            <div className="flex h-36 items-end bg-gradient-to-br from-violet-500 via-fuchsia-500 to-pink-500 p-4">
              <span className="rounded-full bg-white/90 px-3 py-1 text-sm font-black text-[#4c1d95]">Foto do seu negócio aqui</span>
            </div>
            <div className="p-5">
              <p className="text-2xl font-black leading-tight text-slate-900">{previewName}</p>
              <p className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-slate-600">
                <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" />
                Novo no Google · seja o primeiro a avaliar
              </p>
              <p className="mt-1 text-base font-semibold text-slate-600">
                {draft.category} · {previewPlace}
              </p>
              <p className="mt-1 text-base font-semibold text-emerald-700">Aberto agora · fecha às 19h</p>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center text-sm font-black text-[#2563EB]">
                <span className="flex flex-col items-center gap-1 rounded-2xl bg-blue-50 px-2 py-3">
                  <Phone className="h-6 w-6" aria-hidden="true" /> Ligar
                </span>
                <span className="flex flex-col items-center gap-1 rounded-2xl bg-emerald-50 px-2 py-3 text-emerald-700">
                  <MessageCircle className="h-6 w-6" aria-hidden="true" /> WhatsApp
                </span>
                <span className="flex flex-col items-center gap-1 rounded-2xl bg-blue-50 px-2 py-3">
                  <Navigation className="h-6 w-6" aria-hidden="true" /> Rota
                </span>
                <span className="flex flex-col items-center gap-1 rounded-2xl bg-amber-50 px-2 py-3 text-amber-700">
                  <Star className="h-6 w-6" aria-hidden="true" /> Avaliar
                </span>
              </div>
              <p className="mt-4 text-base leading-6 text-slate-600">
                Serviços, preços, fotos e horários aparecem aqui embaixo para quem procura {draft.category.toLowerCase()} em {previewPlace}.
              </p>
            </div>
          </div>
          <p className="mt-3 text-base leading-6 text-slate-600">
            A prévia muda enquanto você digita. Depois do pagamento, a equipe Nextia cria o perfil de verdade e te entrega o link de
            avaliação para pedir estrelas.
          </p>
        </div>
      </div>
    </section>
  );
}
