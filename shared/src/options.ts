import { FIELD_BY_KEY, type FieldDef } from './fields';
import { EXCLUSIVE_VALUES, FOREIGN_STATE, HIDDEN_VALUES, IT_PROVINCES, US_STATES } from './picklists';
import type { ContactValues } from './types';

/** Codice ISO di un valore Nazione del CRM, es. "(IT) ITALIA" -> "IT". */
export function countryCode(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.match(/^\((\w+)\)/)?.[1];
}

/** Opzioni da mostrare per un campo a scelta, senza i doppioni nascosti ma conservando il valore già salvato. */
export function getOptions(field: FieldDef, values: ContactValues = {}): string[] {
  if (field.type === 'state') return stateOptions(values[FIELD_BY_KEY.country.key]);
  const base = field.options ?? [];
  const hidden = new Set(HIDDEN_VALUES[field.vtiger] ?? []);
  const current = values[field.key];
  const keep = new Set(Array.isArray(current) ? current : typeof current === 'string' ? [current] : []);
  const out = base.filter((v) => !hidden.has(v) || keep.has(v));
  // Nomi aggiunti a mano (campi con allowCustom): restano visibili e selezionati.
  if (field.allowCustom) for (const v of keep) if (!out.includes(v)) out.push(v);
  return out;
}

/** Pulisce un nome inserito a mano: maiuscolo come gli elenchi del CRM, senza il separatore dei multiselect. */
export function normalizeCustomValue(input: string): string {
  return input.replace(/\|##\|/g, ' ').replace(/[|;\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 100);
}

/** Provincia dipende dalla Nazione: province italiane, stati USA, altrimenti solo "EE" (estero). */
export function stateOptions(country: unknown): string[] {
  const code = countryCode(country);
  if (code === 'IT') return IT_PROVINCES;
  if (code === 'US') return US_STATES;
  return code ? [FOREIGN_STATE] : [];
}

/** Valore di Provincia da impostare in automatico quando cambia la Nazione. */
export function stateAfterCountryChange(country: unknown, currentState: unknown): string | null {
  const opts = stateOptions(country);
  if (typeof currentState === 'string' && opts.includes(currentState)) return currentState;
  return opts.length === 1 ? opts[0] : null;
}

/** Applica le regole dei valori esclusivi ("Nessuno", "Non definito") a una scelta multipla. */
export function toggleMulti(vtigerField: string, current: string[], value: string): string[] {
  const exclusive = EXCLUSIVE_VALUES[vtigerField];
  if (current.includes(value)) return current.filter((v) => v !== value);
  if (exclusive && value === exclusive) return [value];
  return [...current.filter((v) => v !== exclusive), value];
}
