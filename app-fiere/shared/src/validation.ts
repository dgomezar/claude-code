import { FIELDS } from './fields';
import type { ContactStatus, ContactValues } from './types';

export type ValidationError = 'required' | 'email' | 'number' | 'date';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
    || (typeof v === 'string' && v.trim() === '');
}

/**
 * Controlla i valori di una scheda. Una bozza non ha campi obbligatori (in fiera si salva anche
 * solo il nome), ma i formati vanno sempre rispettati. Per "ready" servono tutti gli obbligatori.
 */
export function validateContact(values: ContactValues, status: ContactStatus): Record<string, ValidationError> {
  const errors: Record<string, ValidationError> = {};
  for (const f of FIELDS) {
    const v = values[f.key];
    if (isEmpty(v)) {
      if (status === 'ready' && f.required) errors[f.key] = 'required';
      continue;
    }
    if (f.type === 'email' && (typeof v !== 'string' || !EMAIL_RE.test(v.trim()))) errors[f.key] = 'email';
    if (f.type === 'number' && (typeof v !== 'string' || !/^\d+$/.test(v.trim()))) errors[f.key] = 'number';
    if (f.type === 'date' && (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v)))) errors[f.key] = 'date';
  }
  return errors;
}
