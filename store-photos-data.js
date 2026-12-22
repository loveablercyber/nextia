// Fotos da loja embutidas — servidas pelo servidor em /loja/*.jpg e /loja/itens/*.jpg
// porque o push do GitHub aceita apenas texto e os binários de public/loja não sobem.
// Inclui as prévias reais dos 24 modelos Premium (extraídas da CDN pública em 22/12/2026)
// e uma foto própria por item da loja (sem repetição entre itens distintos).
import { STORE_PHOTOS_1 } from './store-photos-data-1.js';
import { STORE_PHOTOS_2 } from './store-photos-data-2.js';
import { STORE_PHOTOS_3 } from './store-photos-data-3.js';
import { STORE_PHOTOS_4 } from './store-photos-data-4.js';
import { STORE_PHOTOS_5 } from './store-photos-data-5.js';

export const STORE_PHOTOS = { ...STORE_PHOTOS_1, ...STORE_PHOTOS_2, ...STORE_PHOTOS_3, ...STORE_PHOTOS_4, ...STORE_PHOTOS_5 };
