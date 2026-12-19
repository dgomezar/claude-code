import { todayIso } from './defaults';
import type { Campaign } from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Controlla un intervallo "dal – al": restituisce il codice dell'errore o null. */
export function validateValidity(validFrom: unknown, validTo: unknown): 'date' | 'range' | null {
  if (!isValidIsoDate(validFrom) || !isValidIsoDate(validTo)) return 'date';
  return validFrom > validTo ? 'range' : null;
}

export function isFairOpen(c: Campaign, day: string): boolean {
  return !!c.validFrom && !!c.validTo && c.validFrom <= day && day <= c.validTo;
}

/** Fiere in corso nel giorno indicato. */
export function openFairs(campaigns: Campaign[], day = todayIso()): Campaign[] {
  return campaigns.filter((c) => isFairOpen(c, day));
}

/**
 * Fiera da selezionare in automatico: quella in corso oggi. Se ce ne sono più di una,
 * la più "specifica" (periodo più breve), a parità la più recente.
 */
export function autoFair(campaigns: Campaign[], day = todayIso()): Campaign | undefined {
  return openFairs(campaigns, day).sort((a, b) => span(a) - span(b) || b.validFrom!.localeCompare(a.validFrom!))[0];
}

function span(c: Campaign): number {
  return (Date.parse(c.validTo!) - Date.parse(c.validFrom!)) / 86_400_000;
}

/** Ordine nei selettori: prima le fiere in corso, poi le prossime, poi le altre (più recenti prima). */
export function sortFairs(campaigns: Campaign[], day = todayIso()): Campaign[] {
  const rank = (c: Campaign) => (isFairOpen(c, day) ? 0 : c.validFrom && c.validFrom > day ? 1 : 2);
  return [...campaigns].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 1 ? a.validFrom!.localeCompare(b.validFrom!) : (b.validFrom ?? b.closingDate ?? '').localeCompare(a.validFrom ?? a.closingDate ?? ''))
    || a.name.localeCompare(b.name));
}
