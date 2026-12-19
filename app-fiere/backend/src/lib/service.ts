import {
  computeStats, contactsToCsv, FIELDS, validateContact, validateValidity,
  type AdminStats, type Campaign, type Contact, type ContactStatus, type ContactValues, type CrmConfig, type Me,
} from '@app-fiere/shared';
import type { Caller } from './auth';
import type { Repo, StoredContact } from './repo';

export interface Queue {
  /** Mette in coda l'invio a Vtiger della scheda. */
  enqueueSync(id: string): Promise<void>;
}

export interface CampaignCreator {
  /** Crea la Campagna in Vtiger e aggiorna le liste. */
  createCampaign(name: string, closingDate: string): Promise<{ id: string; name: string }>;
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 4000;

const EMPTY_CONFIG: CrmConfig = { picklists: {}, campaigns: [], assignees: [], updatedAt: '' };

/** Tiene solo i campi conosciuti, con il tipo giusto: il telefono non può scrivere altro nel CRM. */
export function sanitizeValues(input: unknown): ContactValues {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: ContactValues = {};
  for (const f of FIELDS) {
    const v = src[f.key];
    if (f.type === 'checkbox') out[f.key] = v === true;
    else if (f.type === 'multiselect') {
      out[f.key] = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 200)))] : [];
    } else if (typeof v === 'string') out[f.key] = v.trim().slice(0, MAX_TEXT);
    else out[f.key] = null;
  }
  return out;
}

export interface AdminFilter {
  campaign?: string;
  owner?: string;
  status?: string;
  crmStatus?: string;
  q?: string;
}

export class Service {
  constructor(private repo: Repo, private queue: Queue, private crm?: CampaignCreator) {}

  /** Liste dal CRM + date di validità delle fiere decise dall'admin. */
  async config(): Promise<CrmConfig> {
    const [cfg, { fairs, updatedAt }] = await Promise.all([this.repo.getConfig(), this.repo.getFairs()]);
    const base = cfg ?? EMPTY_CONFIG;
    return {
      ...base,
      campaigns: base.campaigns.map((c) => (fairs[c.id] ? { ...c, ...fairs[c.id] } : c)),
      updatedAt: updatedAt > base.updatedAt ? updatedAt : base.updatedAt,
    };
  }

  async me(caller: Caller): Promise<Me> {
    const cfg = await this.config();
    const user = cfg.assignees.find((a) => a.kind === 'user' && a.email === caller.email);
    return { email: caller.email, name: caller.name, isAdmin: caller.isAdmin, crmUserId: user?.id, configUpdatedAt: cfg.updatedAt };
  }

  /** L'admin imposta (o toglie, con date vuote) il periodo "dal – al" di una Campagna esistente. */
  async setFairValidity(id: string, body: any): Promise<Campaign> {
    const cfg = await this.config();
    const campaign = cfg.campaigns.find((c) => c.id === id);
    if (!campaign) throw new HttpError(404, 'campaign_not_found');
    if (!body?.validFrom && !body?.validTo) {
      await this.repo.putFair(id, null);
      return { ...campaign, validFrom: undefined, validTo: undefined };
    }
    const err = validateValidity(body.validFrom, body.validTo);
    if (err) throw new HttpError(422, 'validation', { validTo: err });
    await this.repo.putFair(id, { validFrom: body.validFrom, validTo: body.validTo });
    return { ...campaign, validFrom: body.validFrom, validTo: body.validTo };
  }

  /** Nuova fiera: crea la Campagna in Vtiger (chiusura = ultimo giorno) e ne salva il periodo. */
  async createFair(body: any): Promise<Campaign> {
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : '';
    if (!name) throw new HttpError(422, 'validation', { name: 'required' });
    const err = validateValidity(body.validFrom, body.validTo);
    if (err) throw new HttpError(422, 'validation', { validTo: err });
    if (!this.crm) throw new HttpError(503, 'crm_unavailable');
    const created = await this.crm.createCampaign(name, body.validTo);
    await this.repo.putFair(created.id, { validFrom: body.validFrom, validTo: body.validTo });
    return { id: created.id, name: created.name, closingDate: body.validTo, validFrom: body.validFrom, validTo: body.validTo };
  }

  async listMine(caller: Caller, since?: string): Promise<StoredContact[]> {
    return this.repo.listByOwner(caller.email, since || undefined);
  }

  /**
   * Crea o aggiorna una scheda. Vince la modifica più recente (updatedAt del telefono):
   * se sul server c'è già una versione più nuova, si restituisce quella e il telefono la adotta.
   */
  async upsert(caller: Caller, id: string, body: any): Promise<{ contact: StoredContact; applied: boolean }> {
    if (!UUID_RE.test(id)) throw new HttpError(400, 'invalid_id');
    const status: ContactStatus = body?.status === 'ready' ? 'ready' : 'draft';
    const updatedAt = typeof body?.updatedAt === 'string' && !Number.isNaN(Date.parse(body.updatedAt))
      ? new Date(body.updatedAt).toISOString() : new Date().toISOString();
    const existing = await this.repo.getContact(id);

    if (existing && existing.ownerEmail !== caller.email && !caller.isAdmin) throw new HttpError(403, 'forbidden');
    if (existing && (existing.deleted || existing.updatedAt > updatedAt)) return { contact: existing, applied: false };

    const values = sanitizeValues(body?.values);
    const errors = validateContact(values, status);
    if (Object.keys(errors).length > 0) throw new HttpError(422, 'validation', errors);

    const now = new Date().toISOString();
    const mustSync = status === 'ready' || !!existing?.crm?.recordId;
    const contact: StoredContact = {
      id,
      values,
      status,
      campaignName: typeof body?.campaignName === 'string' ? body.campaignName.slice(0, 300) : existing?.campaignName,
      ownerEmail: existing?.ownerEmail ?? caller.email,
      ownerName: existing?.ownerName ?? caller.name,
      createdAt: existing?.createdAt ?? (typeof body?.createdAt === 'string' ? body.createdAt : now),
      updatedAt,
      serverUpdatedAt: now,
      crm: mustSync ? { ...existing?.crm, status: 'pending', error: undefined } : existing?.crm ?? { status: 'none' },
    };
    await this.repo.putContact(contact);
    if (mustSync) await this.queue.enqueueSync(id);
    return { contact, applied: true };
  }

  /** Elimina una scheda non ancora inviata al CRM. Resta un segnaposto vuoto per avvisare gli altri dispositivi. */
  async remove(caller: Caller, id: string): Promise<StoredContact> {
    const existing = await this.repo.getContact(id);
    if (!existing) throw new HttpError(404, 'not_found');
    if (existing.ownerEmail !== caller.email && !caller.isAdmin) throw new HttpError(403, 'forbidden');
    if (existing.crm?.recordId) throw new HttpError(409, 'already_in_crm');
    const now = new Date().toISOString();
    const tomb: StoredContact = { ...existing, values: {}, deleted: true, updatedAt: now, serverUpdatedAt: now };
    await this.repo.putContact(tomb);
    return tomb;
  }

  async adminList(f: AdminFilter): Promise<Contact[]> {
    const q = f.q?.trim().toLowerCase();
    return (await this.repo.listAll())
      .filter((c) => !c.deleted)
      .filter((c) => !f.campaign || c.values.campaign === f.campaign)
      .filter((c) => !f.owner || c.ownerEmail === f.owner.toLowerCase())
      .filter((c) => !f.status || c.status === f.status)
      .filter((c) => !f.crmStatus || (c.crm?.status ?? 'none') === f.crmStatus)
      .filter((c) => !q || ['company', 'firstName', 'lastName', 'email', 'city'].some((k) => {
        const v = c.values[k];
        return typeof v === 'string' && v.toLowerCase().includes(q);
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async adminStats(f: AdminFilter): Promise<AdminStats> {
    return computeStats(await this.adminList(f));
  }

  async adminCsv(f: AdminFilter): Promise<string> {
    const cfg = await this.config();
    return contactsToCsv(await this.adminList(f), cfg);
  }

  async resync(id: string): Promise<void> {
    const c = await this.repo.getContact(id);
    if (!c || c.deleted) throw new HttpError(404, 'not_found');
    if (c.status !== 'ready' && !c.crm?.recordId) throw new HttpError(409, 'not_ready');
    await this.repo.setCrm(id, { ...c.crm, status: 'pending', error: undefined });
    await this.queue.enqueueSync(id);
  }
}
