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
const response = {};

describe('private notes API', () => {
  it('matches private note and public share routes only', () => {
    expect(isNotesApiPath('/api/notes')).toBe(true);
    expect(isNotesApiPath('/api/notes/some-id/share')).toBe(true);
    expect(isNotesApiPath('/api/public/notes/token')).toBe(true);
    expect(isNotesApiPath('/api/other')).toBe(false);
  });

  it('requires an authenticated profile for private notes and closes the client', async () => {
    const client = mockClient();
    const deps = dependencies(client);
    const result = await handleNotesApi(request(), response, new URL('https://example.test/api/notes'), deps);
    expect(result).toMatchObject({ status: 401 });
    expect(client.end).toHaveBeenCalledOnce();
  });

  it('serves a valid share token without requiring an authenticated user', async () => {
    const client = mockClient([{ title: 'Compartilhada', content: 'Conteúdo', tags: [] }]);
    const deps = dependencies(client);
    const result = await handleNotesApi(request(), response, new URL(`https://example.test/api/public/notes/${'a'.repeat(64)}`), deps);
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
});
