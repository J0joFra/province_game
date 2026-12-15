# Campanile su Google Play (TWA)

L'app Android è una **Trusted Web Activity**: un guscio che apre il sito in Chrome a schermo intero. Il gioco resta il sito: ogni aggiornamento pubblicato online arriva subito anche nell'app, senza ripubblicare.

## 1. Prima di iniziare
- Il sito deve essere su **HTTPS** e su un dominio in cui puoi mettere un file in `/.well-known/` **alla radice** (es. `https://campanile.app/.well-known/assetlinks.json`). Un sito di progetto GitHub Pages (`utente.github.io/province_game/`) non va bene: usa un dominio tuo, oppure Netlify/Vercel.
- Completa `privacy.html` (nome e email) e verifica che sia raggiungibile.

## 2. Generare l'app
Sul tuo computer (serve Node.js; Bubblewrap scarica da solo JDK e Android SDK):

```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://TUO-DOMINIO/manifest.json
bubblewrap build
```

Durante `init` scegli: package `app.campanile.gioco` (o simile, non si cambia più), nome "Campanile", colore `#0e1f2e`, notifiche **sì** (delega le notifiche web all'app). Bubblewrap crea una **chiave di firma** (`android.keystore`): conservala con la password, senza non potrai più aggiornare l'app.

In alternativa senza riga di comando: https://www.pwabuilder.com → inserisci l'indirizzo → Android → scarica il pacchetto.

## 3. Digital Asset Links
Dopo il primo caricamento su Play Console, in **Integrità app → Firma dell'app** copia l'impronta **SHA-256** della chiave di firma di Google Play. Crea `.well-known/assetlinks.json` alla radice del dominio:

```json
[{"relation":["delegate_permission/common.handle_all_urls"],
  "target":{"namespace":"android_app","package_name":"app.campanile.gioco",
  "sha256_cert_fingerprints":["AA:BB:...:FF"]}}]
```

Se manca o è sbagliato, l'app mostra la barra dell'indirizzo in alto.

## 4. Scheda del Play Store
- Icona 512×512: `icon-512.png`. Grafica in evidenza 1024×500: da preparare.
- Screenshot: cartella `screenshots/` (1080×2340).
- Categoria: Giochi → Rompicapo (o Quiz). Classificazione contenuti: nessun contenuto sensibile, nessun acquisto.
- Pubblico: tutte le età, ma non "progettata per bambini" (evita i requisiti Famiglie finché ci sono classifiche e sfide).

## 5. Sicurezza dei dati (Play Console)
- Raccoglie dati: **Sì**. Condivisi con terze parti: **No**. Crittografati in transito: **Sì**. Eliminabili dall'utente: **Sì** (Impostazioni → Privacy → Elimina i miei dati; link all'informativa).
- Tipi di dati:
  - *Informazioni personali → Nome* (facoltativo, soprannome per classifiche): funzionalità app.
  - *Posizione approssimativa*: **No** (la provincia è scelta a mano, non letta dal GPS) — se il revisore la considera posizione, indicala come "approssimativa, facoltativa, funzionalità app".
  - *Attività nell'app → Interazioni/Altri contenuti generati dall'utente* (risultati, sfide, messaggi delle sfide): funzionalità app.
  - *Identificatori dispositivo o altri ID* (codice casuale del dispositivo, iscrizione alle notifiche): funzionalità app.
- Nessun dato usato per pubblicità o analisi.

## 6. Test e uscita
Account personali creati dopo novembre 2023: test chiuso con almeno 12 tester per 14 giorni consecutivi prima della produzione. Account più vecchi o aziendali: puoi passare direttamente a produzione (consigliato comunque un test interno).
