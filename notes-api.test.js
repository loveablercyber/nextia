import { describe, expect, it, vi } from 'vitest';
import { handleNotesApi, isNotesApiPath } from './notes-api.js';

function mockClient(rows = []) {
  return {
    connect: vi.fn(async () => {}),
    end: vi.fn(async () => {}),
    query: vi.fn(async () => ({ rows })),
  };
}

function dependencies(client, profile = null) {
  return {
    dbClient: () => client,
    getSessionProfile: vi.fn(async () => profile),
    json: vi.fn((_res, status, payload) => ({ status, ...payload })),
    readJson: vi.fn(async () => ({})),
  };
}

const request = (method = 'GET') => ({ method, headers: {} });
function mockResponse() {
  return {
    headers: {},
    writeHead: vi.fn(function (status, headers) { this.status = status; this.headers = headers; return this; }),
    end: vi.fn(function (body) { this.body = body; return this; }),
  };
}

describe('private notes API', () => {
  it('matches private note, public share, and HTML share routes', () => {
    expect(isNotesApiPath('/api/notes')).toBe(true);
    expect(isNotesApiPath('/api/notes/some-id/share')).toBe(true);
    expect(isNotesApiPath('/api/public/notes/token')).toBe(true);
    expect(isNotesApiPath('/notas/compartilhada/token')).toBe(true);
    expect(isNotesApiPath('/api/other')).toBe(false);
  });

  it('requires an authenticated profile for private notes and closes the client', async () => {
    const client = mockClient();
    const deps = dependencies(client);
    const result = await handleNotesApi(request(), mockResponse(), new URL('https://example.test/api/notes'), deps);
    expect(result).toMatchObject({ status: 401 });
    expect(client.end).toHaveBeenCalledOnce();
  });

  it('serves a valid share token without requiring an authenticated user', async () => {
    const client = mockClient([{ title: 'Compartilhada', content: 'Conteúdo', tags: [] }]);
    const deps = dependencies(client);
    const res = mockResponse();
    const result = await handleNotesApi(request(), res, new URL(`https://example.test/api/public/notes/${'a'.repeat(64)}`), deps);
    expect(result).toMatchObject({ status: 200, note: { title: 'Compartilhada' } });
    expect(deps.getSessionProfile).not.toHaveBeenCalled();
    expect(client.query.mock.calls[1][0]).toContain('s.token_hash=$1');
    expect(client.end).toHaveBeenCalledOnce();
  });

  it('rejects expired or unknown share tokens', async () => {
    const client = mockClient([]);
    const deps = dependencies(client);
    const result = await handleNotesApi(request(), response, new URL(`https://example.test/api/public/notes/${'b'.repeat(64)}`), deps);
    expect(result).toMatchObject({ status: 404 });
    expect(client.query.mock.calls[1][0]).toContain('s.expires_at>NOW()');
  });

  it('creates a share token with expiration and returns an HTML share page URL', async () => {
    const token = 'a'.repeat(64);
    const client = mockClient([{ token }], [{ id: 'note-1', title: 'Nota', content: 'Corpo', tags: [], updated_at: new Date().toISOString() }]);
    const deps = dependencies(client, { id: 'user-1', email: 'user@test' });
    const url = new URL('https://example.test/api/notes/note-1/share');
    const result = await handleNotesApi(request('POST'), response, url, deps, async () => ({ expiresAt: new Date(Date.now() + 86400000).toISOString() }));
    expect(result).toMatchObject({ status: 201, url: `https://example.test/notas/compartilhada/${token}` });
    expect(client.query.mock.calls[1][0]).toContain('INSERT INTO public.note_shares');
  });

  it('revokes an existing share token', async () => {
    const client = mockClient([], [{ deleted: true }]);
    const deps = dependencies(client, { id: 'user-1', email: 'user@test' });
    const url = new URL('https://example.test/api/notes/note-1/share');
    const result = await handleNotesApi(request('POST'), response, url, deps, async () => ({ revoke: true }));
    expect(result).toMatchObject({ status: 200 });
    expect(client.query.mock.calls[1][0]).toContain('DELETE FROM public.note_shares');
  });

  it('serves the HTML share page without authentication and escapes HTML in title and content', async () => {
    const shareNote = { title: '<script>alert(1)</script>', content: 'Linha 1\nLinha 2', tags: [], updated_at: new Date().toISOString() };
    const client = mockClient([shareNote]);
    const deps = dependencies(client);
    const res = mockResponse();
    const result = await handleNotesApi(request(), res, new URL(`https://example.test/notas/compartilhada/${'a'.repeat(64)}`), deps);
    expect(res.status).toBe(200);
    const html = res.body;
    expect(result).toMatchObject({ status: 200 });
    const html = result.body;
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Linha 1<br>Linha 2');
    expect(deps.getSessionProfile).not.toHaveBeenCalled();
  });

  it('returns 404 for invalid or expired HTML share tokens', async () => {
    const client = mockClient([]);
    const deps = dependencies(client);
    const res = mockResponse();
    await handleNotesApi(request(), res, new URL(`https://example.test/notas/compartilhada/${'b'.repeat(64)}`), deps);
    expect(res.status).toBe(404);
  });
});
