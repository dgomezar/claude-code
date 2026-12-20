import { FIELDS } from './fields';
import { buildRiferimento, MULTISELECT_SEPARATOR } from './reference';
import type { Campaign, Contact } from './types';

/** Etichette dei campi come appaiono nel CRM: così nell'import di Vtiger le colonne si abbinano subito. */
export const CRM_LABELS: Record<string, string> = {
  campaign: 'Campagna', date: 'Data', privacyNotice: 'Presa visione privacy',
  marketingConsent: 'Consenso trattamento dati finalità marketing', company: 'Ragione Sociale', firstName: 'Nome',
  lastName: 'Cognome', email: 'Email', phone: 'Telefono', role: 'Ruolo', category: 'Categoria', country: 'Nazione',
  state: 'Provincia', city: 'Città', zip: 'CAP', address: 'Indirizzo', productLines: 'Linea Prodotto',
  oppMoretti: 'Opportunità Moretti Forni', oppPartner: 'Opportunità Partner', ticket: 'Ticket', sendInfo: 'Invio info',
  roadToSmartBaking: 'RoadToSmartBaking', notes: 'Note', fairStatus: 'Stato Fiera', sectors: 'Settori in cui opera',
  ovenTypes: 'Tipologia di forni', locations: 'Numero sedi', showroom: 'Showroom', service: 'Service',
  competitors: 'Competitor presenti', otherBrands: 'Brand non competitors di riferimento',
};

function cell(v: string): string {
  // Il ";" è il separatore che Excel usa in Italia/Spagna. Si protegge anche dalle formule (=, +, -, @).
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV per l'import in Vtiger (modulo Schedafiera). Colonne: i campi del form con le etichette del CRM,
 * poi Riferimento, Assegnato a (nome del commerciale), ImportatoDa, IdImportato e alcune colonne informative.
 */
export function contactsToCsv(contacts: Contact[], ctx: { campaigns?: Campaign[]; importedBy?: string } = {}): string {
  const campaignName = new Map((ctx.campaigns ?? []).map((c) => [c.id, c.name]));
  const header = [
    ...FIELDS.map((f) => CRM_LABELS[f.key] ?? f.key),
    'Riferimento', 'Assegnato a', 'ImportatoDa', 'IdImportato', 'Firma privacy', 'Data firma', 'Versione informativa',
    'Email commerciale', 'Stato scheda', 'Ultima modifica',
  ];
  const rows = contacts.filter((c) => !c.deleted).map((c) => {
    const name = c.campaignName || campaignName.get(String(c.values.campaign ?? '')) || '';
    const fields = FIELDS.map((f) => {
      const v = c.values[f.key];
      if (f.type === 'checkbox') return v === true ? '1' : '0';
      if (Array.isArray(v)) return v.join(MULTISELECT_SEPARATOR);
      if (typeof v !== 'string') return '';
      if (f.type === 'campaign') return name;
      return v;
    });
    return [
      ...fields,
      buildRiferimento({ ...c, campaignName: name }), c.ownerName, ctx.importedBy ?? 'AppFiere', c.id,
      c.signature ? 'Si' : 'No', c.signature?.signedAt ?? '', c.privacyVersion ?? 'provvisoria',
      c.ownerEmail, c.status === 'ready' ? 'Completa' : 'Bozza', c.updatedAt,
    ];
  });
  // BOM UTF-8 iniziale: Excel e Vtiger leggono correttamente gli accenti.
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
