import { describe, expect, it } from 'vitest';
import {
  rank,
  normalizeCustomValue,
  pointsToPath, sanitizeSignature, signatureToSvg,
  autoFair, buildRiferimento, computeStats, contactsToCsv, exportState, FIELD_BY_KEY, getOptions, needsExport,
  newContactValues, sortFairs, stateAfterCountryChange, toggleMulti, validateContact, validateValidity, type Contact,
} from '../src';

function contact(values: Contact['values'], extra: Partial<Contact> = {}): Contact {
  return {
    id: '11111111-2222-3333-4444-555555555555', values, status: 'ready', campaignName: 'Host 2027',
    ownerEmail: 'a@x.it', ownerName: 'Anna', createdAt: '2027-01-10T10:00:00Z', updatedAt: '2027-01-10T10:00:00Z', ...extra,
  };
}

const complete = {
  ...newContactValues({ campaignId: 'f1', today: new Date(2027, 0, 10) }),
  privacyNotice: 'Si', marketingConsent: 'No', company: 'Pizzeria Da Mario', firstName: 'Mario', lastName: 'Rossi',
  email: 'mario@example.com', country: '(IT) ITALIA', productLines: ['iDeck', 'serieF'], oppMoretti: true,
};

describe('validazione', () => {
  it('una bozza vuota è valida, una scheda completa no', () => {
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
    expect(getOptions(state, { country: '(IT) ITALIA' })).toContain('RM');
    expect(getOptions(state, { country: "(US) STATI UNITI D'AMERICA" })).toContain('NY');
    expect(getOptions(state, { country: '(ES) SPAGNA' })).toEqual(['EE']);
    expect(stateAfterCountryChange('(ES) SPAGNA', 'RM')).toBe('EE');
    expect(stateAfterCountryChange('(IT) ITALIA', 'EE')).toBeNull();
  });
  it('nasconde i doppioni ma non il valore già salvato', () => {
    const f = FIELD_BY_KEY.competitors;
    expect(getOptions(f, {})).not.toContain('OEMALI');
    expect(getOptions(f, {})).toContain('OEM ALI');
    expect(getOptions(f, { competitors: ['OEMALI'] })).toContain('OEMALI');
  });
  it('valori esclusivi', () => {
    expect(toggleMulti('cf_1564', ['UNOX', 'RATIONAL'], 'Nessuno')).toEqual(['Nessuno']);
    expect(toggleMulti('cf_1564', ['Nessuno'], 'UNOX')).toEqual(['UNOX']);
    expect(toggleMulti('cf_1564', ['UNOX'], 'UNOX')).toEqual([]);
  });
});

describe('Riferimento', () => {
  it("generato dall'app con il formato predefinito, senza parti vuote", () => {
    expect(buildRiferimento(contact(complete))).toBe('Pizzeria Da Mario - Host 2027 - 2027-01-10');
    expect(buildRiferimento({ id: 'x', values: { date: '2027-01-10' }, campaignName: 'Host' })).toBe('Host - 2027-01-10');
  });
});

describe('export', () => {
  it("nuova, esportata, modificata dopo l'export", () => {
    expect(exportState({ updatedAt: '2027-01-10T10:00:00Z' })).toBe('new');
    expect(exportState({ updatedAt: '2027-01-10T10:00:00Z', exportedAt: '2027-01-11T08:00:00Z' })).toBe('exported');
    expect(exportState({ updatedAt: '2027-01-12T10:00:00Z', exportedAt: '2027-01-11T08:00:00Z' })).toBe('modified');
  });
  it('si esportano solo le schede complete non ancora esportate o modificate', () => {
    expect(needsExport(contact(complete))).toBe(true);
    expect(needsExport(contact(complete, { status: 'draft' }))).toBe(false);
    expect(needsExport(contact(complete, { exportedAt: '2027-01-11T00:00:00Z' }))).toBe(false);
    expect(needsExport(contact(complete, { deleted: true }))).toBe(false);
  });
});

describe('statistiche e CSV', () => {
  it('conta per fiera, prodotto, azioni ed export, escludendo le eliminate', () => {
    const s = computeStats([contact(complete), contact({ ...complete, productLines: ['iDeck'] }), contact(complete, { deleted: true })]);
    expect(s.total).toBe(2);
    expect(s.byProductLine[0]).toEqual({ key: 'iDeck', count: 2 });
    expect(s.actions.oppMoretti).toBe(2);
    expect(s.byCampaign).toEqual([{ key: 'Host 2027', count: 2 }]);
    expect(s.byExport).toEqual({ new: 2, exported: 0, modified: 0 });
  });
  it('CSV pronto per l\'import in Vtiger', () => {
    const csv = contactsToCsv([contact({ ...complete, notes: 'x' })]);
    expect(csv.startsWith('\uFEFFCampagna;Data;')).toBe(true);
    const [head, row] = csv.slice(1).split('\r\n').map((l) => l.split(';'));
    const col = (name: string) => row[head.indexOf(name)];
    expect(col('Campagna')).toBe('Host 2027');
    expect(col('Linea Prodotto')).toBe('iDeck |##| serieF');
    expect(col('Opportunità Moretti Forni')).toBe('1');
    expect(col('Opportunità Partner')).toBe('0');
    expect(col('Riferimento')).toBe('Pizzeria Da Mario - Host 2027 - 2027-01-10');
    expect(col('Assegnato a')).toBe('Anna');
    expect(col('IdImportato')).toBe('11111111-2222-3333-4444-555555555555');
    expect(col('Stato Fiera')).toBe('Da Gestire');
  });
  it('CSV: virgolette e protezione dalle formule', () => {
    const csv = contactsToCsv([contact({ ...complete, notes: '=SOMMA(1;2)', company: 'A "B"' })]);
    expect(csv).toContain(`"'=SOMMA(1;2)"`);
    expect(csv).toContain('"A ""B"" - Host 2027 - 2027-01-10"');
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

describe('firma privacy', () => {
  const sig = { paths: [pointsToPath([{ x: 1.4, y: 2.6 }, { x: 10, y: 20 }])], width: 300, height: 150, signedAt: '2026-12-19T10:00:00Z' };
  it('converte i punti in tratti e accetta una firma valida', () => {
    expect(sig.paths[0]).toBe('M1 3 L10 20');
    expect(sanitizeSignature(sig)).toEqual({ ...sig, signedAt: '2026-12-19T10:00:00.000Z' });
  });
  it('rifiuta firme non valide o troppo grandi', () => {
    expect(sanitizeSignature(undefined)).toBeUndefined();
    expect(sanitizeSignature({ ...sig, paths: ['<script>'] })).toBeUndefined();
    expect(sanitizeSignature({ ...sig, paths: [] })).toBeUndefined();
    expect(sanitizeSignature({ ...sig, width: 0 })).toBeUndefined();
    expect(sanitizeSignature({ ...sig, paths: Array(400).fill('M1 1' + ' L1000 1000'.repeat(20)) })).toBeUndefined();
  });
  it('nel CSV compare solo "Firma privacy" e la data', () => {
    const c = { id: 'x', values: {}, status: 'ready' as const, ownerEmail: 'a@b.c', ownerName: 'A', createdAt: '', updatedAt: '', signature: sig };
    const [head, row] = contactsToCsv([c]).replace('\uFEFF', '').trim().split('\r\n');
    const h = head.split(';'), r = row.split(';');
    expect(r[h.indexOf('Firma privacy')]).toBe('Si');
    expect(r[h.indexOf('Data firma')]).toBe(sig.signedAt);
    expect(row).not.toContain('M1 3');
    expect(signatureToSvg(sig)).toContain('<path d="M1 3 L10 20"/>');
  });
});

describe('nomi aggiunti a mano e valori frequenti', () => {
  it('normalizza il nome e lo mantiene tra le opzioni', () => {
    expect(normalizeCustomValue('  forni  rossi |##| x; ')).toBe('FORNI ROSSI X');
    const f = FIELD_BY_KEY.competitors;
    expect(getOptions(f, { competitors: ['FORNI ROSSI'] })).toContain('FORNI ROSSI');
    expect(getOptions(FIELD_BY_KEY.category, { category: 'INVENTATA' })).not.toContain('INVENTATA');
  });
  it('le categorie frequenti esistono nella lista', () => {
    for (const v of FIELD_BY_KEY.category.featured ?? []) expect(FIELD_BY_KEY.category.options).toContain(v);
  });
});

describe('stati USA', () => {
  it('ci sono tutti i 50 stati più DC', () => {
    const us = getOptions(FIELD_BY_KEY.state, { country: "(US) STATI UNITI D'AMERICA" });
    expect(us.length).toBe(51);
    for (const s of ['CA', 'PA', 'MI', 'DC']) expect(us).toContain(s);
  });
});

describe('classifica', () => {
  it('posizione, partecipanti e quante ne mancano', () => {
    expect(rank(5, [8, 5, 2], 10)).toEqual({ position: 2, participants: 4, remaining: 5, reached: false });
    expect(rank(12, [8], 10)).toEqual({ position: 1, participants: 2, remaining: 0, reached: true });
    expect(rank(0, [], 0)).toEqual({ position: 1, participants: 1, remaining: 0, reached: false });
  });
});
