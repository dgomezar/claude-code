/** Testo dell'informativa privacy mostrato nella scheda, modificabile dall'admin. */
export const PRIVACY_LANGS = ['it', 'en', 'es'] as const;
export type PrivacyLang = (typeof PRIVACY_LANGS)[number];

export interface PrivacyNotice {
  title: Record<PrivacyLang, string>;
  text: Record<PrivacyLang, string>;
  /** Data dell'ultima modifica: identifica la versione del testo mostrata al cliente. */
  updatedAt: string;
}

export const MAX_PRIVACY_TITLE = 200;
export const MAX_PRIVACY_TEXT = 10_000;

/** Controlla il testo inviato dall'admin. Serve il testo in tutte e tre le lingue; il titolo è facoltativo. */
export function validatePrivacy(body: unknown): { title: Record<PrivacyLang, string>; text: Record<PrivacyLang, string> } | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  const title = {} as Record<PrivacyLang, string>;
  const text = {} as Record<PrivacyLang, string>;
  for (const l of PRIVACY_LANGS) {
    const tl = typeof b.title?.[l] === 'string' ? b.title[l].trim() : '';
    const tx = typeof b.text?.[l] === 'string' ? b.text[l].trim() : '';
    if (!tx) return { error: `text_${l}_required` };
    if (tx.length > MAX_PRIVACY_TEXT || tl.length > MAX_PRIVACY_TITLE) return { error: 'too_long' };
    title[l] = tl;
    text[l] = tx;
  }
  return { title, text };
}

/** Testo nella lingua dell'app (inglese per lingue non previste). */
export function privacyFor(p: PrivacyNotice, lang: string): { title: string; text: string } {
  const l: PrivacyLang = (PRIVACY_LANGS as readonly string[]).includes(lang) ? (lang as PrivacyLang) : 'en';
  return { title: p.title[l], text: p.text[l] };
}
