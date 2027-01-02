# Astra Outreach

Strumento interno di Astra Agency: trova attività italiane senza sito (o con
un sito messo male), scrive loro un'email su misura, raccoglie le risposte e
porta a una call.

---

## ⚠️ Prima di tutto: questo repository è pubblico

`TEST-ASTRA-MEDIA` è un repository **pubblico** e il workflow di deploy
pubblica l'intera cartella su GitHub Pages. Per questo:

- astragency.it e' servito da Cloudflare Pages, che pubblica tutta la
  cartella: `_redirects` impedisce che `outreach/` si apra dal sito;
- il deploy ha un **controllo di sicurezza** che lo fa fallire se un `.env`, un
  database o una chiave finiscono per sbaglio nei file da pubblicare;
- `.env`, `*.db` e `outreach/data/` sono in `.gitignore`: **i dati dei lead non
  entrano mai in git**.

Il codice però resta pubblico. **Appena puoi, sposta questo progetto in un
repository privato**: i dati personali dei lead e la strategia commerciale non
hanno motivo di stare in vetrina. Quando lo crei:

```bash
git subtree split --prefix=outreach -b outreach-solo
# poi dal nuovo repo privato: git pull <percorso-locale> outreach-solo
```

---

## Struttura

```
outreach/
├── prisma/
│   ├── schema.prisma     modello dati di tutto il flusso
│   └── seed.ts           dati finti per lavorare sull'interfaccia
├── src/
│   ├── app/              dashboard Next.js (App Router)
│   │   ├── page.tsx              pipeline + ricerca
│   │   ├── azioni.ts             server action (unico punto che scrive sul db)
│   │   ├── lead/nuovo/           inserimento a mano
│   │   ├── lead/[id]/            scheda completa del lead
│   │   ├── approvazioni/         coda email da approvare
│   │   └── risposte/             risposte lette dall'AI + scelta orario call
│   ├── componenti/
│   └── lib/
│       ├── db.ts         client Prisma
│       ├── tipi.ts       valori ammessi ed etichette (fonte di verità)
│       └── util.ts       link WhatsApp, date, fasce orarie
└── worker/               ricerca, analisi, invio, ciclo quotidiano, risposte, apprendimento
```

**Perché tutto in TypeScript invece di Python per i worker**: dashboard e
worker condividono lo stesso schema Prisma e gli stessi tipi. Un campo
rinominato diventa un errore di compilazione ovunque, invece di un `KeyError`
scoperto in produzione. Se poi per lo scraping servisse una libreria Python, si
aggiunge un worker a parte: il database resta il punto d'incontro.

---

## Dove gira

La dashboard sta **online**, raggiungibile da telefono, tablet e computer.
Non su `localhost`: altrimenti funzionerebbe solo sul Mac, e solo acceso.

Questo pero' significa che l'indirizzo e' pubblico e dentro ci sono **dati
personali di persone reali**. Perche' sia una cosa seria e non un foglio
lasciato sul tavolo:

- **nessuna pagina si apre senza password.** Il controllo sta nel
  `middleware`, non nelle singole pagine: una pagina nuova nasce protetta,
  invece di esserlo se qualcuno si ricorda di proteggerla;
- la password non e' salvata da nessuna parte, solo la sua impronta
  **PBKDF2 con 200.000 giri**, che rende lentissimo provarla a tentativi;
- il cookie di sessione e' **httpOnly** (JavaScript non lo legge), firmato,
  e vale 14 giorni;
- senza `PASSWORD_HASH` e `SESSION_SECRET` il modulo di accesso si rifiuta
  di funzionare, invece di lasciare aperto.

### Messa online (Cloudflare)

La dashboard e' un Worker (`astra-outreach`) con database D1, nello stesso
account del sito. Dal Terminale, dentro `outreach/`:

1. `npm install` e poi `npx wrangler login`
2. il database D1 `astra-outreach` esiste gia' (giurisdizione UE, id in
   `wrangler.jsonc`)
3. `npm run db:online` crea le tabelle
4. `npm run password -- "una password lunga"`; copia `.env.example` in
   `.env.segreti` e compilalo
5. `npm run pubblica`, poi `npm run segreti`

Indirizzo: `https://outreach.astragency.it`. Finche' mancano i segreti non si
entra e il ciclo non parte.

Il piano gratuito concede 10 ms di calcolo per richiesta. Se compare l'errore
1102, serve il piano Workers a pagamento.

### Prove in locale

```bash
npm install
npm run setup          # D1 locale con dati finti
npm run dev            # http://localhost:3100
npm run prova:cloudflare   # nel motore vero di Cloudflare
```

## A che punto siamo

| # | Passo del flusso | Stato |
|---|------------------|-------|
| 1 | Ricerca lead | ✅ fatto su OpenStreetMap (`src/worker/ricerca.ts`) |
| 1b | Ricerca quotidiana con scheda e bozza | ✅ fatto — scrive da solo solo ai clienti approvati |
| 2 | Analisi del sito (esiste? quanto è messo male?) | ✅ fatto |
| 3 | Generazione email su misura | ✅ fatto (LLM, con modello interno di riserva) |
| 3b | Approvazione manuale prima dell'invio | ✅ fatto |
| 4 | Invio con dominio dedicato, SPF/DKIM/DMARC | ✅ fatto — acceso (`INVIO_ATTIVO`) |
| 5 | Lettura risposte, replica suggerita, apprendimento | ✅ fatto — serve `IMAP_PASSWORD` |
| 6 | Dashboard (anche da telefono) | ✅ fatto |
| 7 | Conferma call via email + Meet | parziale: la call si fissa, l'email di conferma no |
| 8 | Bottone WhatsApp dopo la risposta | ✅ fatto |
| — | Disiscrizione con link personalizzato | ✅ fatto e verificato in rete |

### Configurazione in rete, già fatta

- **SPF** su `astragency.it` (prima non c'era: chiunque poteva spedire a nome tuo)
- **`proposte.astragency.it`** autenticato su Brevo, con DKIM — il mittente è isolato
  dal dominio con cui si lavora
- **`/api/disiscrizione`** sul Worker: link firmato, conferma, scrittura su Firestore
- **`/api/debug`** chiuso: era una GET aperta che mostrava l'email del service account

La dashboard è costruita sullo schema definitivo: quando i worker arriveranno,
riempiranno tabelle che le pagine già leggono. Non ci sarà da rifare nulla.

---

## Le regole scritte nel codice, non nelle buone intenzioni

Tre vincoli sono applicati dal programma, così non dipendono dal ricordarsene:

**Niente WhatsApp a freddo.** Il bottone "Apri chat" compare solo se il lead ha
già risposto via email (`haRisposto` in `lead/[id]/page.tsx`). Scrivere per
primi su WhatsApp viola le regole di Meta e fa chiudere il numero.

**Lista di esclusione controllata all'ingresso.** Inserendo un lead la cui
email è nella tabella `Soppressione`, il salvataggio viene rifiutato. Il
controllo va ripetuto anche al momento dell'invio, quando il worker esisterà.

**Numeri di telefono validati.** `numeroPerWhatsapp()` restituisce `null` se il
numero non è un cellulare italiano plausibile, così il bottone non compare
invece di aprire una chat verso un numero inesistente.

### Lavori pianificati

Il primo contatto parte sempre da una scelta di una persona: «Invia email» (subito) o
«Approva: ci pensa lui». Con il secondo il sistema scrive e risponde da solo a quel
cliente (`src/worker/auto.ts`) finché fissa una call o riceve un numero WhatsApp:

- solo con `INVIO_ATTIVO` e l'interruttore in «Automatico» accesi;
- con «Manda senza chiedermi» le prime email vanno in fila da sole (`mettiInFila`), tranne
  quelle con promesse o dati mancanti, che restano in «Da inviare»;
- solo lun-ven 9-18 ora italiana, mai nei festivi (`src/lib/calendario.ts`);
- ogni replica passa da `controlla()`: prezzi nella fascia, orari liberi, niente
  sconti, garanzie o link. Al primo dubbio si ferma e avvisa. Prove: `prove/automatico.ts`.

- **Ogni mezz'ora, 7-16 UTC** (`/api/ciclo`): una volta al giorno rilegge correzioni e reazioni e aggiorna «Imparato».
- **Ogni cinque minuti, giorno e notte** (`/api/schede`): in orario manda le
  prime email approvate, una ogni mezz'ora o quante ne sceglie il titolare per il primo
  giorno utile («Prossimi invii», `src/lib/quando.ts`). Prima di scrivere controlla che il dominio
  riceva posta (`src/worker/indirizzo.ts`). Negli altri giri cerca attività nei capoluoghi di
  tutta Italia (`src/lib/citta.ts`, o solo in `RICERCA_CITTA` se impostata), guarda il sito, prepara scheda e bozza in «Da inviare». Fino a
  `BOZZE_AL_GIORNO`, e si ferma con `BOZZE_IN_ATTESA_MAX` bozze in coda. Se il
  limite gratuito di Groq finisce, poche bozze le scrive Workers AI e le altre restano col
  testo di partenza finché `adatta.ts` non le riscrive.
- **Ogni cinque minuti** (`posta.js`): legge `IMAP_USER` senza modificare niente e porta in
  «Risposte» solo le email dei contatti a cui abbiamo scritto. Serve il segreto
  `IMAP_PASSWORD`; senza, non fa niente.
  Poi manda le risposte pronte: ognuna aspetta 4-12 minuti (`src/lib/quando.ts`),
  e i giri sono ai minuti 2, 7, 12… per non scrivere mai in punto.
  Infine salva in «Inviati» della stessa casella una copia delle email partite da
  Brevo. Prove: `prove/posta.mjs`.

Le email le scrive Groq se c'è il segreto `GROQ_API_KEY`, con Workers AI di riserva; le
risposte dei clienti le legge solo Workers AI. Ogni correzione conta dalla email dopo
(`lezioni` in `src/worker/impara.ts`).

`Memoria` conserva solo impronte SHA-256 delle aziende già viste, così non tornano
nemmeno dopo aver eliminato la scheda. Le bozze usano Workers AI (binding `AI`);
se non risponde resta il testo di partenza.

Dopo aver aggiunto una migrazione va eseguito l'SQL sul database **prima** di
pubblicare: il deploy non lo fa.

### Consenso: da risolvere prima di accendere `INVIO_ATTIVO`

L'art. 130 del Codice Privacy chiede il **consenso preventivo** per le email
promozionali, anche verso le aziende. Che l'indirizzo sia pubblico non basta, e
il «legittimo interesse» usato come valore di difetto in `baseGiuridica` non
copre questo caso. Il titolare ha sentito un legale: tenere agli atti il parere
scritto.

Per sua scelta il testo delle email non ha link a informativa e disiscrizione,
solo la firma. Resta l'intestazione List-Unsubscribe. Chi risponde "no" va escluso
a mano dalla scheda del contatto.

### GDPR: cosa è già previsto e cosa manca

Previsto nello schema:

- `tipoSoggetto` distingue la **ditta individuale** (i cui contatti sono dati
  personali a tutti gli effetti) dalla società, e la scheda lead mostra un
  avviso;
- `baseGiuridica` registra *perché* possiamo contattare quel soggetto, prima di
  farlo;
- `Soppressione` tiene disiscrizioni, bounce, reclami e Registro Opposizioni;
- `EventoLog` è il diario di cosa è stato fatto e quando: serve a dimostrare la
  conformità se qualcuno la chiede;
- "Elimina definitivamente" cancella davvero lead e storico (diritto all'oblio).

Ancora da fare, e **nessuna email deve partire prima**:

1. link di disiscrizione **funzionante** (una pagina vera, non un indirizzo
   finto) e in ogni email;
2. identificazione completa del mittente nel piè di pagina: ragione sociale,
   indirizzo, P.IVA;
3. (tolta per scelta del titolare: informativa linkata nell'email);
4. verifica sul Registro Pubblico delle Opposizioni per le ditte individuali;
5. SPF, DKIM e DMARC sul dominio secondario, **prima** del primo invio.

Sul volume non c'è un tetto, per scelta del titolare. In automatico parte una prima
email ogni mezz'ora (18 al giorno, salvo scelta diversa per un giorno); quelle mandate a mano si aggiungono,
e conviene salire piano. Un dominio nuovo che manda 500 email il primo giorno
finisce nello spam e non ne esce più.
