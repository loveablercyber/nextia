import { useEffect, useState } from 'react';
import { plans as localPlans, type Plan } from '../data/plans';

interface ApiPlan { id: string; name?: string; monthly_amount_cents: number; activation_amount_cents: number; }

export function useCommercialPlans() {
  const [plans, setPlans] = useState<Plan[]>(localPlans);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/catalog/plans', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Planos indisponíveis')))
      .then((data: { plans?: ApiPlan[] }) => {
        if (!Array.isArray(data.plans)) return;
        const remoteIds = new Set(data.plans.map((item) => item.id));
        const merged = localPlans.filter((plan) => plan.id === 'custom' || remoteIds.has(plan.id)).map((plan) => {
          const remote = data.plans!.find((item) => item.id === plan.id);
          return remote ? { ...plan, price: remote.monthly_amount_cents / 100, activationFee: remote.activation_amount_cents / 100 } : plan;
        });
        // Planos do catálogo sem equivalente local (ex.: oferta de salões):
        // entram com os preços da API para o checkout resolver o plano.
        const localIds = new Set(localPlans.map((plan) => plan.id));
        for (const remote of data.plans) {
          if (localIds.has(remote.id)) continue;
          merged.push({
            id: remote.id,
            name: remote.name || remote.id,
            subtitle: remote.id === 'salao' ? 'Site de salão com agendamento online' : '',
            price: remote.monthly_amount_cents / 100,
            activationFee: remote.activation_amount_cents / 100,
            color: 'primary',
            highlight: false,
            features: remote.id === 'salao'
              ? ['Site profissional completo', 'Agendamento online', 'Hospedagem e SSL incluídos', 'Botão de WhatsApp']
              : [],
            notIncluded: [],
            requestsPerMonth: 1,
            ctaLabel: 'Assinar',
          });
        }
        setPlans(merged);
      }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return plans;
}
