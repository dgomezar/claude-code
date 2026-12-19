import type { AdminStats, Campaign, Contact, ContactsPage, CrmConfig, FairValidity, Me } from '@app-fiere/shared';
import { env } from './env';
import { AuthExpiredError, getAccessToken } from './tokens';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: any) {
    super(`${status} ${code}`);
  }
}

async function request<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(env.apiUrl + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new AuthExpiredError('unauthorized');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.error ?? 'http_error', err.details);
  }
  return (raw ? await res.text() : await res.json()) as T;
}

export interface AdminQuery { campaign?: string; owner?: string; status?: string; crmStatus?: string; q?: string }

function qs(q: Record<string, string | undefined>): string {
  const p = Object.entries(q).filter(([, v]) => v);
  return p.length ? '?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&') : '';
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  config: () => request<CrmConfig>('GET', '/config'),
  contacts: (since?: string) => request<ContactsPage>('GET', '/contacts' + qs({ since })),
  putContact: (c: Contact) => request<{ contact: Contact; applied: boolean }>('PUT', `/contacts/${c.id}`, {
    values: c.values, status: c.status, campaignName: c.campaignName, createdAt: c.createdAt, updatedAt: c.updatedAt,
  }),
  deleteContact: (id: string) => request<{ contact: Contact }>('DELETE', `/contacts/${id}`),
  admin: {
    contacts: (q: AdminQuery) => request<{ contacts: Contact[] }>('GET', '/admin/contacts' + qs({ ...q })),
    stats: (q: AdminQuery) => request<AdminStats>('GET', '/admin/stats' + qs({ ...q })),
    exportCsv: (q: AdminQuery) => request<string>('GET', '/admin/export' + qs({ ...q }), undefined, true),
    resync: (id: string) => request<{ ok: true }>('POST', `/admin/contacts/${id}/resync`),
    refreshConfig: () => request<{ ok: true }>('POST', '/admin/refresh-config'),
    createFair: (body: { name: string } & FairValidity) => request<Campaign>('POST', '/admin/fairs', body),
    setFair: (id: string, body: Partial<FairValidity>) => request<Campaign>('PUT', `/admin/fairs/${encodeURIComponent(id)}`, body),
  },
};
