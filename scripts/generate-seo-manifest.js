// Gera/atualiza public/seo-manifest.json (consumido por server.js + seo-routing.js).
//
// NOTA (loja, 20/12/2026): este checkout não continha o gerador original.
// Este script é aditivo e seguro: lê o manifesto existente (se houver), faz
// upsert das entradas da loja (/, /loja, /ajuda) sem remover nenhuma outra
// entrada, e grava de volta. No repositório completo, reconciliar com o
// gerador original mantendo estas três entradas.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(root, 'public', 'seo-manifest.json');

const storeEntries = [
  {
    path: '/',
    title: 'Nextia — Loja de serviços prontos para o seu negócio',
    description:
      'Site de salão que agenda sozinho por R$ 49/mês + R$ 197 de ativação, com teste grátis de 7 dias. Sites, Google Meu Negócio, logo, cartões, uniformes e suporte técnico em um só lugar.',
    image: '/loja/hero.jpg',
    changefreq: 'weekly',
    priority: '1.0',
  },
  {
    path: '/loja',
    title: 'Loja Nextia — serviços prontos para o seu negócio',
    description:
      'Site que agenda sozinho, Google Meu Negócio, logo, cartões, uniformes e suporte técnico. Ative em minutos, com teste grátis de 7 dias nos serviços digitais.',
    image: '/loja/hero.jpg',
    changefreq: 'weekly',
    priority: '0.9',
  },
  {
    path: '/ajuda',
    title: 'Ajuda | Nextia',
    description:
      'Fale com a Nia, acompanhe seu pedido e tire dúvidas sobre teste grátis, pagamento, entrega e troca.',
    changefreq: 'monthly',
    priority: '0.5',
  },
];

function normalizePath(value) {
  const raw = String(value || '/').split('?')[0].split('#')[0] || '/';
  const normalized = `/${raw.replace(/^\/+|\/+$/g, '')}`;
  return normalized === '/' ? '/' : normalized.toLowerCase();
}

let manifest = { entries: [], redirects: [] };
if (existsSync(manifestPath)) {
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (parsed && Array.isArray(parsed.entries)) manifest = parsed;
  } catch {
    console.warn('[seo] seo-manifest.json existente ilegível; gerando novo manifesto.');
  }
}

const byPath = new Map(manifest.entries.map((entry) => [normalizePath(entry.path), entry]));
for (const entry of storeEntries) {
  byPath.set(normalizePath(entry.path), { ...byPath.get(normalizePath(entry.path)), ...entry });
}
manifest.entries = [...byPath.values()].sort((a, b) => normalizePath(a.path).localeCompare(normalizePath(b.path), 'pt-BR'));
if (!Array.isArray(manifest.redirects)) manifest.redirects = [];
// Alias histórico do case CarolSol (links antigos apontavam /cases/carolsol).
if (!manifest.redirects.some((r) => normalizePath(r.from) === '/cases/carolsol')) {
  manifest.redirects.push({ from: '/cases/carolsol', to: '/portfolio/carolsol', status: 301 });
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`[seo] Manifesto atualizado: ${manifest.entries.length} entradas (loja: /, /loja, /ajuda).`);
