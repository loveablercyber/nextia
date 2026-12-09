import { createHash, randomBytes } from 'node:crypto';

export function isNotesApiPath(pathname) {
  return pathname === '/api/notes' || pathname.startsWith('/api/notes/') || pathname.startsWith('/api/public/notes/') || pathname.startsWith('/notas/compartilhada/');
}

let notesSchemaReady;

export function resetNotesSchemaCache() {
  notesSchemaReady = undefined;
}

export async function ensureNotesSchema(client) {
  if (notesSchemaReady) return notesSchemaReady;
  notesSchemaReady = (async () => {
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS public.notes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', tags TEXT[] NOT NULL DEFAULT '{}',
          archived BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS notes_user_updated_idx ON public.notes(user_id, updated_at DESC);
        CREATE INDEX IF NOT EXISTS notes_tags_idx ON public.notes USING GIN(tags);
        CREATE TABLE IF NOT EXISTS public.note_categories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS note_categories_user_name_idx ON public.note_categories(user_id, lower(name));
        ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.note_categories(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS notes_category_idx ON public.notes(category_id) WHERE category_id IS NOT NULL;
        CREATE TABLE IF NOT EXISTS public.note_shares (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(), note_id UUID NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS note_shares_note_id_idx ON public.note_shares(note_id);
      `);
    } catch (error) {
      notesSchemaReady = undefined;
      throw error;
    }
  })();
  return notesSchemaReady;
}

const cleanTags = (tags) => [...new Set((Array.isArray(tags) ? tags : []).map((tag) => String(tag).trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 50)).filter(Boolean))].slice(0, 30);
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const validUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const cleanCategoryName = (value) => String(value ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80);

async function resolveCategoryId(client, userId, value) {
  if (value === undefined) return { categoryId: undefined };
  if (value === null || value === '') return { categoryId: null };
  if (!validUuid(String(value))) return { error: 'Categoria inválida.' };
  const found = (await client.query('SELECT id FROM public.note_categories WHERE id=$1 AND user_id=$2', [value, userId])).rows[0];
  return found ? { categoryId: found.id } : { error: 'Categoria não encontrada.' };
}

export async function handleNotesApi(req, res, url, { dbClient, getSessionProfile, json, readJson }) {
  const client = dbClient();
  await client.connect();
  try {
    await ensureNotesSchema(client);
    const publicPageMatch = url.pathname.match(/^\/notas\/compartilhada\/([a-f0-9]{64})$/i);
    if (publicPageMatch && req.method === 'GET') {
      const token = publicPageMatch[1];
      const share = (await client.query(`SELECT n.title,n.content,n.updated_at,c.name AS category_name,s.expires_at FROM public.note_shares s JOIN public.notes n ON n.id=s.note_id LEFT JOIN public.note_categories c ON c.id=n.category_id WHERE s.token_hash=$1 AND (s.expires_at IS NULL OR s.expires_at>NOW())`, [hashToken(token)])).rows[0];
      if (!share) return res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end('<h1>Nota não encontrada ou link expirado.</h1>');
      const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(share.title || 'Nota compartilhada')}</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:3rem auto;padding:0 1.5rem;line-height:1.6}pre{white-space:pre-wrap;word-break:break-word}footer{margin-top:2rem;font-size:.9rem;color:#666}</style></head><body><article><h1>${escapeHtml(share.title || 'Sem título')}</h1><div>${escapeHtml(share.content).replace(/\n/g,'<br>')}</div><footer>Atualizada em ${new Date(share.updated_at).toLocaleString('pt-BR')}${share.expires_at ? ` · Expira em ${new Date(share.expires_at).toLocaleString('pt-BR')}` : ''}</footer></article></body></html>`;
      return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    }
    const publicMatch = url.pathname.match(/^\/api\/public\/notes\/([a-f0-9]{64})$/i);
    if (publicMatch && req.method === 'GET') {
      const share = (await client.query(`SELECT n.title,n.content,n.tags,n.updated_at,c.name AS category_name,s.expires_at FROM public.note_shares s JOIN public.notes n ON n.id=s.note_id LEFT JOIN public.note_categories c ON c.id=n.category_id WHERE s.token_hash=$1 AND (s.expires_at IS NULL OR s.expires_at>NOW())`, [hashToken(publicMatch[1])])).rows[0];
      return share ? json(res, 200, { note: share }) : json(res, 404, { error: 'Link não encontrado ou expirado.' });
    }
    const profile = await getSessionProfile(req, client);
    if (!profile) return json(res, 401, { error: 'Autenticação necessária.' });
    if (url.pathname === '/api/notes' && req.method === 'GET') {
      const search = String(url.searchParams.get('q') || '').trim().slice(0, 200);
      const tag = String(url.searchParams.get('tag') || '').trim().slice(0, 50);
      const archived = url.searchParams.get('archived') === 'true';
      const categoryParam = String(url.searchParams.get('categoryId') || '').trim();
      if (categoryParam && categoryParam !== 'none' && !validUuid(categoryParam)) return json(res, 400, { error: 'Categoria inválida.' });
      const categoryFilter = categoryParam || 'all';
      const result = await client.query(`SELECT n.*, c.name AS category_name, COALESCE(json_agg(json_build_object('id',s.id,'expiresAt',s.expires_at)) FILTER (WHERE s.id IS NOT NULL AND (s.expires_at IS NULL OR s.expires_at>NOW())), '[]') AS shares FROM public.notes n LEFT JOIN public.note_shares s ON s.note_id=n.id LEFT JOIN public.note_categories c ON c.id=n.category_id WHERE n.user_id=$1 AND n.archived=$2 AND ($3='' OR n.title ILIKE '%'||$3||'%' OR n.content ILIKE '%'||$3||'%' OR EXISTS (SELECT 1 FROM unnest(n.tags) t WHERE t ILIKE '%'||$3||'%')) AND ($4='' OR $4=ANY(n.tags)) AND ($5='all' OR ($5='none' AND n.category_id IS NULL) OR n.category_id::text=$5) GROUP BY n.id, c.name ORDER BY n.updated_at DESC LIMIT 200`, [profile.id, archived, search, tag, categoryFilter]);
      return json(res, 200, { notes: result.rows });
    }
    if (url.pathname === '/api/notes' && req.method === 'POST') {
      const body = await readJson(req);
      if (typeof body.content !== 'string' || body.content.length > 500000) return json(res, 400, { error: 'O conteúdo é obrigatório e deve ter até 500.000 caracteres.' });
      const resolved = await resolveCategoryId(client, profile.id, body.categoryId ?? body.category_id);
      if (resolved.error) return json(res, 400, { error: resolved.error });
      const result = await client.query('INSERT INTO public.notes(user_id,title,content,tags,category_id) VALUES($1,$2,$3,$4,$5) RETURNING *', [profile.id, String(body.title || '').trim().slice(0, 200), body.content, cleanTags(body.tags), resolved.categoryId ?? null]);
      const note = result.rows[0];
      if (note.category_id) {
        const cat = (await client.query('SELECT name FROM public.note_categories WHERE id=$1 AND user_id=$2', [note.category_id, profile.id])).rows[0];
        if (cat) note.category_name = cat.name;
      } else {
        note.category_name = null;
      }
      return json(res, 201, { note });
    }

    if (url.pathname === '/api/notes/categories' && req.method === 'GET') {
      const result = await client.query(`SELECT c.id,c.name,c.created_at,c.updated_at,COUNT(n.id) FILTER (WHERE NOT n.archived)::int AS note_count,COUNT(n.id) FILTER (WHERE n.archived)::int AS archived_count FROM public.note_categories c LEFT JOIN public.notes n ON n.category_id=c.id AND n.user_id=c.user_id WHERE c.user_id=$1 GROUP BY c.id ORDER BY c.name ASC`, [profile.id]);
      return json(res, 200, { categories: result.rows });
    }
    if (url.pathname === '/api/notes/categories' && req.method === 'POST') {
      const body = await readJson(req);
      const name = cleanCategoryName(body.name);
      if (!name) return json(res, 400, { error: 'O nome da categoria é obrigatório.' });
      try {
        const result = await client.query('INSERT INTO public.note_categories(user_id,name) VALUES($1,$2) RETURNING *', [profile.id, name]);
        return json(res, 201, { category: { ...result.rows[0], note_count: 0, archived_count: 0 } });
      } catch (err) {
        if (err && err.code === '23505') return json(res, 409, { error: 'Já existe uma categoria com esse nome.' });
        throw err;
      }
    }
    const categoryMatch = url.pathname.match(/^\/api\/notes\/categories\/([0-9a-f-]{36})$/i);
    if (categoryMatch) {
      const categoryId = categoryMatch[1];
      if (!validUuid(categoryId)) return json(res, 404, { error: 'Categoria não encontrada.' });
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJson(req);
        const name = cleanCategoryName(body.name);
        if (!name) return json(res, 400, { error: 'O nome da categoria é obrigatório.' });
        try {
          const result = await client.query('UPDATE public.note_categories SET name=$3,updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *', [categoryId, profile.id, name]);
          if (!result.rows[0]) return json(res, 404, { error: 'Categoria não encontrada.' });
          return json(res, 200, { category: result.rows[0] });
        } catch (err) {
          if (err && err.code === '23505') return json(res, 409, { error: 'Já existe uma categoria com esse nome.' });
          throw err;
        }
      }
      if (req.method === 'DELETE') {
        const result = await client.query('DELETE FROM public.note_categories WHERE id=$1 AND user_id=$2', [categoryId, profile.id]);
        if (!result.rowCount) return json(res, 404, { error: 'Categoria não encontrada.' });
        return json(res, 200, { deleted: true });
      }
      return json(res, 405, { error: 'Método não permitido.' });
    }
    if (url.pathname === '/api/notes/categories') return json(res, 405, { error: 'Método não permitido.' });

    const match = url.pathname.match(/^\/api\/notes\/([0-9a-f-]{36})(?:\/(share))?$/i);
    if (!match || !validUuid(match[1])) return json(res, 404, { error: 'Rota de notas não encontrada.' });
    const [, id, action] = match;
    const owned = (await client.query('SELECT n.*, c.name AS category_name FROM public.notes n LEFT JOIN public.note_categories c ON c.id=n.category_id WHERE n.id=$1 AND n.user_id=$2', [id, profile.id])).rows[0];
    if (!owned) return json(res, 404, { error: 'Nota não encontrada.' });
    if (action === 'share' && req.method === 'POST') {
      const body = await readJson(req);
      if (body.revoke === true) {
        await client.query('DELETE FROM public.note_shares WHERE note_id=$1', [id]);
        return json(res, 200, { revoked: true });
      }
      let expiresAt = null;
      if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== '') {
        const date = new Date(body.expiresAt);
        if (Number.isNaN(date.getTime()) || date <= new Date()) return json(res, 400, { error: 'A expiração deve ser uma data futura válida.' });
        expiresAt = date.toISOString();
      }
      const token = randomBytes(32).toString('hex');
      await client.query('DELETE FROM public.note_shares WHERE note_id=$1', [id]);
      await client.query('INSERT INTO public.note_shares(note_id,token_hash,expires_at) VALUES($1,$2,$3)', [id, hashToken(token), expiresAt]);
      return json(res, 201, { url: `${url.origin}/notas/compartilhada/${token}`, expiresAt });
    }
    if (action) return json(res, 405, { error: 'Método não permitido.' });
    if (req.method === 'GET') return json(res, 200, { note: owned });
    if (req.method === 'PATCH' || req.method === 'PUT') {
      const body = await readJson(req);
      const title = body.title === undefined ? owned.title : String(body.title).trim().slice(0, 200);
      const content = body.content === undefined ? owned.content : body.content;
      if (typeof content !== 'string' || content.length > 500000) return json(res, 400, { error: 'O conteúdo deve ter até 500.000 caracteres.' });
      const tags = body.tags === undefined ? owned.tags : cleanTags(body.tags);
      const archived = body.archived === undefined ? owned.archived : body.archived === true;
      const hasCategoryPayload = body.categoryId !== undefined || body.category_id !== undefined;
      let categoryId = owned.category_id;
      if (hasCategoryPayload) {
        const resolvedCategory = await resolveCategoryId(client, profile.id, body.categoryId ?? body.category_id);
        if (resolvedCategory.error) return json(res, 400, { error: resolvedCategory.error });
        categoryId = resolvedCategory.categoryId;
      }
      const result = await client.query('UPDATE public.notes SET title=$3,content=$4,tags=$5,archived=$6,category_id=$7,updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *', [id, profile.id, title, content, tags, archived, categoryId]);
      const note = result.rows[0];
      if (note && note.category_id) {
        const cat = (await client.query('SELECT name FROM public.note_categories WHERE id=$1 AND user_id=$2', [note.category_id, profile.id])).rows[0];
        note.category_name = cat ? cat.name : null;
      } else if (note) {
        note.category_name = null;
      }
      return json(res, 200, { note });
    }
    if (req.method === 'DELETE') {
      await client.query('DELETE FROM public.notes WHERE id=$1 AND user_id=$2', [id, profile.id]);
      return json(res, 200, { deleted: true });
    }
    return json(res, 405, { error: 'Método não permitido.' });
  } finally {
    await client.end();
  }
}
