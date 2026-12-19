import { useCallback, useEffect, useState } from 'react';
import { Archive, FilePlus2, FolderPlus, LoaderCircle, Pencil, Search, StickyNote, Trash2 } from 'lucide-react';

type Note = {
  id: string;
  title: string;
  content: string;
  tags: string[];
  archived: boolean;
  updated_at: string;
  category_id?: string | null;
  category_name?: string | null;
};

type NoteCategory = {
  id: string;
  name: string;
  note_count?: number;
  archived_count?: number;
};

async function notesRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Não foi possível acessar as notas.');
  return data as T;
}

export default function AdminNotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [categoryId, setCategoryId] = useState('all');
  const [categories, setCategories] = useState<NoteCategory[]>([]);
  const [categoryName, setCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [confirmingDeleteCategoryId, setConfirmingDeleteCategoryId] = useState('');
  const [confirmingDeleteNote, setConfirmingDeleteNote] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shareExpiresAt, setShareExpiresAt] = useState('');
  const [shareUrl, setShareUrl] = useState('');

  const loadCategories = useCallback(async () => {
    const data = await notesRequest<{ categories: NoteCategory[] }>('/api/notes/categories');
    setCategories(data.categories);
  }, []);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ archived: String(archived) });
      if (search.trim()) query.set('q', search.trim());
      if (categoryId !== 'all') query.set('categoryId', categoryId);
      const data = await notesRequest<{ notes: Note[] }>(`/api/notes?${query}`);
      setNotes(data.notes);
      if (selectedId && !data.notes.some((note) => note.id === selectedId)) {
        setSelectedId(null);
        setTitle('');
        setContent('');
        setTagsText('');
        setSelectedCategoryId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar notas.');
    } finally {
      setLoading(false);
    }
  }, [archived, categoryId, search, selectedId]);

  useEffect(() => {
    document.title = 'Notas privadas — Nextia';
    void loadNotes();
    void loadCategories().catch((err) => {
      setError(err instanceof Error ? err.message : 'Falha ao carregar categorias.');
    });
  }, [loadNotes, loadCategories]);

  const startNew = () => {
    setSelectedId(null);
    setTitle('');
    setContent('');
    setTagsText('');
    setSelectedCategoryId(null);
    setNotice('');
    setShareExpiresAt('');
    setShareUrl('');
  };

  const editNote = (note: Note) => {
    setSelectedId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setTagsText(note.tags.join(', '));
    setSelectedCategoryId(note.category_id ?? null);
    setNotice('');
  };

  const resetCategoryForm = () => {
    setCategoryName('');
    setEditingCategoryId(null);
  };

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) return;
    setError('');
    setNotice('');
    try {
      if (editingCategoryId) {
        await notesRequest(`/api/notes/categories/${editingCategoryId}`, { method: 'PATCH', body: JSON.stringify({ name }) });
        setNotice('Categoria renomeada.');
      } else {
        await notesRequest('/api/notes/categories', { method: 'POST', body: JSON.stringify({ name }) });
        setNotice('Categoria criada.');
      }
      resetCategoryForm();
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar categoria.');
    }
  };

  const startEditCategory = (category: NoteCategory) => {
    setEditingCategoryId(category.id);
    setCategoryName(category.name);
  };

  const deleteCategory = async (category: NoteCategory) => {
    setConfirmingDeleteCategoryId('');
    setError('');
    setNotice('');
    try {
      await notesRequest(`/api/notes/categories/${category.id}`, { method: 'DELETE' });
      if (categoryId === category.id) setCategoryId('all');
      if (selectedCategoryId === category.id) setSelectedCategoryId(null);
      if (editingCategoryId === category.id) resetCategoryForm();
      setNotice('Categoria excluída.');
      await Promise.all([loadCategories(), loadNotes()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir categoria.');
    }
  };

  const saveNote = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const payload = { title, content, tags: tagsText.split(',').map((tag) => tag.trim()).filter(Boolean), categoryId: selectedCategoryId };
    try {
      if (selectedId) {
        const data = await notesRequest<{ note: Note }>(`/api/notes/${selectedId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setSelectedId(data.note.id);
        setNotice('Nota salva.');
      } else {
        const data = await notesRequest<{ note: Note }>('/api/notes', { method: 'POST', body: JSON.stringify(payload) });
        setSelectedId(data.note.id);
        setNotice('Nota criada.');
      }
      await loadNotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar nota.');
    } finally {
      setSaving(false);
    }
  };

  const shareNote = async (note: Note) => {
    setError('');
    setNotice('');
    try {
      const data = await notesRequest<{ url: string }>('/api/notes/' + note.id + '/share', {
        method: 'POST',
        body: JSON.stringify({ expiresAt: shareExpiresAt ? new Date(shareExpiresAt).toISOString() : null }),
      });
      setShareUrl(data.url);
      setNotice('Link de compartilhamento criado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao compartilhar nota.');
    }
  };

  const revokeShare = async (note: Note) => {
    setError('');
    try {
      await notesRequest(`/api/notes/${note.id}/share`, { method: 'POST', body: JSON.stringify({ revoke: true }) });
      setShareUrl('');
      setNotice('Link de compartilhamento revogado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao revogar link.');
    }
  };

  const updateArchived = async (note: Note) => {
    setError('');
    try {
      await notesRequest(`/api/notes/${note.id}`, { method: 'PATCH', body: JSON.stringify({ archived: !note.archived }) });
      if (selectedId === note.id) startNew();
      await loadNotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao arquivar nota.');
    }
  };

  const deleteNote = async (note: Note) => {
    setConfirmingDeleteNote(false);
    setError('');
    try {
      await notesRequest(`/api/notes/${note.id}`, { method: 'DELETE' });
      if (selectedId === note.id) startNew();
      setNotice('Nota excluída.');
      await loadNotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir nota.');
    }
  };

  return (
    <div className="space-y-6 text-slate-950">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Espaço pessoal do administrador</p>
          <h2 className="mt-1 text-2xl font-black">Notas privadas</h2>
          <p className="mt-1 text-sm text-slate-600">Notas visíveis somente para sua conta autenticada.</p>
        </div>
        <button type="button" onClick={startNew} className="inline-flex items-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800">
          <FilePlus2 className="h-4 w-4" /> Nova nota
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.5fr)]">
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex gap-2">
            <label className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar notas..." className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-violet-500" />
            </label>
            <button type="button" onClick={() => setArchived((value) => !value)} className={`rounded-lg border px-3 text-sm ${archived ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'}`}>
              {archived ? 'Arquivadas' : 'Ativas'}
            </button>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Filtrar por categoria</span>
            <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500">
              <option value="all">Todas as categorias</option>
              <option value="none">Sem categoria</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <section className="space-y-3 border-t border-slate-100 pt-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Gerenciar categorias</h3>
            <form onSubmit={saveCategory} className="flex gap-2">
              <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={80} required placeholder={editingCategoryId ? 'Renomear categoria' : 'Nova categoria'} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500" />
              <button type="submit" aria-label={editingCategoryId ? 'Salvar nome da categoria' : 'Criar categoria'} className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-800"><FolderPlus className="h-4 w-4" />{editingCategoryId ? 'Salvar' : 'Criar'}</button>
              {editingCategoryId && <button type="button" onClick={resetCategoryForm} className="rounded-lg border border-slate-200 px-2 text-xs text-slate-600">Cancelar</button>}
            </form>
            {categories.length > 0 ? <ul className="space-y-1">{categories.map((category) => <li key={category.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="min-w-0 truncate">{category.name} <span className="text-xs text-slate-400">({category.note_count ?? 0})</span></span><span className="flex shrink-0 gap-1"><button type="button" onClick={() => startEditCategory(category)} aria-label={`Renomear ${category.name}`} className="rounded p-1.5 text-slate-500 hover:bg-white hover:text-violet-700"><Pencil className="h-4 w-4" /></button>{confirmingDeleteCategoryId === category.id ? <span className="inline-flex items-center gap-1" role="group" aria-label={`Confirmar exclusão da categoria ${category.name}`}><button type="button" onClick={() => void deleteCategory(category)} className="min-h-8 rounded-lg bg-red-600 px-2 text-xs font-bold text-white">Excluir</button><button type="button" onClick={() => setConfirmingDeleteCategoryId('')} className="min-h-8 rounded-lg border px-2 text-xs font-bold">Cancelar</button></span> : <button type="button" onClick={() => setConfirmingDeleteCategoryId(category.id)} aria-label={`Excluir ${category.name}`} className="rounded p-1.5 text-slate-500 hover:bg-white hover:text-red-700"><Trash2 className="h-4 w-4" /></button>}</span></li>)}</ul> : <p className="text-xs text-slate-400">Nenhuma categoria criada.</p>}
          </section>
          {loading ? <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Carregando notas...</div> : notes.length ? (
            <ul className="max-h-[560px] space-y-2 overflow-y-auto">
              {notes.map((note) => (
                <li key={note.id}>
                  <button type="button" onClick={() => editNote(note)} className={`w-full rounded-xl border p-3 text-left transition-colors ${selectedId === note.id ? 'border-violet-300 bg-violet-50' : 'border-slate-100 hover:bg-slate-50'}`}>
                    <span className="block truncate text-sm font-bold text-slate-900">{note.title || 'Sem título'}</span>
                    <span className="mt-1 block truncate text-xs text-slate-500">{note.content || 'Nota vazia'}</span>
                    <span className="mt-2 block text-[11px] text-slate-400">Atualizada {new Date(note.updated_at).toLocaleDateString('pt-BR')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <div className="py-10 text-center text-sm text-slate-500"><StickyNote className="mx-auto mb-2 h-6 w-6 text-slate-300" />Nenhuma nota encontrada.</div>}
        </section>

        <form onSubmit={saveNote} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 pb-24 shadow-sm sm:pb-5">
          <div>
            <label htmlFor="note-title" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Título</label>
            <input id="note-title" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Título da nota" className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-violet-500" />
          </div>
          <div>
            <label htmlFor="note-content" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Conteúdo</label>
            <textarea id="note-content" required maxLength={500000} rows={15} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Escreva sua nota..." className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-violet-500" />
          </div>
          <div>
            <label htmlFor="note-tags" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Tags (separadas por vírgula)</label>
            <input id="note-tags" value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="ideias, tarefas" className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-violet-500" />
          </div>
          <div>
            <label htmlFor="note-category" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Categoria</label>
            <select id="note-category" value={selectedCategoryId ?? ''} onChange={(event) => setSelectedCategoryId(event.target.value || null)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500">
              <option value="">Sem categoria</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>
          <div className="space-y-3 border-t border-slate-100 pt-4">
            {selectedId && (
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">Expiração do link compartilhado</label>
                <input type="datetime-local" value={shareExpiresAt} onChange={(event) => setShareExpiresAt(event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => {
                    const note = notes.find((item) => item.id === selectedId);
                    if (note) void shareNote(note);
                  }} className="inline-flex items-center gap-2 rounded-lg border border-violet-200 px-3 py-2 text-sm text-violet-700 hover:bg-violet-50">Compartilhar</button>
                  <button type="button" onClick={() => {
                    const note = notes.find((item) => item.id === selectedId);
                    if (note) void revokeShare(note);
                  }} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50">Revogar</button>
                </div>
                {shareUrl && (
                  <div className="flex gap-2">
                    <input readOnly value={shareUrl} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                    <button type="button" onClick={() => void navigator.clipboard.writeText(shareUrl)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">Copiar</button>
                  </div>
                )}
              </div>
            )}
            <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:static sm:flex-wrap sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:shadow-none">
              <div className="flex gap-2">
                {selectedId && <>
                  <button type="button" onClick={() => { const note = notes.find((item) => item.id === selectedId); if (note) void updateArchived(note); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><Archive className="h-4 w-4" />{archived ? 'Desarquivar' : 'Arquivar'}</button>
                  {confirmingDeleteNote ? (
                    <span className="inline-flex flex-wrap items-center gap-1" role="group" aria-label="Confirmar exclusão da nota">
                      <span className="text-xs font-bold text-red-700">Excluir permanentemente?</span>
                      <button type="button" onClick={() => { const note = notes.find((item) => item.id === selectedId); if (note) void deleteNote(note); }} className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-bold text-white">Excluir</button>
                      <button type="button" onClick={() => setConfirmingDeleteNote(false)} className="min-h-9 rounded-lg border px-3 text-xs font-bold">Cancelar</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmingDeleteNote(true)} aria-label="Excluir nota" className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                  )}
                </>}
              </div>
              <button type="submit" disabled={saving} className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60">
                {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{selectedId ? 'Salvar alterações' : 'Criar nota'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
