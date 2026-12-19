# App Fiere – Schede contatto in fiera → Vtiger (Schedafiera)

App per iPhone e Android (e versione web per il pannello admin) con cui i commerciali registrano i contatti in fiera.
Le schede si salvano sul telefono anche senza rete, si sincronizzano con AWS e vengono inviate a Vtiger nel modulo
**Schedafiera**. Lingue: italiano, inglese, spagnolo. Accesso con l'account Microsoft 365 aziendale.

```
 Telefono (Expo / React Native)            AWS eu-south-1 (Milano)                       Server Moretti Forni
 ┌──────────────────────────┐   HTTPS    ┌──────────────────────────────┐   HTTPS     ┌──────────────────┐
 │ Schede salvate in locale │ ─────────▶ │ API Gateway (token Microsoft)│             │ Vtiger CRM       │
 │ Coda di sincronizzazione │ ◀───────── │ Lambda "Api" ── DynamoDB     │             │ modulo           │
 │ Login Microsoft 365      │            │       │ coda SQS             │  IP fisso   │ Schedafiera      │
 └──────────────────────────┘            │ Lambda "CrmWorker" ──────────┼───────────▶ │ (webservice.php) │
 Pannello admin (web, CloudFront) ─────▶ │ Secrets Manager (access key) │             └──────────────────┘
                                          └──────────────────────────────┘
```

## Cosa fa

**Commerciali**
- Nuova scheda in pochi tocchi: fiera attiva, data e "Assegnato a" già compilati; liste lunghe con ricerca.
- **Fiera attiva automatica**: nei giorni "dal – al" impostati dall'admin la fiera viene selezionata da sola
  (se due fiere si sovrappongono vince quella col periodo più breve). Il commerciale può sceglierne un'altra a mano:
  la scelta vale solo per quel giorno, poi si torna alla scelta automatica.
- **Riferimento** (obbligatorio in Vtiger) generato dall'app: `RAGIONE SOCIALE - Fiera - AAAA-MM-GG`, visibile nella scheda.
- **Bozza** (salvata anche incompleta) oppure **Invia al CRM** (servono tutti i campi obbligatori di Vtiger).
- Funziona offline: le schede restano sul telefono e partono appena torna la rete (all'avvio, al ritorno in app, ogni 2 minuti).
- Elenco con ricerca e filtri, stato di ogni scheda (Bozza / Completa / Nel CRM / Errore CRM), modifica successiva.
  Le modifiche a una scheda già in Vtiger aggiornano il record esistente (operazione `revise`).
- Provincia legata alla Nazione (province italiane, stati USA, altrimenti `EE`); "Nessuno" / "Non definito" escludono gli altri valori.
- Lingua dell'app: lingua del telefono o scelta manuale (IT/EN/ES). I valori salvati in Vtiger restano quelli del CRM.

**Admin** (ruolo `Admin` assegnato in Microsoft Entra ID)
- **Fiere**: *Nuova fiera* (nome + dal/al) crea la Campagna in Vtiger (data chiusura = ultimo giorno; tipo "Fiera" e
  stato "Active" se esistono nei menu del CRM) e ne salva il periodo. Per le Campagne già esistenti si impostano solo le date.
  Le date sono salvate in AWS, non in Vtiger: i telefoni ricevono la modifica alla sincronizzazione successiva (max 2 minuti).
- Riepilogo per fiera: totali, schede nel CRM, bozze, errori; per commerciale, linea prodotto, azioni richieste,
  nazione, categoria, consenso marketing, giorno.
- Elenco di tutte le schede di tutti i commerciali, dettaglio, **Reinvia al CRM** per le schede in errore.
- **Esporta CSV** (separatore `;`, intestazioni uguali alle etichette di Vtiger, multiselect con ` |##| `).
- **Aggiorna liste dal CRM** (menu a tendina, fiere, utenti e gruppi vengono comunque riletti ogni 30 minuti).

**Integrazione con Vtiger**
- I valori dei menu a tendina, le fiere (Campaigns) e utenti/gruppi vengono letti da Vtiger, non scritti nel codice.
  Le liste in `shared/src/picklists.ts` servono solo finché l'app non si è mai collegata.
- `IdImportato` (cf_1542) = UUID della scheda: un nuovo tentativo dopo un errore di rete non crea doppioni.
- `ImportatoDa` (cf_1538) = `AppFiere <versione>`.
- I campi di sistema (idOpportunita, idTicket, …) non vengono toccati: li compilano i workflow di Vtiger.
- Se Vtiger rifiuta una scheda: 5 tentativi, poi la scheda resta in "Errore CRM" con il messaggio di Vtiger
  (visibile al commerciale e nel pannello admin) e il messaggio finisce nella coda `SyncDeadLetterQueue`.

## Struttura

| Cartella | Contenuto |
|---|---|
| `shared/` | Definizione dei campi Schedafiera (`fields.ts`), valori di riserva, validazione, conversione verso Vtiger, CSV, statistiche, regole di sincronizzazione. Con test. |
| `backend/` | Infrastruttura AWS (CDK, `lib/stack.ts`), Lambda API (`src/api.ts`), Lambda verso Vtiger (`src/worker.ts`), client webservice Vtiger. Con test (Vtiger simulato). |
| `mobile/` | App Expo (iOS, Android, web). Schermate in `src/app/`, traduzioni in `src/i18n/`. |

Per aggiungere/modificare un campo: `shared/src/fields.ts` + etichetta in `mobile/src/i18n/{it,en,es}.ts`.
Per aggiungere una lingua: copiare `mobile/src/i18n/en.ts` e registrarla in `mobile/src/i18n/index.ts`.

## Provarla subito (modalità demo)

Senza AWS né Microsoft: l'app parte in modalità demo, con due fiere di prova e le schede salvate solo sul dispositivo.

```bash
npm install
cd mobile
npx expo start          # poi "w" per il browser, oppure QR code con l'app Expo Go sul telefono
```

Test automatici: `npm test` (dalla cartella principale). Controllo dei tipi: `npm run typecheck`.

## Messa in produzione

### 1. Microsoft Entra ID (IT, ~15 minuti)

Portale Azure → **Microsoft Entra ID → Registrazioni app → Nuova registrazione**
1. Nome `App Fiere`, account solo di questa organizzazione.
2. **Autenticazione → Aggiungi piattaforma**
   - *App per dispositivi mobili e desktop*: URI di reindirizzamento `appfiere://auth`
   - *Applicazione a pagina singola (SPA)*: `https://<WebUrl dal deploy AWS>/auth` e, per lo sviluppo, `http://localhost:8081/auth`
3. **Esponi un'API**: URI ID applicazione `api://<client-id>`, aggiungi l'ambito `access_as_user` (consenso: amministratori e utenti).
4. **Manifesto**: impostare `"requestedAccessTokenVersion": 2` (in alcuni portali si chiama `accessTokenAcceptedVersion`).
5. **Ruoli app → Crea ruolo**: nome visualizzato `Admin`, valore `Admin`, membri consentiti: Utenti/Gruppi.
6. **Applicazioni aziendali → App Fiere → Utenti e gruppi**: assegnare il ruolo `Admin` al gruppo degli amministratori.
   Facoltativo: *Proprietà → Assegnazione utenti obbligatoria = Sì* e assegnare il gruppo dei commerciali, così solo loro possono entrare.
7. Annotare **ID tenant** e **ID applicazione (client)**.

### 2. Vtiger (amministratore CRM)

1. Creare un utente dedicato, es. `app.fiere`, con un ruolo che possa **creare e modificare** record Schedafiera
   e **leggere** Campaigns, Users e Groups.
2. Dalle *Preferenze* di quell'utente copiare l'**Access Key** (non la password).
3. Verificare che il modulo Schedafiera sia accessibile via webservice (i moduli creati con Module Builder lo sono di norma).
4. Dopo il deploy AWS: autorizzare nel firewall del server l'IP in uscita mostrato come `VtigerEgressIpAddress`.

### 3. AWS (una volta)

Prerequisiti: account AWS, AWS CLI configurata, Node 22+.

```bash
# backend/cdk.json → "entraTenantId" e "entraClientId" con i valori del punto 1
cd mobile && npx expo export --platform web && cd ..   # versione web inclusa nel deploy
cd backend
npx cdk bootstrap        # solo la prima volta per account/regione
npx cdk deploy
```

Il deploy stampa: `ApiUrl`, `WebUrl`, `VtigerEgressIpAddress`, `VtigerSecretName`.
Poi in **Secrets Manager → app-fiere/vtiger** inserire `url`, `username` e `accessKey` di Vtiger.
Entro 30 minuti (o subito con "Aggiorna liste dal CRM" nel pannello admin) l'app riceve fiere, utenti e menu a tendina.

Opzioni in `backend/cdk.json`:
- `riferimentoTemplate`: formato di **Riferimento** inviato a Vtiger (predefinito `"{company} - {campaign} - {date}"`;
  segnaposto: `{company} {firstName} {lastName} {campaign} {date} {id}`). Per cambiarlo anche nell'anteprima in app:
  `DEFAULT_RIFERIMENTO_TEMPLATE` in `shared/src/vtiger.ts`.
- `newCampaignType`: tipo da dare alle Campagne create dal pannello (usato solo se esiste nel CRM).
- `campaignWhere`: filtro delle Campagne da mostrare come fiere, es. `"campaigntype = 'Fiera'"`.
- `fixedEgressIp`: `true` = IP fisso verso Vtiger tramite NAT (costa circa 35–40 €/mese). Se Vtiger è raggiungibile da internet
  senza filtro IP si può mettere `false`.

Costo indicativo senza NAT: pochi euro al mese (Lambda, DynamoDB, API Gateway, CloudFront a consumo).

### 4. App sui telefoni

```bash
cd mobile
cp .env.example .env     # compilare EXPO_PUBLIC_API_URL, EXPO_PUBLIC_ENTRA_TENANT_ID, EXPO_PUBLIC_ENTRA_CLIENT_ID
npx eas-cli@latest build --platform all
```

Distribuzione interna: iPhone con TestFlight o Apple Business Manager (app personalizzata), Android con Google Play
(test interno / app privata) oppure tramite Intune se usate già la gestione dei dispositivi Microsoft.
Servono un account Apple Developer (99 $/anno) e un account Google Play Console (25 $ una tantum).

## ⚠️ Da fare prima dell'uso in fiera

**Testo dell'informativa privacy**: quello attuale è provvisorio e l'app mostra un avviso rosso nella scheda e nel pannello admin.
Sostituire `form.privacyText` in `mobile/src/i18n/it.ts`, `en.ts`, `es.ts` con il testo approvato, poi mettere
`PRIVACY_TEXT_IS_PLACEHOLDER = false` in `mobile/src/lib/appConfig.ts`.

## Punti da confermare

1. **Riferimento**: formato proposto `RAGIONE SOCIALE - Fiera - AAAA-MM-GG` (vedi sopra per cambiarlo).
2. **Doppioni nelle liste**: nell'app sono nascosti `(.031) CATA/Service (B2S)`, `OEM ALI`, `IGF - FORNITALIA` e `(TP) TIMOR EST`
   (si tengono `.013`, `OEMALI`, `FORNITALIA`, `TL`). Da confermare con il marketing → `HIDDEN_VALUES` in `shared/src/picklists.ts`.
3. **Fiere**: quali Campagne mostrare nei selettori (oggi tutte) → `campaignWhere`, es. `"campaigntype = 'Fiera'"`.
4. **Assegnato a**: oggi è preimpostato sul commerciale (stessa email in Vtiger e Microsoft 365) e si può cambiare con
   tutti gli utenti e gruppi attivi. Va bene o va limitato?
5. **Provincia per USA**: l'elenco del CRM è incompleto (mancano CA, CO, MI, PA, VA…). Conviene completarlo in Vtiger.
