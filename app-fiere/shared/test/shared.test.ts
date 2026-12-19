import { describe, expect, it } from 'vitest';
import {
  autoFair, buildRiferimento, computeStats, contactsToCsv, sortFairs, validateValidity, FIELD_BY_KEY, getOptions, newContactValues, stateAfterCountryChange,
  toggleMulti, toVtigerRecord, validateContact, type Contact,
} from '../src';

function contact(values: Contact['values'], extra: Partial<Contact> = {}): Contact {
  return {
    id: '11111111-2222-3333-4444-555555555555', values, status: 'ready', campaignName: 'Host 2027',
    ownerEmail: 'a@x.it', ownerName: 'Anna', createdAt: '2027-01-10T10:00:00Z', updatedAt: '2027-01-10T10:00:00Z', ...extra,
  };
}

const complete = {
  ...newContactValues({ campaignId: '1x10', assigneeId: '19x5', today: new Date(2027, 0, 10) }),
  privacyNotice: 'Si', marketingConsent: 'No', company: 'Pizzeria Da Mario', firstName: 'Mario', lastName: 'Rossi',
  email: 'mario@example.com', country: '(IT) ITALIA', productLines: ['iDeck', 'serieF'], oppMoretti: true,
};

describe('validazione', () => {
  it('una bozza vuota è valida, una scheda pronta no', () => {
    expect(validateContact({}, 'draft')).toEqual({});
    const errs = validateContact({}, 'ready');
    expect(errs.company).toBe('required');
    expect(errs.productLines).toBe('required');
    expect(errs.phone).toBeUndefined();
  });
  it('scheda completa valida', () => {
    expect(validateContact(complete, 'ready')).toEqual({});
  });
  it('formati controllati anche in bozza', () => {
    expect(validateContact({ email: 'mario@', locations: '3a' }, 'draft')).toEqual({ email: 'email', locations: 'number' });
  });
});

describe('opzioni', () => {
  it('provincia dipende dalla nazione', () => {
    const state = FIELD_BY_KEY.state;
    expect(getOptions(state, null, { country: '(IT) ITALIA' })).toContain('RM');
    expect(getOptions(state, null, { country: '(US) STATI UNITI D\'AMERICA' })).toContain('NY');
    expect(getOptions(state, null, { country: '(ES) SPAGNA' })).toEqual(['EE']);
    expect(stateAfterCountryChange('(ES) SPAGNA', 'RM')).toBe('EE');
    expect(stateAfterCountryChange('(IT) ITALIA', 'EE')).toBeNull();
  });
  it('nasconde i doppioni ma non il valore già salvato', () => {
    const f = FIELD_BY_KEY.competitors;
    expect(getOptions(f, null, {})).not.toContain('OEM ALI');
    expect(getOptions(f, null, { competitors: ['OEM ALI'] })).toContain('OEM ALI');
  });
  it('usa i valori del CRM quando presenti', () => {
    expect(getOptions(FIELD_BY_KEY.sectors, { picklists: { cf_1568: ['Pizza', 'Gelato'] }, campaigns: [], assignees: [], updatedAt: '' })).toEqual(['Pizza', 'Gelato']);
  });
  it('valori esclusivi', () => {
    expect(toggleMulti('cf_1564', ['UNOX', 'RATIONAL'], 'Nessuno')).toEqual(['Nessuno']);
    expect(toggleMulti('cf_1564', ['Nessuno'], 'UNOX')).toEqual(['UNOX']);
    expect(toggleMulti('cf_1564', ['UNOX'], 'UNOX')).toEqual([]);
  });
});

describe('record Vtiger', () => {
  it('converte i tipi come richiesto dal webservice', () => {
    const rec = toVtigerRecord(contact(complete), { importedBy: 'AppFiere 1.0.0', riferimentoTemplate: '{campaign} - {company}' });
    expect(rec.cf_1130).toBe('iDeck |##| serieF');
    expect(rec.cf_1530).toBe('1');
    expect(rec.cf_1532).toBe('0');
    expect(rec.cf_1554).toBe('1x10');
    expect(rec.assigned_user_id).toBe('19x5');
    expect(rec.cf_1525).toBe('2027-01-10');
    expect(rec.cf_1540).toBe('Da Gestire');
    expect(rec.cf_1542).toBe('11111111-2222-3333-4444-555555555555');
    expect(rec.cf_1538).toBe('AppFiere 1.0.0');
    expect(rec.riferimento).toBe('Host 2027 - Pizzeria Da Mario');
  });
  it('Riferimento generato dall\'app con il formato predefinito', () => {
    expect(toVtigerRecord(contact(complete), { importedBy: 'x' }).riferimento).toBe('Pizzeria Da Mario - Host 2027 - 2027-01-10');
    expect(buildRiferimento({ id: 'x', values: { date: '2027-01-10' }, campaignName: 'Host' })).toBe('Host - 2027-01-10');
  });
});

describe('statistiche e CSV', () => {
  it('conta per fiera, prodotto e azioni, escludendo le eliminate', () => {
    const s = computeStats([contact(complete), contact({ ...complete, productLines: ['iDeck'] }), contact(complete, { deleted: true })]);
    expect(s.total).toBe(2);
    expect(s.byProductLine[0]).toEqual({ key: 'iDeck', count: 2 });
    expect(s.actions.oppMoretti).toBe(2);
    expect(s.byCampaign).toEqual([{ key: 'Host 2027', count: 2 }]);
  });
  it('CSV con separatore ; e protezione formule', () => {
    const csv = contactsToCsv([contact({ ...complete, notes: '=SOMMA(1;2)', company: 'A "B"' })]);
    expect(csv.startsWith('\uFEFFCampagna;Data;')).toBe(true);
    expect(csv).toContain(`"'=SOMMA(1;2)"`);
    expect(csv).toContain('"A ""B"""');
    expect(csv).toContain('Host 2027');
  });
});

describe('fiere con validità', () => {
  const fairs = [
    { id: 'a', name: 'Host', validFrom: '2027-10-15', validTo: '2027-10-19' },
    { id: 'b', name: 'Sigep', validFrom: '2027-01-17', validTo: '2027-01-21' },
    { id: 'c', name: 'Roadshow gennaio', validFrom: '2027-01-01', validTo: '2027-01-31' },
    { id: 'd', name: 'Senza date' },
  ];
  it('seleziona la fiera in corso, la più specifica se si sovrappongono', () => {
    expect(autoFair(fairs, '2027-10-15')?.id).toBe('a');
    expect(autoFair(fairs, '2027-10-19')?.id).toBe('a');
    expect(autoFair(fairs, '2027-01-18')?.id).toBe('b');
    expect(autoFair(fairs, '2027-01-25')?.id).toBe('c');
    expect(autoFair(fairs, '2027-03-01')).toBeUndefined();
  });
  it('ordina: in corso, prossime, poi le altre', () => {
    expect(sortFairs(fairs, '2027-01-25').map((f) => f.id)).toEqual(['c', 'a', 'b', 'd']);
  });
  it('controlla le date', () => {
    expect(validateValidity('2027-01-10', '2027-01-12')).toBeNull();
    expect(validateValidity('2027-01-12', '2027-01-10')).toBe('range');
    expect(validateValidity('2027-02-30', '2027-03-01')).toBe('date');
  });
});
