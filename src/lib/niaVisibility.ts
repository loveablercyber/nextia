// Onde a Nia (assistente da Nextia) pode aparecer — decisão do Antonio
// 22/12: a Nia é só da loja Nextia. Ela NÃO aparece nos sites
// demonstrativos nem nos sites dos clientes: prévia de modelo, demonstração
// de 7 dias, demo pública, loja virtual do cliente e subdomínios de cliente
// ficam sem a bolha (que ainda cobria botões do agendamento/resumo).

const NEXTIA_HOSTS = ['nextia.dev.br', 'www.nextia.dev.br', 'teste.nextia.dev.br', 'localhost', '127.0.0.1'];

/** Rotas que representam o site do cliente (prévia/demo/site publicado). */
export function isClientSiteRoute(pathname: string, hostname?: string): boolean {
  // Subdomínio/domínio de cliente: a raiz já é o site dele.
  if (hostname && !NEXTIA_HOSTS.includes(hostname)) return true;
  if (pathname === '/loja/testar') return true; // demonstração de 7 dias
  if (pathname.startsWith('/loja/modelos/')) return true; // prévia viva do modelo
  if (pathname.startsWith('/demonstracao/')) return true; // demo pública do cliente
  if (pathname.startsWith('/demo/')) return true; // demo legada de modelo
  if (pathname.startsWith('/modelos/')) return true; // detalhe/prévia legada de modelo
  if (pathname.startsWith('/bio/')) return true; // página Bio do cliente
  // Loja virtual do cliente (a vitrine /loja-virtual da Nextia mantém a Nia).
  if (pathname.startsWith('/loja-virtual/')) return true;
  return false;
}
