import { FIELDS } from './fields';
import { MULTISELECT_SEPARATOR } from './vtiger';
import type { Assignee, Campaign, Contact } from './types';

/** Etichette dei campi come appaiono nel CRM: così il CSV si importa in Vtiger senza rinominare colonne. */
export const CRM_LABELS: Record<string, string> = {
  campaign: 'Campagna', date: 'Data', privacyNotice: 'Presa visione privacy',
  marketingConsent: 'Consenso trattamento dati finalità marketing', company: 'Ragione Sociale', firstName: 'Nome',
  lastName: 'Cognome', email: 'Email', phone: 'Telefono', role: 'Ruolo', category: 'Categoria', country: 'Nazione',
  state: 'Provincia', city: 'Città', zip: 'CAP', address: 'Indirizzo', productLines: 'Linea Prodotto',
  oppMoretti: 'Opportunità Moretti Forni', oppPartner: 'Opportunità Partner', ticket: 'Ticket', sendInfo: 'Invio info',
  roadToSmartBaking: 'RoadToSmartBaking', notes: 'Note', fairStatus: 'Stato Fiera', sectors: 'Settori in cui opera',
  ovenTypes: 'Tipologia di forni', locations: 'Numero sedi', showroom: 'Showroom', service: 'Service',
  competitors: 'Competitor presenti', otherBrands: 'Brand non competitors di riferimento', assignedTo: 'Assegnato a',
};

function cell(v: string): string {
  // Il ";" è il separatore che Excel usa in Italia/Spagna. Si protegge anche dalle formule (=, +, -, @).
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function contactsToCsv(contacts: Contact[], ctx: { campaigns?: Campaign[]; assignees?: Assignee[] } = {}): string {
  const campaignName = new Map((ctx.campaigns ?? []).map((c) => [c.id, c.name]));
  const assigneeName = new Map((ctx.assignees ?? []).map((a) => [a.id, a.name]));
  const header = [...FIELDS.map((f) => CRM_LABELS[f.key] ?? f.key), 'IdImportato', 'Commerciale', 'Stato scheda', 'Stato CRM', 'Id CRM', 'Ultima modifica'];
  const rows = contacts.filter((c) => !c.deleted).map((c) => {
    const fields = FIELDS.map((f) => {
      const v = c.values[f.key];
      if (f.type === 'checkbox') return v === true ? '1' : '0';
      if (Array.isArray(v)) return v.join(MULTISELECT_SEPARATOR);
      if (typeof v !== 'string') return '';
      if (f.type === 'campaign') return c.campaignName || campaignName.get(v) || v;
      if (f.type === 'assignee') return assigneeName.get(v) ?? v;
      return v;
    });
    return [...fields, c.id, c.ownerName || c.ownerEmail, c.status, c.crm?.status ?? 'none', c.crm?.recordId ?? '', c.updatedAt];
  });
  // BOM UTF-8 iniziale: Excel apre correttamente gli accenti.
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
