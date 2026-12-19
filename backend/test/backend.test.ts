import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { CrmConfig, CrmInfo, FairValidity } from '@app-fiere/shared';
import { createCampaign } from '../src/lib/campaigns';
import { callerFromClaims, parseListClaim } from '../src/lib/auth';
import { loadCrmConfig } from '../src/lib/crmConfig';
import { syncContact } from '../src/lib/crmSync';
import type { FairsDoc, Repo, StoredContact } from '../src/lib/repo';
import { HttpError, Service } from '../src/lib/service';
import { VtigerClient } from '../src/lib/vtigerClient';

class MemRepo implements Repo {
  contacts = new Map<string, StoredContact>();
  config?: CrmConfig;
  async getContact(id: string) { return structuredClone(this.contacts.get(id)); }
  async putContact(c: StoredContact) { this.contacts.set(c.id, structuredClone(c)); }
  async listByOwner(email: string, since?: string) {
    return [...this.contacts.values()].filter((c) => c.ownerEmail === email && (!since || c.serverUpdatedAt > since));
  }
  async listAll() { return [...this.contacts.values()]; }
  async setCrm(id: string, crm: CrmInfo) { const c = this.contacts.get(id)!; c.crm = crm; c.serverUpdatedAt = new Date().toISOString(); }
  async getConfig() { return this.config; }
  async putConfig(c: CrmConfig) { this.config = c; }
  fairs: FairsDoc = { fairs: {}, updatedAt: '' };
  async getFairs() { return structuredClone(this.fairs); }
  async putFair(id: string, v: FairValidity | null) {
    if (v) this.fairs.fairs[id] = v; else delete this.fairs.fairs[id];
    this.fairs.updatedAt = new Date().toISOString();
  }
}

const ID = '0b9f8c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';
const anna = { email: 'anna@morettiforni.com', name: 'Anna', isAdmin: false };
const luca = { email: 'luca@morettiforni.com', name: 'Luca', isAdmin: false };
const admin = { email: 'boss@morettiforni.com', name: 'Boss', isAdmin: true };
const readyValues = {
  campaign: '1x10', date: '2027-01-10', privacyNotice: 'Si', marketingConsent: 'Si', company: 'Forno Bianchi',
  firstName: 'Paolo', lastName: 'Bianchi', email: 'paolo@bianchi.it', country: '(IT) ITALIA', productLines: ['iDeck'],
  assignedTo: '19x5', oppMoretti: true,
};

function setup() {
  const repo = new MemRepo();
  const queued: string[] = [];
  const created: string[] = [];
  const svc = new Service(repo, { enqueueSync: async (id) => { queued.push(id); } }, {
    async createCampaign(name) { created.push(name); return { id: '1x77', name }; },
  });
  return { repo, queued, svc, created };
}

describe('token Microsoft', () => {
  it('legge email e ruolo Admin', () => {
    expect(parseListClaim('[Admin Reader]')).toEqual(['Admin', 'Reader']);
    expect(callerFromClaims({ preferred_username: 'Anna@MorettiForni.com', name: 'Anna', roles: '[Admin]' }))
      .toEqual({ email: 'anna@morettiforni.com', name: 'Anna', isAdmin: true });
    expect(callerFromClaims({ name: 'x' })).toBeUndefined();
  });
});

describe('schede', () => {
  it('una bozza si salva senza andare al CRM', async () => {
    const { svc, queued } = setup();
    const r = await svc.upsert(anna, ID, { values: { company: 'Bozza srl' }, status: 'draft', updatedAt: '2027-01-10T10:00:00Z' });
    expect(r.applied).toBe(true);
    expect(r.contact.ownerEmail).toBe(anna.email);
    expect(r.contact.crm?.status).toBe('none');
    expect(queued).toEqual([]);
  });

  it('una scheda pronta incompleta viene rifiutata', async () => {
    const { svc } = setup();
    await expect(svc.upsert(anna, ID, { values: { company: 'X' }, status: 'ready' })).rejects.toMatchObject({ status: 422 });
  });

  it('una scheda pronta va in coda per Vtiger', async () => {
    const { svc, queued } = setup();
    const r = await svc.upsert(anna, ID, { values: readyValues, status: 'ready', updatedAt: '2027-01-10T10:00:00Z' });
    expect(r.contact.crm?.status).toBe('pending');
    expect(queued).toEqual([ID]);
  });

  it('ignora campi sconosciuti e non permette di cambiare proprietario', async () => {
    const { svc } = setup();
    const r = await svc.upsert(anna, ID, { values: { company: 'A', hacker: 'x', oppMoretti: 'yes' }, ownerEmail: 'altro@x.it' });
    expect(r.contact.values).not.toHaveProperty('hacker');
    expect(r.contact.values.oppMoretti).toBe(false);
    expect(r.contact.ownerEmail).toBe(anna.email);
  });

  it('vince la modifica più recente', async () => {
    const { svc } = setup();
    await svc.upsert(anna, ID, { values: { company: 'Nuovo' }, updatedAt: '2027-01-10T12:00:00Z' });
    const old = await svc.upsert(anna, ID, { values: { company: 'Vecchio' }, updatedAt: '2027-01-10T11:00:00Z' });
    expect(old.applied).toBe(false);
    expect(old.contact.values.company).toBe('Nuovo');
  });

  it('un commerciale non vede né modifica le schede di un altro; l\'admin sì', async () => {
    const { svc } = setup();
    await svc.upsert(anna, ID, { values: { company: 'A' }, updatedAt: '2027-01-10T10:00:00Z' });
    await expect(svc.upsert(luca, ID, { values: { company: 'B' }, updatedAt: '2027-01-10T11:00:00Z' })).rejects.toBeInstanceOf(HttpError);
    expect(await svc.listMine(luca)).toEqual([]);
    const r = await svc.upsert(admin, ID, { values: { company: 'C' }, updatedAt: '2027-01-10T12:00:00Z' });
    expect(r.contact.ownerEmail).toBe(anna.email);
    expect((await svc.adminList({})).length).toBe(1);
  });

  it('non si elimina una scheda già nel CRM', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready' });
    await repo.setCrm(ID, { status: 'synced', recordId: '54x1' });
    await expect(svc.remove(anna, ID)).rejects.toMatchObject({ code: 'already_in_crm' });
  });

  it('me trova l\'utente CRM con la stessa email', async () => {
    const { svc, repo } = setup();
    repo.config = { picklists: {}, campaigns: [], updatedAt: '', assignees: [{ id: '19x7', name: 'Anna', kind: 'user', email: anna.email }] };
    expect((await svc.me(anna)).crmUserId).toBe('19x7');
  });
});

/** Vtiger finto: risponde come webservice.php e registra le chiamate. */
function fakeVtiger(existing: Record<string, string> = {}) {
  const calls: Record<string, string>[] = [];
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const params = Object.fromEntries(new URLSearchParams(init?.method === 'POST' ? String(init.body) : url.split('?')[1]));
    calls.push(params);
    const ok = (result: unknown) => new Response(JSON.stringify({ success: true, result }));
    switch (params.operation) {
      case 'getchallenge': return ok({ token: 'tok' });
      case 'login':
        if (params.accessKey !== createHash('md5').update('tokSEGRETO').digest('hex')) {
          return new Response(JSON.stringify({ success: false, error: { code: 'INVALID_USER_CREDENTIALS', message: 'no' } }));
        }
        return ok({ sessionName: 'sess1', userId: '19x12' });
      case 'query': {
        const m = params.query.match(/cf_1542 = '([^']+)'/);
        return ok(m && existing[m[1]] ? [{ id: existing[m[1]] }] : []);
      }
      case 'create': return ok({ id: params.elementType === 'Campaigns' ? '1x500' : '54x999', ...JSON.parse(params.element) });
      case 'revise': return ok(JSON.parse(params.element));
      case 'describe': return ok(params.elementType === 'Campaigns' ? { fields: [
        { name: 'campaigntype', type: { name: 'picklist', picklistValues: [{ value: 'Fiera' }, { value: 'Webinar' }] } },
        { name: 'campaignstatus', type: { name: 'picklist', picklistValues: [{ value: 'Planning' }, { value: 'Active' }] } },
      ] } : { fields: [
        { name: 'cf_1568', type: { name: 'multipicklist', picklistValues: [{ value: 'Pizza' }, { value: 'Gelato' }] } },
        { name: 'bill_country', type: { name: 'picklist', picklistValues: [{ value: '(IT) ITALIA' }, { value: '????' }] } },
        { name: 'cf_1508', type: { name: 'string' } },
      ] });
      default: return ok(null);
    }
  });
  const vt = new VtigerClient({ url: 'https://crm.example.com/vtigercrm/', username: 'app.fiere', accessKey: 'SEGRETO' }, fetchFn as any);
  return { vt, calls };
}

describe('invio a Vtiger', () => {
  it('crea il record e salva l\'id', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready', campaignName: 'Host' });
    const { vt, calls } = fakeVtiger();
    expect(await syncContact(repo, vt, ID, { importedBy: 'AppFiere 1.0.0' })).toBe('created');
    const create = calls.find((c) => c.operation === 'create')!;
    expect(create.elementType).toBe('Schedafiera');
    expect(create.sessionName).toBe('sess1');
    const el = JSON.parse(create.element);
    expect(el.cf_1508).toBe('Forno Bianchi');
    expect(el.riferimento).toBe('Forno Bianchi - Host - 2027-01-10');
    expect(el.cf_1542).toBe(ID);
    expect(el.cf_1530).toBe('1');
    expect(repo.contacts.get(ID)!.crm).toMatchObject({ status: 'synced', recordId: '54x999' });
  });

  it('su un nuovo tentativo ritrova il record già creato invece di duplicarlo', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready' });
    const { vt, calls } = fakeVtiger({ [ID]: '54x123' });
    expect(await syncContact(repo, vt, ID, { importedBy: 'x' })).toBe('updated');
    expect(calls.some((c) => c.operation === 'create')).toBe(false);
    const revised = JSON.parse(calls.find((c) => c.operation === 'revise')!.element);
    expect(revised.id).toBe('54x123');
    expect(revised.riferimento).toBeTruthy();
  });

  it('registra l\'errore se Vtiger rifiuta le credenziali', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready' });
    const vt = new VtigerClient({ url: 'https://x', username: 'u', accessKey: 'SBAGLIATA' }, fakeVtiger().vt['fetchFn']);
    await expect(syncContact(repo, vt, ID, { importedBy: 'x' })).rejects.toThrow(/INVALID_USER_CREDENTIALS/);
    expect(repo.contacts.get(ID)!.crm).toMatchObject({ status: 'error' });
  });

  it('non invia le bozze', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: { company: 'A' }, status: 'draft' });
    const { vt, calls } = fakeVtiger();
    expect(await syncContact(repo, vt, ID, { importedBy: 'x' })).toBe('skipped');
    expect(calls).toEqual([]);
  });

  it('scarica i menu a tendina dal CRM', async () => {
    const { vt } = fakeVtiger();
    const cfg = await loadCrmConfig(vt, {});
    expect(cfg.picklists).toEqual({ cf_1568: ['Pizza', 'Gelato'], bill_country: ['(IT) ITALIA'] });
  });
});

describe('fiere', () => {
  const cfg: CrmConfig = { picklists: {}, assignees: [], updatedAt: '2026-01-01T00:00:00Z', campaigns: [{ id: '1x10', name: 'Host' }] };

  it('l\'admin imposta il periodo e i telefoni lo ricevono nella configurazione', async () => {
    const { svc, repo } = setup();
    repo.config = structuredClone(cfg);
    await svc.setFairValidity('1x10', { validFrom: '2027-10-15', validTo: '2027-10-19' });
    const out = await svc.config();
    expect(out.campaigns[0]).toMatchObject({ validFrom: '2027-10-15', validTo: '2027-10-19' });
    expect(out.updatedAt > cfg.updatedAt).toBe(true);
    expect((await svc.me(anna)).configUpdatedAt).toBe(out.updatedAt);
  });

  it('rifiuta date sbagliate e campagne sconosciute; date vuote tolgono il periodo', async () => {
    const { svc, repo } = setup();
    repo.config = structuredClone(cfg);
    await expect(svc.setFairValidity('1x10', { validFrom: '2027-10-19', validTo: '2027-10-15' })).rejects.toMatchObject({ status: 422 });
    await expect(svc.setFairValidity('1x99', { validFrom: '2027-10-15', validTo: '2027-10-19' })).rejects.toMatchObject({ status: 404 });
    await svc.setFairValidity('1x10', { validFrom: '2027-10-15', validTo: '2027-10-19' });
    await svc.setFairValidity('1x10', {});
    expect((await svc.config()).campaigns[0].validFrom).toBeUndefined();
  });

  it('nuova fiera: crea la Campagna in Vtiger e salva il periodo', async () => {
    const { svc, repo, created } = setup();
    const f = await svc.createFair({ name: ' Sigep 2027 ', validFrom: '2027-01-17', validTo: '2027-01-21' });
    expect(created).toEqual(['Sigep 2027']);
    expect(f).toMatchObject({ id: '1x77', validFrom: '2027-01-17', validTo: '2027-01-21' });
    expect(repo.fairs.fairs['1x77']).toEqual({ validFrom: '2027-01-17', validTo: '2027-01-21' });
    await expect(svc.createFair({ name: '', validFrom: '2027-01-17', validTo: '2027-01-21' })).rejects.toMatchObject({ status: 422 });
  });

  it('crea la Campagna in Vtiger con tipo e stato solo se esistono nel CRM', async () => {
    const { vt, calls } = fakeVtiger();
    const r = await createCampaign(vt, { name: 'Sigep 2027', closingDate: '2027-01-21', type: 'Fiera' });
    expect(r).toEqual({ id: '1x500', name: 'Sigep 2027' });
    const el = JSON.parse(calls.find((c) => c.operation === 'create')!.element);
    expect(el).toEqual({ campaignname: 'Sigep 2027', closingdate: '2027-01-21', assigned_user_id: '19x12', campaigntype: 'Fiera', campaignstatus: 'Active' });
    const { vt: vt2, calls: calls2 } = fakeVtiger();
    await createCampaign(vt2, { name: 'X', closingDate: '2027-01-21', type: 'Fiera internazionale' });
    expect(JSON.parse(calls2.find((c) => c.operation === 'create')!.element)).not.toHaveProperty('campaigntype');
  });
});
