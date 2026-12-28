import type { Server } from 'node:http';
import { createApp } from '../src/app';

export interface Api {
  request: (method: string, path: string, options?: { body?: unknown; cookie?: string }) => Promise<{
    status: number;
    json: any;
    cookie: string | undefined;
  }>;
  server: Server;
  close: () => Promise<void>;
}

export async function startApi(): Promise<Api> {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;

  const request: Api['request'] = async (method, path, options = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(options.cookie ? { cookie: options.cookie } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    const setCookie = res.headers.get('set-cookie') ?? undefined;
    return { status: res.status, json, cookie: setCookie?.split(';')[0] };
  };

  return {
    request,
    server,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export async function login(api: Api, email: string, password: string): Promise<string> {
  const res = await api.request('POST', '/api/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.cookie) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.json)}`);
  return res.cookie;
}
