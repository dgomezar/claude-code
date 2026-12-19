import {
  CATEGORIES, COMPETITORS, FAIR_STATUS, NON_COMPETITOR_BRANDS, OVEN_TYPES, PRODUCT_LINES, SECTORS, YES_NO,
} from './picklists';
import { COUNTRIES } from './countries';

export type FieldType =
  | 'text' | 'email' | 'phone' | 'number' | 'textarea'
  | 'select' | 'multiselect' | 'checkbox' | 'date'
  | 'campaign' | 'country' | 'state';

export type SectionKey = 'info' | 'registry' | 'actions' | 'customer';

export interface FieldDef {
  /** Chiave usata nell'app e nelle traduzioni (fields.<key>). */
  key: string;
  /** Nome tecnico del campo Vtiger nel modulo Schedafiera (riferimento per l'import del CSV). */
  vtiger: string;
  type: FieldType;
  section: SectionKey;
  /** Obbligatorio per segnare la scheda come completa (sono gli obbligatori di Vtiger). */
  required?: boolean;
  /** Valori ammessi (copiati dai menu a tendina di Vtiger). */
  options?: string[];
  /** Mostra un campo di ricerca nella lista (liste lunghe). */
  searchable?: boolean;
  /** Le opzioni hanno una traduzione in values.<key>.<valore>. */
  translatedOptions?: boolean;
  /** Valori più usati, mostrati in cima alla lista. */
  featured?: string[];
  /** Si possono aggiungere nomi che non sono nell'elenco. */
  allowCustom?: boolean;
  /** Non compare nel modulo: ha un valore predefinito e va comunque nel CSV. */
  hidden?: boolean;
}

export const SECTIONS: SectionKey[] = ['info', 'registry', 'actions', 'customer'];

export const FIELDS: FieldDef[] = [
  // 1. Informazioni
  { key: 'campaign', vtiger: 'cf_1554', type: 'campaign', section: 'info', required: true },
  { key: 'date', vtiger: 'cf_1525', type: 'date', section: 'info', required: true },
  { key: 'privacyNotice', vtiger: 'cf_1560', type: 'select', section: 'info', required: true, options: YES_NO, translatedOptions: true },
  { key: 'marketingConsent', vtiger: 'cf_1558', type: 'select', section: 'info', required: true, options: YES_NO, translatedOptions: true },

  // 2. Anagrafica
  { key: 'company', vtiger: 'cf_1508', type: 'text', section: 'registry', required: true },
  { key: 'firstName', vtiger: 'cf_1513', type: 'text', section: 'registry', required: true },
  { key: 'lastName', vtiger: 'cf_1511', type: 'text', section: 'registry', required: true },
  { key: 'email', vtiger: 'cf_1515', type: 'email', section: 'registry', required: true },
  { key: 'phone', vtiger: 'cf_1520', type: 'phone', section: 'registry' },
  { key: 'role', vtiger: 'cf_1522', type: 'text', section: 'registry' },
  { key: 'category', vtiger: 'industry', type: 'select', section: 'registry', options: CATEGORIES, searchable: true, translatedOptions: true,
    featured: ['(.004) Dealer non fidelizzato (B2D)', '(.009) Catene di ristorazione (B2K)', '(.011) Utilizzatore Finale Professionale (B2B)', '(.013) CATA/Service (B2S)'] },
  { key: 'country', vtiger: 'bill_country', type: 'country', section: 'registry', required: true, options: COUNTRIES.map((c) => c.value), searchable: true },
  { key: 'state', vtiger: 'bill_state', type: 'state', section: 'registry', searchable: true },
  { key: 'city', vtiger: 'bill_city', type: 'text', section: 'registry' },
  { key: 'zip', vtiger: 'bill_code', type: 'text', section: 'registry' },
  { key: 'address', vtiger: 'cf_1517', type: 'textarea', section: 'registry' },

  // 3. Azioni richieste
  { key: 'productLines', vtiger: 'cf_1130', type: 'multiselect', section: 'actions', required: true, options: PRODUCT_LINES, translatedOptions: true },
  { key: 'oppMoretti', vtiger: 'cf_1530', type: 'checkbox', section: 'actions' },
  { key: 'oppPartner', vtiger: 'cf_1532', type: 'checkbox', section: 'actions' },
  { key: 'ticket', vtiger: 'cf_1534', type: 'checkbox', section: 'actions' },
  { key: 'sendInfo', vtiger: 'cf_1536', type: 'checkbox', section: 'actions' },
  { key: 'roadToSmartBaking', vtiger: 'cf_1631', type: 'checkbox', section: 'actions' },
  { key: 'notes', vtiger: 'cf_1527', type: 'textarea', section: 'actions' },
  { key: 'fairStatus', vtiger: 'cf_1540', type: 'select', section: 'actions', options: FAIR_STATUS, translatedOptions: true, hidden: true },

  // 4. Scheda cliente
  { key: 'sectors', vtiger: 'cf_1568', type: 'multiselect', section: 'customer', options: SECTORS, translatedOptions: true },
  { key: 'ovenTypes', vtiger: 'cf_1562', type: 'multiselect', section: 'customer', options: OVEN_TYPES, translatedOptions: true },
  { key: 'locations', vtiger: 'cf_1574', type: 'number', section: 'customer' },
  { key: 'showroom', vtiger: 'cf_1572', type: 'select', section: 'customer', options: YES_NO, translatedOptions: true },
  { key: 'service', vtiger: 'cf_1570', type: 'select', section: 'customer', options: YES_NO, translatedOptions: true },
  { key: 'competitors', vtiger: 'cf_1564', type: 'multiselect', section: 'customer', options: COMPETITORS, searchable: true, allowCustom: true },
  { key: 'otherBrands', vtiger: 'cf_1566', type: 'multiselect', section: 'customer', options: NON_COMPETITOR_BRANDS, searchable: true, allowCustom: true },
];

export const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

