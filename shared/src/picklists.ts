// Valori dei menu a tendina di Schedafiera, presi dal form del CRM il 19/12/2026.
// Devono restare uguali a quelli di Vtiger, altrimenti l'import del CSV scarta il valore:
// se in Vtiger cambia un menu a tendina, va aggiornato anche qui.

export const YES_NO = ['Si', 'No'];

export const CATEGORIES = [
  '(.003) Dealer esclusivo (B2D)',
  '(.004) Dealer non fidelizzato (B2D)',
  '(.005) Arredatori/general contractor (B2D)',
  '(.006) Produttori attrezzature (B2K)',
  '(.007) Scuole o istituti di formazione (B2A)',
  '(.008) GDO (B2K)',
  '(.009) Catene di ristorazione (B2K)',
  '(.010) Franchising (B2K)',
  '(.011) Utilizzatore Finale Professionale (B2B)',
  '(.012) Chef Advisor di riferimento (B2A)',
  '(.013) CATA/Service (B2S)',
  '(.014) Mulini e produttori food',
  '(.016) Utilizzatore Finale Privato (B2C)',
  '(.021) Consultants (B2A)',
  '(.022) GRUPPO ACQUISTO (B2D)',
  '(.023) Hotel Chain (B2K)',
  '(.024) F&B Investor (B2K)',
  '(.025) Navy (B2K)',
  '(.031) CATA/Service (B2S)',
  '(.) Non definito',
];

export const PRODUCT_LINES = [
  'iDeck', 'Neapolis', 'serieF', 'serieP', 'serieR', 'serieS', 'serieT', 'serieX',
  'Proven', 'Macchine', 'Link', 'Core', 'Non definito',
];

export const FAIR_STATUS = ['Gestito', 'Da Gestire'];

export const SECTORS = ['Pizza', 'Pastry', 'Bakery', 'Ristorazione'];

export const OVEN_TYPES = ['Deck', 'Conveyor', 'Convection', 'Rotor', 'Wood', 'Cupola a gas'];

export const COMPETITORS = [
  'OEMALI', 'ACUNTO', 'ALTO-SHAAM', 'ALFA FORNI', 'BAKEOFF ITALIANA', 'BAKERS PRIDE', 'BLODGETT',
  'BONGARD', 'CASTELLI FORNI', 'CIMAV', 'CUPPONE', 'DAVID FORNI', 'DI FIORE', 'DOYON', 'ELOMA',
  'ESMACH', 'EUROPA FORNI', 'EUROFOURS', 'FIORINI FORNI', 'FOINOX', 'FONTANA', 'FORNITALIA',
  'FORNI CEKY', 'FORNI CENTER', 'ITALFORNI', 'GARLAND', 'IZZO FORNI', 'LAINOX', 'LEVENTI', 'LINCOLN',
  'MAM FORNI', 'MARANA FORNI', 'MIDDLEBY-MARSHALL', 'IGF - FORNITALIA', 'MIWE', 'MONDIAL FORNI',
  'GIORIK', 'GGF', 'MORELLO FORNI', 'MOFFAT', 'MTP FORNI', 'OEM ALI', 'PAVAILLER', 'PIZZAMASTER',
  'PRISMAFOOD', 'POLIN', 'PEERLESS', 'RATIONAL', 'REALFORNI', 'RINALDI SUPERFORNI', 'SACAR', 'SALVA',
  'SVEBA-DAHLEN', 'TAGLIAVINI', 'TURBOCHEF', 'XLT', 'UNOX', 'WISEHEU GMBH', 'WOOD STONE', 'ZANOLLI',
  'ZUCCHELLI', 'MARRA FORNI', 'Nessuno',
];

export const NON_COMPETITOR_BRANDS = [
  'Nessuno', 'AMBACH', 'ANGELO PO GRANDI CUCINE', 'ARISTARCO', 'BARON PROFESSIONAL', "BERTO'S SPA",
  "BEZZERA - MACCHINE CAFFE'", 'BRAVO', 'BREMA ICE MAKERS', 'CARPIGIANI', 'CMA Astoria', 'COLDLINE',
  'COLDMASTER SRL', 'COMENDA', 'DESMON', 'DITO ELECTROLUX', 'ELECTROLUX PROFESSIONAL',
  'ELETTRODOMESTICI ELECTROLUX', 'FAEMA', 'FIMAR SPA', 'FOINOX', 'FRIGINOX', 'FRIGOMAT', 'FRIULINOX',
  'GICO CUCINE', 'GIGA GRANDI CUCINE', 'GRANDIMPIANTI - Industrial Laundry', 'HAMILTON BEACH', 'HIBER',
  'HOBART GMBH', 'HOONVED', 'IFI - PRODUZIONE ARREDI BAR', 'ILSA', 'INOKSAN', 'IRINOX', 'ISA',
  'LA CIMBALI', 'LA MONFERRINA', "LA SAN MARCO MACCHINE CAFFE'", 'LA SPAZIALE', 'LIEBHERR', 'LOTUS',
  'MODULAR', 'ORION VETRINE REFRIGERATE', 'POLARIS', "RANCILIO SPA - MACCHINE CAFFE'", 'ROBOT - COUPE',
  'ROLLER GRILL INT.', 'ROSINOX GRANDES CUISINES', 'SANTOS', 'SIRMAN', 'TECFRIGO', 'TECNOEKA',
];

export const IT_PROVINCES = [
  'AG', 'AL', 'AN', 'AO', 'AP', 'AQ', 'AR', 'AT', 'AV', 'BA', 'BG', 'BI', 'BL', 'BN', 'BO', 'BR', 'BS',
  'BT', 'BZ', 'CA', 'CB', 'CE', 'CH', 'CI', 'CL', 'CN', 'CO', 'CR', 'CS', 'CT', 'CZ', 'EN', 'FC', 'FE',
  'FG', 'FI', 'FM', 'FR', 'GE', 'GO', 'GR', 'IM', 'IS', 'KR', 'LC', 'LE', 'LI', 'LO', 'LT', 'LU', 'MB',
  'MC', 'ME', 'MI', 'MN', 'MO', 'MS', 'MT', 'NA', 'NO', 'NU', 'OG', 'OR', 'OT', 'PA', 'PC', 'PD', 'PE',
  'PG', 'PI', 'PN', 'PO', 'PR', 'PT', 'PU', 'PV', 'PZ', 'RA', 'RC', 'RE', 'RG', 'RI', 'RM', 'RN', 'RO',
  'SA', 'SI', 'SO', 'SP', 'SR', 'SS', 'SU', 'SV', 'TA', 'TE', 'TN', 'TO', 'TP', 'TR', 'TS', 'TV', 'UD',
  'VA', 'VB', 'VC', 'VE', 'VI', 'VR', 'VS', 'VT', 'VV',
];

/** Tutti i 50 stati USA più Washington DC (presenti anche nella Scheda Fiera di Vtiger). */
export const US_STATES = [
  'AK', 'AL', 'AR', 'AZ', 'CA', 'CO', 'CT', 'DC', 'DE', 'FL', 'GA', 'HI', 'IA', 'ID', 'IL', 'IN', 'KS',
  'KY', 'LA', 'MA', 'MD', 'ME', 'MI', 'MN', 'MO', 'MS', 'MT', 'NC', 'ND', 'NE', 'NH', 'NJ', 'NM', 'NV',
  'NY', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VA', 'VT', 'WA', 'WI', 'WV', 'WY',
];

/** Valore di Provincia usato per tutti i contatti esteri (fuori da Italia e USA). */
export const FOREIGN_STATE = 'EE';

/**
 * Valori presenti nel CRM ma nascosti nell'app perché doppioni di altri valori.
 * Restano accettati se arrivano da un record già esistente.
 * DA CONFERMARE con il marketing quale dei due valori va tenuto.
 */
export const HIDDEN_VALUES: Record<string, string[]> = {
  industry: ['(.031) CATA/Service (B2S)'],
  cf_1564: ['OEMALI', 'IGF - FORNITALIA'],
  bill_country: ['(TP) TIMOR EST', '????'],
};

/** Valori che, se scelti, escludono tutti gli altri nello stesso campo a scelta multipla. */
export const EXCLUSIVE_VALUES: Record<string, string> = {
  cf_1130: 'Non definito',
  cf_1564: 'Nessuno',
  cf_1566: 'Nessuno',
};
