import { COUNTRIES, type CrmConfig, type FieldDef } from '@app-fiere/shared';
import type { TFunction } from 'i18next';

const COUNTRY_BY_VALUE = new Map(COUNTRIES.map((c) => [c.value, c]));
const YES_NO_FIELDS = new Set(['privacyNotice', 'marketingConsent', 'showroom', 'service']);
const TRANSLATED = new Set(['fairStatus', 'sectors', 'ovenTypes', 'productLines', 'category']);

function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s'(-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
}

/** Nome del paese nella lingua dell'app (il CRM salva il nome italiano in maiuscolo). */
export function countryLabel(value: string, lang: string): string {
  const c = COUNTRY_BY_VALUE.get(value);
  if (!c) return value;
  const name = lang === 'en' ? c.en : lang === 'es' ? c.es : titleCase(c.it);
  return `${name} (${c.code})`;
}

/** Testo da mostrare per un valore di un menu a tendina. Il valore salvato resta quello del CRM. */
export function optionLabel(field: FieldDef, value: string, t: TFunction, lang: string, config?: CrmConfig | null): string {
  if (field.type === 'country') return countryLabel(value, lang);
  if (field.type === 'campaign') return config?.campaigns.find((c) => c.id === value)?.name ?? value;
  if (field.type === 'assignee') {
    const a = config?.assignees.find((x) => x.id === value);
    if (!a) return value;
    return a.kind === 'group' ? `${a.name} (${t('values.assigneeGroup')})` : a.name;
  }
  if (YES_NO_FIELDS.has(field.key)) return t(`values.yesNo.${value}`, { defaultValue: value });
  if (TRANSLATED.has(field.key)) {
    const map = t(`values.${field.key}`, { returnObjects: true }) as Record<string, string>;
    return (map && typeof map === 'object' && map[value]) || value;
  }
  return value;
}

export function formatDateTime(iso: string | undefined, lang: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(lang, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(isoDate: string | undefined, lang: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(lang, { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Periodo compatto, es. "15–19 ott 2027" o "30 dic 2026 – 2 gen 2027". */
export function formatRange(from: string | undefined, to: string | undefined, lang: string): string {
  if (!from || !to) return '';
  const d = (iso: string) => {
    const [y, m, day] = iso.split('-').map(Number);
    return new Date(y, m - 1, day);
  };
  const a = d(from), b = d(to);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    if (a.getDate() === b.getDate()) return b.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
    return `${a.getDate()}–${b.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  return `${a.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: a.getFullYear() === b.getFullYear() ? undefined : 'numeric' })} – ${b.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** Nome della fiera con il periodo, per i selettori. */
export function fairLabel(c: { name: string; validFrom?: string; validTo?: string }, lang: string): string {
  const r = formatRange(c.validFrom, c.validTo, lang);
  return r ? `${c.name} · ${r}` : c.name;
}
