import {
  computeStats, contactsToCsv, countsByOwner, goalFor, isValidIsoDate, parseGoal, userRows,
  type Goals, type PrivacyNotice, type Progress, type UserRow, validatePrivacy, exportState, FIELDS, needsExport, sanitizeSignature, sortFairs, validateContact, validateValidity,
  type AdminStats, type AppConfig, type Campaign, type Contact, type ContactStatus, type ContactValues, type Me,
} from '@app-fiere/shared';
import { randomUUID } from 'node:crypto';
import type { Caller } from './auth';
import type { Mailer } from './mailer';
import type { Repo, StoredContact } from './repo';

export class HttpError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 4000;

/** Tiene solo i campi conosciuti, con il tipo giusto. */
export function sanitizeValues(input: unknown): ContactValues {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: ContactValues = {};
  for (const f of FIELDS) {
    const v = src[f.key];
    if (f.type === 'checkbox') out[f.key] = v === true;
    else if (f.type === 'multiselect') {
      out[f.key] = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\|##\|/g, ' ').trim().slice(0, 200)).filter(Boolean))] : [];
    } else if (typeof v === 'string') out[f.key] = v.trim().slice(0, MAX_TEXT);
    else out[f.key] = null;
  }
  return out;
}

export interface AdminFilter {
  campaign?: string;
  owner?: string;
  status?: string;
  /** new | exported | modified | pending (= new + modified) */
  exportState?: string;
  q?: string;
}

export interface ExportRequest extends AdminFilter {
  /** pending = solo complete nuove o modificate dopo l'ultimo export (predefinito) · all = tutte le complete */
  scope?: 'pending' | 'all';
}

export class Service {
  constructor(private repo: Repo, private mailer?: Mailer) {}

  async config(): Promise<AppConfig> {
    const [{ fairs, updatedAt }, privacy] = await Promise.all([this.repo.listFairs(), this.repo.getPrivacy()]);
    // La data della configurazione cambia anche quando cambia il testo privacy: così i telefoni lo riscaricano.
    const latest = privacy && privacy.updatedAt > updatedAt ? privacy.updatedAt : updatedAt;
    return { campaigns: sortFairs(fairs), ...(privacy ? { privacy } : {}), updatedAt: latest };
  }

  async me(caller: Caller): Promise<Me> {
    await this.touchUser(caller);
    const cfg = await this.config();
    return { email: caller.email, name: caller.name, isAdmin: caller.isAdmin, configUpdatedAt: cfg.updatedAt };
  }

  /** Registra l'utente (nome ed email dal login) al massimo una volta all'ora: serve alla tabella utenti dell'admin. */
  private async touchUser(caller: Caller) {
    const now = new Date();
    const u = await this.repo.getUser(caller.email);
    if (u && u.name === caller.name && u.lastSeen && now.getTime() - Date.parse(u.lastSeen) < 3600_000) return;
    await this.repo.putUser({ email: caller.email, name: caller.name, lastSeen: now.toISOString() });
  }

  /** Obiettivo del giorno e conteggi degli altri (senza nomi) per la classifica sul telefono. */
  async progress(caller: Caller, day: string): Promise<Progress> {
    if (!isValidIsoDate(day)) throw new HttpError(400, 'invalid_day');
    const [contacts, goals] = await Promise.all([this.repo.listAll(), this.repo.getGoals()]);
    const counts = countsByOwner(contacts, day);
    const mine = counts.get(caller.email) ?? 0;
    counts.delete(caller.email);
    return { day, goal: goalFor(goals, caller.email), mine, others: [...counts.values()].sort((a, b) => b - a) };
  }

  async setPrivacy(body: unknown): Promise<PrivacyNotice> {
    const v = validatePrivacy(body);
    if ('error' in v) throw new HttpError(422, 'validation', { privacy: v.error });
    const p: PrivacyNotice = { ...v, updatedAt: new Date().toISOString() };
    await this.repo.putPrivacy(p);
    return p;
  }

  async adminUsers(day: string, campaign?: string): Promise<{ users: UserRow[]; goals: Goals }> {
    if (!isValidIsoDate(day)) throw new HttpError(400, 'invalid_day');
    const [contacts, users, goals] = await Promise.all([this.repo.listAll(), this.repo.listUsers(), this.repo.getGoals()]);
    return { users: userRows(contacts, users, goals, day, campaign), goals };
  }

  /** body: { email: 'nome@azienda.it' | '*', goal: numero | null } */
  async setGoal(body: any): Promise<Goals> {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email !== '*' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(422, 'validation', { email: 'email' });
    const goal = body?.goal === null && email !== '*' ? null : parseGoal(body?.goal);
    if (goal === undefined) throw new HttpError(422, 'validation', { goal: 'number' });
    await this.repo.putGoal(email, goal);
    return this.repo.getGoals();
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
      exportedAt: existing?.exportedAt,
      signature: sanitizeSignature(body?.signature),
      privacyVersion: typeof body?.privacyVersion === 'string' && !Number.isNaN(Date.parse(body.privacyVersion)) ? body.privacyVersion : undefined,
    };
    await this.repo.putContact(contact);
    return { contact, applied: true };
  }

  async adminList(f: AdminFilter): Promise<Contact[]> {
    const q = f.q?.trim().toLowerCase();
    return (await this.repo.listAll())
      .filter((c) => !c.deleted)
      .filter((c) => !f.campaign || c.values.campaign === f.campaign)
      .filter((c) => !f.owner || c.ownerEmail === f.owner.toLowerCase())
      .filter((c) => !f.status || c.status === f.status)
      .filter((c) => !f.exportState || (f.exportState === 'pending' ? needsExport(c) : c.status === 'ready' && exportState(c) === f.exportState))
      .filter((c) => !q || ['company', 'firstName', 'lastName', 'email', 'city'].some((k) => {
        const v = c.values[k];
        return typeof v === 'string' && v.toLowerCase().includes(q);
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async adminStats(f: AdminFilter): Promise<AdminStats> {
    return computeStats(await this.adminList(f));
  }

  /**
   * CSV per l'import in Vtiger. Contiene solo schede complete; con scope "pending" (predefinito) solo
   * quelle mai esportate o modificate dopo l'ultimo export. Le schede incluse vengono segnate come esportate.
   */
  private async buildExport(req: ExportRequest, appVersion: string) {
    const list = (await this.adminList({ ...req, status: 'ready' }))
      .filter((c) => req.scope === 'all' || needsExport(c));
    const cfg = await this.config();
    const csv = contactsToCsv(list, { campaigns: cfg.campaigns, importedBy: `AppFiere ${appVersion}`.trim() });
    const fair = req.campaign ? cfg.campaigns.find((c) => c.id === req.campaign)?.name : undefined;
    return { list, csv, fair };
  }

  /** CSV da scaricare; le schede incluse vengono segnate come esportate. */
  async exportCsv(req: ExportRequest, appVersion = ''): Promise<{ csv: string; count: number }> {
    const { list, csv } = await this.buildExport(req, appVersion);
    if (list.length > 0) await this.repo.markExported(list.map((c) => c.id), new Date().toISOString());
    return { csv, count: list.length };
  }

  /**
   * CSV inviato per email all'admin che lo chiede (indirizzo preso dal login Microsoft, mai dalla richiesta).
   * Le schede vengono segnate come esportate solo se l'invio riesce.
   */
  async emailCsv(caller: Caller, req: ExportRequest, appVersion = ''): Promise<{ count: number; sentTo: string }> {
    if (!this.mailer) throw new HttpError(503, 'email_not_configured');
    const { list, csv, fair } = await this.buildExport(req, appVersion);
    if (list.length === 0) return { count: 0, sentTo: caller.email };
    const day = new Date().toISOString().slice(0, 10);
    await this.mailer.send({
      to: caller.email,
      subject: `Schede fiera – export CSV ${day}${fair ? ` – ${fair}` : ''} (${list.length})`,
      text: [
        `Ciao ${caller.name},`,
        '',
        `in allegato ${list.length} ${list.length === 1 ? 'scheda' : 'schede'} da importare in Vtiger (modulo Schedafiera).`,
        `Fiera: ${fair ?? 'tutte'} · ${req.scope === 'all' ? 'tutte le schede complete' : 'solo nuove e modificate'}.`,
        '',
        'Import: separatore ";", codifica UTF-8, gestione doppioni con il campo IdImportato.',
        '',
        'App Fiere',
      ].join('\n'),
      attachment: { filename: `schede-fiera-${day}.csv`, contentType: 'text/csv; charset=UTF-8', content: csv },
    });
    await this.repo.markExported(list.map((c) => c.id), new Date().toISOString());
    return { count: list.length, sentTo: caller.email };
  }

  // ---------- Fiere ----------

  private parseFair(body: any): { name: string; validFrom: string; validTo: string } {
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : '';
    if (!name) throw new HttpError(422, 'validation', { name: 'required' });
    const err = validateValidity(body?.validFrom, body?.validTo);
    if (err) throw new HttpError(422, 'validation', { validTo: err });
    return { name, validFrom: body.validFrom, validTo: body.validTo };
  }

  async createFair(body: any): Promise<Campaign> {
    const fair: Campaign = { id: randomUUID(), ...this.parseFair(body) };
    const { fairs } = await this.repo.listFairs();
    if (fairs.some((f) => f.name.toLowerCase() === fair.name.toLowerCase())) throw new HttpError(409, 'duplicate_name');
    await this.repo.putFair(fair);
    return fair;
  }

  async updateFair(id: string, body: any): Promise<Campaign> {
    const { fairs } = await this.repo.listFairs();
    if (!fairs.some((f) => f.id === id)) throw new HttpError(404, 'not_found');
    const fair: Campaign = { id, ...this.parseFair(body) };
    await this.repo.putFair(fair);
    return fair;
  }

  /** Si può eliminare solo una fiera senza schede. */
  async deleteFair(id: string): Promise<void> {
    const used = (await this.repo.listAll()).some((c) => !c.deleted && c.values.campaign === id);
    if (used) throw new HttpError(409, 'fair_in_use');
    await this.repo.deleteFair(id);
  }
}
