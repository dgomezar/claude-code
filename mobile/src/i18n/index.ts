import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en';
import es from './es';
import it from './it';

export const LANGUAGES = ['it', 'en', 'es'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { it: 'Italiano', en: 'English', es: 'Español' };

/** Lingua del telefono se supportata, altrimenti inglese. */
export function deviceLanguage(): Language {
  for (const l of getLocales()) {
    if ((LANGUAGES as readonly string[]).includes(l.languageCode ?? '')) return l.languageCode as Language;
  }
  return 'en';
}

i18n.use(initReactI18next).init({
  resources: { it: { translation: it }, en: { translation: en }, es: { translation: es } },
  lng: deviceLanguage(),
  fallbackLng: 'it',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
