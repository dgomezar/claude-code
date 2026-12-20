import { buildMime } from '../src/lib/mailer';
import { describe, expect, it } from 'vitest';
import type { Campaign, Goals, KnownUser, PrivacyNotice } from '@app-fiere/shared';
import { callerFromClaims, parseListClaim } from '../src/lib/auth';
import type { Repo, StoredContact } from '../src/lib/repo';
import { HttpError, Service } from '../src/lib/service';

class MemRepo implements Repo {
  contacts = new Map<string, StoredContact>();
  fairs = new Map<string, Campaign & { updatedAt: string }>();
  fairsChanged = '';
  async getContact(id: string) { return structuredClone(this.contacts.get(id)); }
  async putContact(c: StoredContact) { this.contacts.set(c.id, structuredClone(c)); }
  async listByOwner(email: string, since?: string) {
    return [...this.contacts.values()].filter((c) => c.ownerEmail === email && (!since || c.serverUpdatedAt > since));
  }
  async listAll() { return [...this.contacts.values()]; }
  async markExported(ids: string[], at: string) {
    for (const id of ids) { const c = this.contacts.get(id)!; c.exportedAt = at; c.serverUpdatedAt = at; }
  }
  async listFairs() {
    const all = [...this.fairs.values()];
    const max = all.reduce((m, f) => (f.updatedAt > m ? f.updatedAt : m), this.fairsChanged);
    return { fairs: all.map(({ updatedAt: _u, ...f }) => f), updatedAt: max };
  }
  async putFair(c: Campaign) { this.fairs.set(c.id, { ...c, updatedAt: new Date().toISOString() }); }
  async deleteFair(id: string) { this.fairs.delete(id); this.fairsChanged = new Date().toISOString(); }
  privacy?: PrivacyNotice;
  async getPrivacy() { return structuredClone(this.privacy); }
  async putPrivacy(p: PrivacyNotice) { this.privacy = structuredClone(p); this.fairsChanged = ''; }
  goals: Goals = { default: 0, byEmail: {} };
  users = new Map<string, KnownUser>();
  async getGoals() { return structuredClone(this.goals); }
  async putGoal(email: string, goal: number | null) {
    if (email === '*') this.goals.default = goal ?? 0;
    else if (goal === null) delete this.goals.byEmail[email];
    else this.goals.byEmail[email] = goal;
  }
  async listUsers() { return [...this.users.values()]; }
  async getUser(email: string) { return this.users.get(email); }
  async putUser(u: KnownUser) { this.users.set(u.email, u); }
}

const ID = '0b9f8c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';
const ID2 = '1b9f8c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';
const anna = { email: 'anna@morettiforni.com', name: 'Anna', isAdmin: false };
const luca = { email: 'luca@morettiforni.com', name: 'Luca', isAdmin: false };
const admin = { email: 'boss@morettiforni.com', name: 'Boss', isAdmin: true };
const readyValues = {
  campaign: 'f1', date: '2027-01-10', privacyNotice: 'Si', marketingConsent: 'Si', company: 'Forno Bianchi',
  firstName: 'Paolo', lastName: 'Bianchi', email: 'paolo@bianchi.it', country: '(IT) ITALIA', productLines: ['iDeck'],
  oppMoretti: true,
};

function setup() {
  const repo = new MemRepo();
  return { repo, svc: new Service(repo) };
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
  it('una bozza si salva anche incompleta', async () => {
    const { svc } = setup();
    const r = await svc.upsert(anna, ID, { values: { company: 'Bozza srl' }, status: 'draft', updatedAt: '2027-01-10T10:00:00Z' });
    expect(r.applied).toBe(true);
    expect(r.contact.ownerEmail).toBe(anna.email);
  });

  it('salva la firma valida e scarta quella non valida', async () => {
    const svc = new Service(new MemRepo());
    const signature = { paths: ['M1 1 L20 30'], width: 300, height: 150, signedAt: '2027-01-10T10:00:00Z' };
    const ok = await svc.upsert(anna, ID, { values: { company: 'A' }, status: 'draft', signature });
    expect(ok.contact.signature?.paths).toEqual(['M1 1 L20 30']);
    const bad = await svc.upsert(anna, ID, { values: { company: 'A' }, status: 'draft', signature: { ...signature, paths: ['<x>'] } });
    expect(bad.contact.signature).toBeUndefined();
  });

  it('una scheda completa con campi mancanti viene rifiutata', async () => {
    const { svc } = setup();
    await expect(svc.upsert(anna, ID, { values: { company: 'X' }, status: 'ready' })).rejects.toMatchObject({ status: 422 });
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

  it("un commerciale non vede né modifica le schede di un altro; l'admin sì", async () => {
    const { svc } = setup();
    await svc.upsert(anna, ID, { values: { company: 'A' }, updatedAt: '2027-01-10T10:00:00Z' });
    await expect(svc.upsert(luca, ID, { values: { company: 'B' }, updatedAt: '2027-01-10T11:00:00Z' })).rejects.toBeInstanceOf(HttpError);
    expect(await svc.listMine(luca)).toEqual([]);
    const r = await svc.upsert(admin, ID, { values: { company: 'C' }, updatedAt: '2027-01-10T12:00:00Z' });
    expect(r.contact.ownerEmail).toBe(anna.email);
    expect((await svc.adminList({})).length).toBe(1);
  });
});

describe('export CSV', () => {
  it('esporta solo le complete non ancora esportate, poi le segna', async () => {
    const { svc, repo } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready', campaignName: 'Host', updatedAt: '2026-12-01T10:00:00Z' });
    await svc.upsert(luca, ID2, { values: { company: 'Bozza' }, status: 'draft', updatedAt: '2026-12-01T10:00:00Z' });

    const first = await svc.exportCsv({});
    expect(first.count).toBe(1);
    expect(first.csv).toContain('Forno Bianchi - Host - 2027-01-10');
    expect(first.csv).not.toContain('Bozza');
    expect(repo.contacts.get(ID)!.exportedAt).toBeTruthy();

    // Il telefono di Anna riceve la data di export alla prossima sincronizzazione.
    const mine = await svc.listMine(anna, '2026-12-01T10:00:01Z');
    expect(mine[0].exportedAt).toBeTruthy();

    expect((await svc.exportCsv({})).count).toBe(0);
    expect((await svc.exportCsv({ scope: 'all' })).count).toBe(1);
    expect((await svc.adminStats({})).byExport).toEqual({ new: 0, exported: 1, modified: 0 });
  });

  it("via email: va all'indirizzo dell'admin loggato e segna come esportate solo se l'invio riesce", async () => {
    const repo = new MemRepo();
    const sent: any[] = [];
    let fail = true;
    const svc = new Service(repo, { send: async (m) => { if (fail) throw new Error('ses down'); sent.push(m); } });
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready', updatedAt: '2026-12-01T10:00:00Z' });
    await expect(svc.emailCsv(admin, {})).rejects.toThrow('ses down');
    expect(repo.contacts.get(ID)!.exportedAt).toBeUndefined();
    fail = false;
    const r = await svc.emailCsv(admin, {});
    expect(r).toEqual({ count: 1, sentTo: admin.email });
    expect(sent[0].to).toBe(admin.email);
    expect(sent[0].attachment.content).toContain('Forno Bianchi');
    expect(repo.contacts.get(ID)!.exportedAt).toBeTruthy();
    expect((await svc.emailCsv(admin, {})).count).toBe(0);
    expect(sent.length).toBe(1);
  });

  it('senza mittente configurato l\'invio email risponde 503', async () => {
    await expect(setup().svc.emailCsv(admin, {})).rejects.toMatchObject({ status: 503 });
  });

  it('il messaggio MIME contiene testo e allegato in base64', () => {
    const mime = buildMime('App <a@b.it>', { to: 'x@y.it', subject: 'Schede – export', text: 'ciao', attachment: { filename: 'f.csv', contentType: 'text/csv', content: 'a;b' } }, 'BND');
    expect(mime).toContain('Subject: =?UTF-8?B?');
    expect(mime).toContain('filename="f.csv"');
    expect(mime).toContain(Buffer.from('a;b').toString('base64'));
    expect(mime.trim().endsWith('--BND--')).toBe(true);
  });

  it("una scheda modificata dopo l'export torna nel CSV successivo e conserva la data di export", async () => {
    const { svc } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready', updatedAt: '2026-12-01T10:00:00Z' });
    await svc.exportCsv({});
    const r = await svc.upsert(anna, ID, { values: { ...readyValues, phone: '123' }, status: 'ready', updatedAt: new Date(Date.now() + 1000).toISOString() });
    expect(r.contact.exportedAt).toBeTruthy();
    expect((await svc.adminList({ exportState: 'modified' })).length).toBe(1);
    expect((await svc.exportCsv({})).count).toBe(1);
  });

  it('filtra per fiera', async () => {
    const { svc } = setup();
    await svc.upsert(anna, ID, { values: readyValues, status: 'ready' });
    await svc.upsert(anna, ID2, { values: { ...readyValues, campaign: 'f2' }, status: 'ready' });
    expect((await svc.exportCsv({ campaign: 'f2' })).count).toBe(1);
  });
});

describe('fiere', () => {
  it("l'admin crea e modifica una fiera; i telefoni vedono che la configurazione è cambiata", async () => {
    const { svc } = setup();
    const before = (await svc.me(anna)).configUpdatedAt;
    const f = await svc.createFair({ name: ' Host 2027 ', validFrom: '2027-10-15', validTo: '2027-10-19' });
    expect(f).toMatchObject({ name: 'Host 2027', validFrom: '2027-10-15', validTo: '2027-10-19' });
    const after = (await svc.me(anna)).configUpdatedAt!;
    expect(after > (before ?? '')).toBe(true);
    await svc.updateFair(f.id, { name: 'Host 2027', validFrom: '2027-10-16', validTo: '2027-10-20' });
    expect((await svc.config()).campaigns[0].validFrom).toBe('2027-10-16');
  });

  it('rifiuta nome vuoto, nome doppio, date sbagliate', async () => {
    const { svc } = setup();
    await svc.createFair({ name: 'Host', validFrom: '2027-10-15', validTo: '2027-10-19' });
    await expect(svc.createFair({ name: '', validFrom: '2027-10-15', validTo: '2027-10-19' })).rejects.toMatchObject({ status: 422 });
    await expect(svc.createFair({ name: 'host', validFrom: '2027-10-15', validTo: '2027-10-19' })).rejects.toMatchObject({ code: 'duplicate_name' });
    await expect(svc.createFair({ name: 'X', validFrom: '2027-10-19', validTo: '2027-10-15' })).rejects.toMatchObject({ status: 422 });
    await expect(svc.updateFair('nope', { name: 'X', validFrom: '2027-10-15', validTo: '2027-10-19' })).rejects.toMatchObject({ status: 404 });
  });

  it('una fiera con schede non si elimina', async () => {
    const { svc } = setup();
    const f = await svc.createFair({ name: 'Host', validFrom: '2027-10-15', validTo: '2027-10-19' });
    await svc.upsert(anna, ID, { values: { ...readyValues, campaign: f.id }, status: 'ready' });
    await expect(svc.deleteFair(f.id)).rejects.toMatchObject({ code: 'fair_in_use' });
    const empty = await svc.createFair({ name: 'Vuota', validFrom: '2027-10-15', validTo: '2027-10-19' });
    await svc.deleteFair(empty.id);
    expect((await svc.config()).campaigns.map((c) => c.name)).toEqual(['Host']);
  });
});

describe('obiettivi e classifica', () => {
  const ID3 = '2b9f8c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';
  const ID4 = '3b9f8c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';
  const day = '2027-01-10';
  it("obiettivo generale e personale; il telefono riceve i conteggi degli altri senza nomi", async () => {
    const { svc } = setup();
    await svc.setGoal({ email: '*', goal: 10 });
    await svc.setGoal({ email: 'Luca@MorettiForni.com', goal: 20 });
    await svc.upsert(anna, ID, { values: { company: 'A', date: day }, status: 'draft' });
    await svc.upsert(luca, ID2, { values: { company: 'B', date: day }, status: 'draft' });
    await svc.upsert(luca, ID3, { values: { company: 'C', date: day }, status: 'draft' });
    await svc.upsert(luca, ID4, { values: { company: 'D', date: '2027-01-09' }, status: 'draft' });
    const pa = await svc.progress(anna, day);
    expect(pa).toEqual({ day, goal: 10, mine: 1, others: [2] });
    expect(JSON.stringify(pa)).not.toContain('luca');
    expect((await svc.progress(luca, day)).goal).toBe(20);
    await expect(svc.progress(anna, 'ieri')).rejects.toMatchObject({ status: 400 });
  });
  it("l'admin vede tutti gli utenti, anche chi ha fatto login senza schede", async () => {
    const { svc } = setup();
    await svc.me(admin);
    await svc.setGoal({ email: '*', goal: 5 });
    await svc.upsert(anna, ID, { values: { ...readyValues, date: day }, status: 'ready' });
    const { users } = await svc.adminUsers(day);
    expect(users.map((u) => [u.email, u.today, u.total, u.ready, u.goal])).toEqual([
      [anna.email, 1, 1, 1, 5],
      [admin.email, 0, 0, 0, 5],
    ]);
    await expect(svc.setGoal({ email: 'non-email', goal: 3 })).rejects.toMatchObject({ status: 422 });
    await expect(svc.setGoal({ email: '*', goal: -1 })).rejects.toMatchObject({ status: 422 });
    await svc.setGoal({ email: anna.email, goal: 8 });
    await svc.setGoal({ email: anna.email, goal: null });
    expect((await svc.adminUsers(day)).goals.byEmail).toEqual({});
  });
});

describe('testo privacy', () => {
  it("l'admin salva il testo nelle tre lingue; la configurazione cambia data e la scheda ricorda la versione", async () => {
    const { svc } = setup();
    const before = (await svc.config()).updatedAt;
    await expect(svc.setPrivacy({ text: { it: 'Testo', en: 'Text' } })).rejects.toMatchObject({ status: 422 });
    const p = await svc.setPrivacy({ title: { it: 'Informativa', en: 'Notice', es: 'Aviso' }, text: { it: ' Testo IT ', en: 'Text EN', es: 'Texto ES' } });
    expect(p.text.it).toBe('Testo IT');
    const cfg = await svc.config();
    expect(cfg.privacy?.text.es).toBe('Texto ES');
    expect(cfg.updatedAt > before).toBe(true);
    const r = await svc.upsert(anna, ID, { values: { company: 'A' }, status: 'draft', privacyVersion: p.updatedAt });
    expect(r.contact.privacyVersion).toBe(p.updatedAt);
  });
});
