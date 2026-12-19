import type { Contact } from './types';

/** Separatore dei valori multipli negli import/export di Vtiger. */
export const MULTISELECT_SEPARATOR = ' |##| ';

/**
 * Formato di "Riferimento" (obbligatorio in Vtiger), generato dall'app.
 * Segnaposto: {company} {firstName} {lastName} {campaign} {date} {id}.
 */
export const DEFAULT_RIFERIMENTO_TEMPLATE = '{company} - {campaign} - {date}';

/** Riferimento della scheda: es. "PIZZERIA DA MARIO - Host 2027 - 2027-01-10". */
export function buildRiferimento(c: Pick<Contact, 'id' | 'values' | 'campaignName'>, tpl = DEFAULT_RIFERIMENTO_TEMPLATE): string {
  // Le parti vuote (es. ragione sociale non ancora compilata) si tolgono insieme al loro " - ".
  return tpl.split(' - ').map((part) => formatTemplate(part, c)).filter(Boolean).join(' - ').slice(0, 250);
}

function formatTemplate(tpl: string, c: Pick<Contact, 'id' | 'values' | 'campaignName'>): string {
  const val = (k: string) => {
    const v = c.values[k];
    return typeof v === 'string' ? v.trim() : '';
  };
  return tpl
    .replace(/\{company\}/g, val('company'))
    .replace(/\{firstName\}/g, val('firstName'))
    .replace(/\{lastName\}/g, val('lastName'))
    .replace(/\{date\}/g, val('date'))
    .replace(/\{campaign\}/g, c.campaignName ?? '')
    .replace(/\{id\}/g, c.id)
    .replace(/\s+/g, ' ')
    .trim();
}
