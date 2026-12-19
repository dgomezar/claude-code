import { FIELDS, VTIGER_IMPORTED_BY, VTIGER_IMPORTED_ID } from './fields';
import type { Contact } from './types';

export const MULTISELECT_SEPARATOR = ' |##| ';

export interface VtigerMappingOptions {
  /** Testo salvato in ImportatoDa (cf_1538), es. "AppFiere 1.0.0". */
  importedBy: string;
  /**
   * Come compilare "Riferimento" (obbligatorio nel CRM). Se undefined il campo non viene inviato
   * (va bene se Vtiger lo genera in automatico). Segnaposto: {company} {lastName} {campaign} {date} {id}.
   */
  riferimentoTemplate?: string;
}

function formatTemplate(tpl: string, c: Contact): string {
  const val = (k: string) => {
    const v = c.values[k];
    return typeof v === 'string' ? v.trim() : '';
  };
  return tpl
    .replace(/\{company\}/g, val('company'))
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
  if (opts.riferimentoTemplate) rec.riferimento = formatTemplate(opts.riferimentoTemplate, contact);
  return rec;
}
