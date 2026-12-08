import { vi } from 'vitest';

export interface ApiCall {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
}

export interface ApiReply {
  status?: number;
  body?: unknown;
}

/**
 * Replaces global fetch with a stub shaped like the API: client/lib/api.ts only reads
 * `ok`, `status` and `json()`. Returns the list of calls, which grows as the test runs.
 */
export function stubFetch(reply: (url: string, method: string) => ApiReply): ApiCall[] {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: unknown, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body =
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ url, method, body });
      const { status = 200, body: payload = null } = reply(url, method);
      return Promise.resolve({
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(payload),
      } as unknown as Response);
    }),
  );
  return calls;
}
