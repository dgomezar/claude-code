import { FIELDS, VTIGER_IMPORTED_BY, VTIGER_IMPORTED_ID } from './fields';
import type { Contact } from './types';

export const MULTISELECT_SEPARATOR = ' |##| ';

export interface VtigerMappingOptions {
  /** Testo salvato in ImportatoDa (cf_1538), es. "AppFiere 1.0.0". */
  importedBy: string;
  /** Formato di "Riferimento" se diverso da quello predefinito (DEFAULT_RIFERIMENTO_TEMPLATE). */
  riferimentoTemplate?: string;
}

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

/** Trasforma una scheda dell'app nel record da inviare al webservice Vtiger (create / revise). */
export function toVtigerRecord(contact: Contact, opts: VtigerMappingOptions): Record<string, string> {
  const rec: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = contact.values[f.key];
    switch (f.type) {
      case 'checkbox':
        rec[f.vtiger] = v === true ? '1' : '0';
        break;
      case 'multiselect':
        rec[f.vtiger] = Array.isArray(v) ? v.join(MULTISELECT_SEPARATOR) : '';
        break;
      default:
        rec[f.vtiger] = typeof v === 'string' ? v.trim() : '';
    }
  }
  rec[VTIGER_IMPORTED_BY] = opts.importedBy;
  rec[VTIGER_IMPORTED_ID] = contact.id;
  rec.riferimento = buildRiferimento(contact, opts.riferimentoTemplate || DEFAULT_RIFERIMENTO_TEMPLATE);
  return rec;
}
