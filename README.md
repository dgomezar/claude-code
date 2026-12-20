# App Fiere – Schede contatto in fiera → CSV per Vtiger (Schedafiera)

App per iPhone e Android (e versione web per il pannello admin) con cui i commerciali registrano i contatti in fiera.
Le schede si salvano sul telefono anche senza rete e si sincronizzano con AWS. L'admin scarica un **file CSV**
da importare in Vtiger nel modulo **Schedafiera**. Per ora non c'è un collegamento diretto con il CRM.
Lingue: italiano, inglese, spagnolo. Accesso con l'account Microsoft 365 aziendale.

```
 Telefono (Expo / React Native)            AWS eu-south-1 (Milano)
 ┌──────────────────────────┐   HTTPS    ┌──────────────────────────────┐
 │ Schede salvate in locale │ ─────────▶ │ API Gateway (token Microsoft)│
 │ Coda di sincronizzazione │ ◀───────── │ Lambda "Api" ── DynamoDB     │
 │ Login Microsoft 365      │            └──────────────────────────────┘
 └──────────────────────────┘                          │
 Pannello admin (web, CloudFront) ─────────────────────┘ ──▶ file CSV ──▶ import manuale in Vtiger
```

## Cosa fa

**Commerciali**
- Nuova scheda in pochi tocchi: fiera attiva e data già compilate; liste lunghe con ricerca.
- **Fiera attiva automatica**: nei giorni "dal – al" impostati dall'admin la fiera viene selezionata da sola.
  Se due fiere si sovrappongono vince quella col periodo più breve. Il commerciale può sceglierne un'altra a mano:
  la scelta vale solo per quel giorno, poi si torna alla scelta automatica.
- **Obiettivo giornaliero e classifica** nella schermata principale: schede di oggi, obiettivo, quante ne mancano e posizione
  rispetto agli altri commerciali (es. "3º di 8"), senza vedere i nomi degli altri. Contano le schede con la Data di oggi, bozze comprese.
- **Firma del cliente** sull'informativa privacy: un riquadro dove il cliente firma con il dito. Facoltativa (deciso così).
  La firma si salva nel cloud con la scheda e l'admin la vede nel dettaglio.
- **Riferimento** generato dall'app, `RAGIONE SOCIALE - Fiera - AAAA-MM-GG` (formato confermato; si cambia in `DEFAULT_RIFERIMENTO_TEMPLATE`, `shared/src/reference.ts`), visibile nella scheda e incluso nel CSV.
- **Bozza** (si può salvare anche incompleta) oppure **Salva come completa** (servono tutti i campi obbligatori di Vtiger).
  Solo le schede complete entrano nel CSV.
- Funziona offline: le schede restano sul telefono e partono appena torna la rete.
  La sincronizzazione avviene all'avvio, al ritorno in app e ogni 2 minuti.
- Elenco con ricerca e filtri, con lo stato di ogni scheda: Bozza / Completa, e Da esportare / Esportata / Modificata dopo l'export.
  Si può modificare una scheda anche dopo, ma non eliminarla: le schede restano sempre nel cloud.
- **Stato fiera** non compare nel modulo: nel CSV vale sempre `Da Gestire`.
- **Data** con calendario: è già impostata a oggi e si cambia toccandola.
- **Categoria**: le più usate (.004, .009, .011 B2B, .013) sono in cima alla lista. Si cambiano in `featured` in `shared/src/fields.ts`.
- **Competitor** e **Brand non competitor**: se un nome non è nell'elenco, lo si scrive nella ricerca e si tocca "Aggiungi".
- Provincia legata alla Nazione: province italiane, stati USA, altrimenti `EE`. "Nessuno" e "Non definito" escludono gli altri valori.
- Lingua dell'app: quella del telefono oppure scelta a mano (IT/EN/ES). I valori nel CSV restano sempre quelli del CRM, in italiano.

**Admin** (ruolo `Admin` assegnato in Microsoft Entra ID)
- **Utenti**: per ogni commerciale schede di oggi / obiettivo, totale e complete (filtrabili per fiera), ultimo accesso.
  Obiettivo giornaliero generale (0 = nessuno) e obiettivo personalizzato per email, anche per chi non ha ancora fatto login.
- **Fiere**: crea, rinomina ed elimina le fiere, ognuna con nome e periodo dal/al. Una fiera che ha già delle schede non si può eliminare.
  I telefoni ricevono le modifiche alla sincronizzazione successiva (al massimo dopo 2 minuti).
- **Riepilogo** per fiera:
  - totali, complete, bozze, da esportare;
  - grafici per stato export, commerciale, linea prodotto, azioni richieste, nazione, categoria, consenso marketing e giorno.
- Elenco di tutte le schede di tutti i commerciali, con il dettaglio di ognuna.
- **Esporta nuove e modificate (N)**: scarica il CSV con le schede complete mai esportate o modificate dopo l'ultimo export.
  Le schede incluse diventano "Esportata". Si può filtrare per fiera.
- **Esporta tutte le complete**: scarica di nuovo tutto, per esempio se un import è andato storto.
- **Scarica file / Invia a me per email**: il CSV si può scaricare oppure ricevere come allegato.
  L'email va sempre all'indirizzo dell'admin che ha fatto login con Microsoft 365. Serve Amazon SES (vedi sotto).

## Il file CSV

- Separatore `;`, codifica UTF-8 con BOM (Excel e Vtiger leggono correttamente gli accenti).
- Le intestazioni delle colonne sono uguali alle etichette dei campi in Vtiger, così la mappatura dell'import è quasi automatica.
- La colonna `Campagna` contiene il **nome** della fiera.
- Multiselect separati da ` |##| ` (formato di Vtiger). Caselle di controllo: `1` / `0`.

Dopo i campi della scheda, in fondo al file ci sono queste colonne:

| Colonna | Contenuto |
|---|---|
| `Riferimento` | generato dall'app |
| `Assegnato a` | nome e cognome del commerciale (come in Microsoft 365) |
| `ImportatoDa` | `AppFiere <versione>` |
| `IdImportato` | codice univoco della scheda (UUID) |
| `Firma privacy`, `Data firma` | `Si`/`No` e data e ora della firma. L'immagine resta solo nell'app, perché Vtiger non la importa da CSV |
| `Versione informativa` | data e ora del testo privacy in vigore quando la scheda è stata creata (`provvisoria` se non era ancora impostato) |
| `Email commerciale`, `Stato scheda`, `Ultima modifica` | informative, non serve importarle |

### Import in Vtiger (marketing / admin CRM)

1. Le fiere esistono solo nell'app. In Vtiger deve esistere una **Campagna con lo stesso identico nome**,
   altrimenti il campo Campagna resta vuoto.
2. *Schedafiera → Importa*, file CSV, separatore `;`, codifica UTF-8.
3. Mappare le colonne. Al primo import si può salvare la mappatura per riusarla.
4. **Gestione doppioni**: unire in base a `IdImportato`. Così una scheda modificata dopo l'export aggiorna il record esistente
   invece di crearne uno nuovo.
5. `Assegnato a`: Vtiger lo abbina se il nome coincide con quello dell'utente CRM. Altrimenti sceglierlo nell'import.

**Nomi aggiunti a mano** (Competitor e Brand): nel CSV arrivano in maiuscolo come gli altri.
Se Vtiger non accetta all'import un valore che non esiste nel suo menu a tendina, bisogna aggiungerlo prima in Vtiger.
Conviene verificarlo al primo import.

I valori dei menu a tendina sono in `shared/src/picklists.ts` e **devono restare uguali a quelli di Vtiger**.
Se nel CRM si aggiunge o si cambia un valore, va aggiornato anche lì.

## Struttura

| Cartella | Contenuto |
|---|---|
| `shared/` | Codice comune, con test: <br>• definizione dei campi Schedafiera (`fields.ts`) e menu a tendina (`picklists.ts`)<br>• validazione e Riferimento (`reference.ts`)<br>• CSV (`csv.ts`), stato export (`export.ts`), statistiche, fiere, sincronizzazione |
| `backend/` | Infrastruttura AWS (CDK, `lib/stack.ts`) e Lambda API (`src/api.ts`, `src/lib/service.ts`). Con test. |
| `mobile/` | App Expo (iOS, Android, web). Schermate in `src/app/`, traduzioni in `src/i18n/`. |

Per aggiungere o modificare un campo: `shared/src/fields.ts`, più l'etichetta in `mobile/src/i18n/{it,en,es}.ts`.
L'intestazione CSV è in `CRM_LABELS` (`shared/src/csv.ts`).
Per aggiungere una lingua: copiare `mobile/src/i18n/en.ts` e registrarla in `mobile/src/i18n/index.ts`.

## Provarla subito (modalità demo)

Non servono né AWS né Microsoft: l'app parte in modalità demo, con due fiere di prova e le schede salvate solo sul dispositivo.
Anche l'export CSV funziona.

```bash
npm install
cd mobile
npx expo start          # poi "w" per il browser, oppure QR code con l'app Expo Go sul telefono
```

**Demo web su GitHub Pages** (`https://dgomezar.github.io/claude-code/`):
```bash
cd mobile && npm run build:pages      # crea dist/ per il percorso /claude-code
```
Poi pubblicare il contenuto di `mobile/dist` nel branch `gh-pages` (Settings → Pages → Branch `gh-pages`, cartella `/`).
È solo la modalità demo: non contiene dati reali e non si collega ad AWS.

Test automatici: `npm test` (dalla cartella principale). Controllo dei tipi: `npm run typecheck`.

## Messa in produzione

### 1. Microsoft Entra ID (IT, circa 15 minuti)

Portale Azure → **Microsoft Entra ID → Registrazioni app → Nuova registrazione**
1. Nome `App Fiere`, account solo di questa organizzazione.
2. **Autenticazione → Aggiungi piattaforma**
   - *App per dispositivi mobili e desktop*: URI di reindirizzamento `appfiere://auth`
   - *Applicazione a pagina singola (SPA)*: `https://<WebUrl dal deploy AWS>/auth` e, per lo sviluppo, `http://localhost:8081/auth`
3. **Esponi un'API**: URI ID applicazione `api://<client-id>`, poi aggiungi l'ambito `access_as_user` (consenso: amministratori e utenti).
4. **Manifesto**: impostare `"requestedAccessTokenVersion": 2`. In alcuni portali si chiama `accessTokenAcceptedVersion`.
5. **Ruoli app → Crea ruolo**: nome visualizzato `Admin`, valore `Admin`, membri consentiti: Utenti/Gruppi.
6. **Applicazioni aziendali → App Fiere → Utenti e gruppi**: assegnare il ruolo `Admin` al gruppo degli amministratori.
   Facoltativo: impostare *Proprietà → Assegnazione utenti obbligatoria = Sì* e assegnare il gruppo dei commerciali,
   così possono entrare solo loro.
7. Annotare **ID tenant** e **ID applicazione (client)**.

### 2. AWS (una volta)

Prerequisiti: account AWS, AWS CLI configurata, Node 22 o successivo.

```bash
# backend/cdk.json → "entraTenantId" e "entraClientId" con i valori del punto 1
cd mobile && npx expo export --platform web && cd ..   # versione web inclusa nel deploy
cd backend
npx cdk bootstrap        # solo la prima volta per account/regione
npx cdk deploy
```

**Invio del CSV per email (facoltativo)**, con Amazon SES nella stessa regione (eu-south-1):
1. SES → *Identities* → *Create identity* → dominio `morettiforni.com`, poi aggiungere nel DNS i record DKIM indicati.
2. *Request production access*: senza questo passaggio SES invia solo a indirizzi verificati uno per uno.
3. In `backend/cdk.json` impostare `"mailFrom": "App Fiere <app-fiere@morettiforni.com>"` (un indirizzo del dominio verificato).
   Con `mailFrom` vuoto l'app propone solo "Scarica file".

Il deploy stampa `ApiUrl` e `WebUrl`. Il pannello admin si apre su `WebUrl` da qualsiasi browser.

Risorse create:
- API Gateway e una Lambda (con permesso di invio email SES se `mailFrom` è impostato);
- due tabelle DynamoDB, con backup continuo e protezione dalla cancellazione;
- S3 + CloudFront per la versione web.

Costo indicativo: pochi euro al mese, tutto a consumo.

### 3. App sui telefoni

```bash
cd mobile
cp .env.example .env     # compilare EXPO_PUBLIC_API_URL, EXPO_PUBLIC_ENTRA_TENANT_ID, EXPO_PUBLIC_ENTRA_CLIENT_ID
npx eas-cli@latest build --platform all
```

Distribuzione interna:
- iPhone: TestFlight o Apple Business Manager (app personalizzata);
- Android: Google Play (test interno / app privata);
- in alternativa Intune, se usate già la gestione dei dispositivi Microsoft.

Servono un account Apple Developer (99 $/anno) e un account Google Play Console (25 $ una tantum).

## ⚠️ Da fare prima dell'uso in fiera

**Testo dell'informativa privacy**: finché l'admin non lo salva, l'app mostra un testo provvisorio con un avviso rosso nella scheda e nel pannello admin.
Si imposta dal **pannello admin → scheda Privacy**: titolo e testo in italiano, inglese e spagnolo (servono tutte e tre le lingue).
Il testo si salva nel cloud (`PUT /admin/privacy`) e arriva ai telefoni alla sincronizzazione successiva (al massimo 2 minuti),
senza pubblicare una nuova versione dell'app. Una volta salvato, l'avviso rosso sparisce.

## Decisioni sulle liste

- **Doppioni nascosti** nell'app (confermato): `(.031) CATA/Service (B2S)`, `OEMALI`, `IGF - FORNITALIA`, `(TP) TIMOR EST` e la voce `????`.
  Si usano `(.013) CATA/Service (B2S)`, `OEM ALI`, `FORNITALIA` e `(TL) TIMOR EST`. Si cambiano in `HIDDEN_VALUES`, `shared/src/picklists.ts`.
- **Provincia per USA**: tutti i 50 stati più DC.

## Punti aperti

1. **Collegamento diretto a Vtiger**: si può aggiungere in futuro senza cambiare l'app sui telefoni.
   Il backend invierebbe le schede via webservice al posto del CSV.
