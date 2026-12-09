import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureNotesSchema, handleNotesApi, isNotesApiPath, resetNotesSchemaCache } from './notes-api.js';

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
  beforeEach(() => {
    resetNotesSchemaCache();
  });
  it('runs notes schema initialization only once for concurrent requests', async () => {
    let finishQuery;
    const client = { query: vi.fn(() => new Promise((resolve) => { finishQuery = resolve; })) };
    const first = ensureNotesSchema(client);
    const second = ensureNotesSchema(client);
    expect(client.query).toHaveBeenCalledOnce();
    finishQuery({ rows: [] });
    await Promise.all([first, second]);
    expect(client.query).toHaveBeenCalledOnce();
  });

  it('retries notes schema initialization after a failure', async () => {
    const client = { query: vi.fn().mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce({ rows: [] }) };
    await expect(ensureNotesSchema(client)).rejects.toThrow('temporary failure');
    await expect(ensureNotesSchema(client)).resolves.toBeUndefined();
    expect(client.query).toHaveBeenCalledTimes(2);
  });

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
    const result = await handleNotesApi(request(), mockResponse(), new URL(`https://example.test/api/public/notes/${'b'.repeat(64)}`), deps);
    expect(result).toMatchObject({ status: 404 });
    expect(client.query.mock.calls[1][0]).toContain('s.expires_at>NOW()');
  });

  it('creates a share token with expiration and returns an HTML share page URL', async () => {
    const noteId = '11111111-1111-4111-8111-111111111111';
    const client = mockClient([{ id: noteId, title: 'Nota', content: 'Corpo', tags: [], updated_at: new Date().toISOString() }]);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    const deps = dependencies(client, { id: 'user-1', email: 'user@test' });
    deps.readJson = vi.fn(async () => ({ expiresAt }));
    const url = new URL(`https://example.test/api/notes/${noteId}/share`);
    const result = await handleNotesApi(request('POST'), mockResponse(), url, deps);
    expect(result).toMatchObject({ status: 201, expiresAt });
    expect(result.url).toMatch(/^https:\/\/example\.test\/notas\/compartilhada\/[a-f0-9]{64}$/);
    const executed = client.query.mock.calls.map((call) => call[0]);
    expect(executed.some((sql) => sql.includes('INSERT INTO public.note_shares'))).toBe(true);
    const insertCall = client.query.mock.calls.find((call) => call[0].includes('INSERT INTO public.note_shares'));
    expect(insertCall[1]).toEqual([noteId, expect.any(String), expiresAt]);
    expect(insertCall[1][1]).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects an expiration in the past', async () => {
    const noteId = '11111111-1111-4111-8111-111111111111';
    const client = mockClient([{ id: noteId }]);
    const deps = dependencies(client, { id: 'user-1', email: 'user@test' });
    deps.readJson = vi.fn(async () => ({ expiresAt: new Date(Date.now() - 60000).toISOString() }));
    const url = new URL(`https://example.test/api/notes/${noteId}/share`);
    const result = await handleNotesApi(request('POST'), mockResponse(), url, deps);
    expect(result).toMatchObject({ status: 400 });
  });

  it('revokes an existing share token', async () => {
    const noteId = '11111111-1111-4111-8111-111111111111';
    const client = mockClient([{ id: noteId }]);
    const deps = dependencies(client, { id: 'user-1', email: 'user@test' });
    deps.readJson = vi.fn(async () => ({ revoke: true }));
    const url = new URL(`https://example.test/api/notes/${noteId}/share`);
    const result = await handleNotesApi(request('POST'), mockResponse(), url, deps);
    expect(result).toMatchObject({ status: 200, revoked: true });
    expect(client.query.mock.calls.some((call) => call[0].includes('DELETE FROM public.note_shares'))).toBe(true);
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
