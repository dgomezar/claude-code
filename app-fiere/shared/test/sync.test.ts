import { describe, expect, it } from 'vitest';
import { mergeRemote, type Contact, type LocalContact } from '../src';

const base: Contact = {
  id: 'a', values: { company: 'Server' }, status: 'ready', ownerEmail: 'x', ownerName: 'X',
  createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T10:00:00Z', crm: { status: 'synced', recordId: '54x1' },
};

describe('mergeRemote', () => {
  it('scheda nuova dal server', () => {
    expect(mergeRemote(undefined, base)).toMatchObject({ values: { company: 'Server' }, dirty: false });
  });
  it('risposta a un invio senza modifiche intermedie: prende il server', () => {
    const local: LocalContact = { ...base, values: { company: 'Locale' }, dirty: true };
    expect(mergeRemote(local, base, base.updatedAt)).toMatchObject({ values: { company: 'Server' }, dirty: false });
  });
  it('modificata di nuovo durante l\'invio: resta la versione locale ma con lo stato CRM del server', () => {
    const local: LocalContact = { ...base, values: { company: 'Locale 2' }, updatedAt: '2027-01-01T10:05:00Z', dirty: true, crm: { status: 'none' } };
    const r = mergeRemote(local, base, '2027-01-01T10:00:00Z')!;
    expect(r.values.company).toBe('Locale 2');
    expect(r.dirty).toBe(true);
    expect(r.crm?.recordId).toBe('54x1');
  });
  it('modifica locale più vecchia di quella sul server: vince il server', () => {
    const local: LocalContact = { ...base, values: { company: 'Vecchia' }, updatedAt: '2027-01-01T09:00:00Z', dirty: true };
    expect(mergeRemote(local, base)!.values.company).toBe('Server');
  });
  it('eliminata sul server', () => {
    expect(mergeRemote({ ...base }, { ...base, deleted: true })).toBeNull();
  });
});
