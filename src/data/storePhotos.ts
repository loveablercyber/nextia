// Fotos da loja: servidas pelo servidor em /loja/*.jpg e /loja/itens/*.jpg
// (bytes embutidos em store-photos-data.js, porque o push do GitHub aceita
// apenas texto). Cada item da loja tem foto própria em /loja/itens/<slug>.jpg
// — os 24 modelos Premium usam a prévia real extraída da CDN pública do
// fabricante em 22/12/2026; nenhum item compartilha foto com outro item.
export function storePhoto(url?: string | null): string {
  if (!url) return '/loja/premium.jpg';
  return url;
}
