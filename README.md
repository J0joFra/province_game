# Campanile — il comune del giorno (versione sito)

Sito statico: nessun server, nessun database. Basta caricare questa cartella su un hosting statico.

## Contenuto
- `index.html` — il gioco
- `comuni.json` — elenco dei 7.896 comuni (nome, provincia, coordinate, abitanti, zona, altitudine)
- `shapes/` — sagome dettagliate dei comuni, un file per provincia (caricati solo quando servono)
- `prov/` — mappe delle province per lo svelamento finale
- `italia.json` — mappa delle province per l'Album
- `manifest.json`, `icon*.png`, `icon.svg` — per installarlo sul telefono come app ("Aggiungi a schermata Home")
- `sw.js` — service worker: salva app e dati sul telefono per giocare offline e manda il promemoria giornaliero

## Album delle figurine e guida

- **Album**: una figurina per ognuna delle 110 province, numerata e ordinata per regione. In alto: **Iniziate** (le tue figurine avviate), **🇮🇹 Italia** (una figurina per regione con la sua percentuale: toccandola vedi le sue province) e **Regioni ▾** (scegli una regione e vedi il completamento delle sue province). Ogni figurina si colora dal basso verso l'alto in base alla percentuale di comuni scoperti; al 100% diventa d'oro. Tappe al 25/50/75% (+1 🧭 ciascuna) e al 100% (+3 🧭).
- Toccando una figurina si apre la **scheda della provincia** (mappa con i comuni scoperti, avanzamento, elenco, "Allenati qui"); da lì la **scheda del comune** (sagoma, abitanti, zona, altitudine, distanza da casa, posizione, quando e come l'hai scoperto). "🔎 I miei comuni" cerca tra tutti i comuni scoperti. Resta disponibile anche la vista 🗺️ Mappa.
- **Modalità esperto 🔥**: si attiva prima del primo tentativo (comune del giorno, archivio, allenamento). Niente indizi, niente jolly mappa, niente filtro provincia, sagoma grigia; XP ×2. La scelta resta per le partite successive.
- **Missioni della settimana 🎯**: 3 per settimana (lunedì–domenica), generate dal numero della settimana e quindi uguali per tutti: una su una regione e due a caso tra comune del giorno, comuni piccoli, esperto, pochi tentativi, zona, comuni nuovi. +1 🧭 e 30 XP ciascuna; tutte e 3: +2 🧭 e una ⭐ figurina speciale della settimana (album → ⭐ Speciali).
- **Rari e doppioni**: comuni sotto 1.000 abitanti 💎 raro (+15 XP), sotto 200 👑 leggendario (+40 XP). Un comune già nell'album è un 🔁 doppione; 3 doppioni = 1 🧭.
- **📤 Condividi album**: immagine 1080×1350 con l'Italia colorata provincia per provincia e i numeri della collezione.
- **Guida iniziale**: al primo avvio un benvenuto e 5 passi illuminati sulla schermata di gioco, più un passo dopo il primo tentativo. Si può rivedere dal pulsante "?".

## App Android (Capacitor)

L'app per Android contiene tutti i file del gioco (funziona offline senza service worker) e usa funzioni native:
promemoria con **notifiche locali** programmate sul telefono (14 giorni avanti, niente server), **condivisione** con il menu di Android (immagine + testo), **tasto indietro**, barre di sistema in tinta col tema. I link condivisi dall'app puntano al sito (`SITE` in `index.html`).

- `npm run sync` copia i file in `www/` e aggiorna il progetto `android/`.
- La compilazione la fa GitHub: **Actions → App Android**. Ogni push su `main` produce l'APK di prova da installare sul telefono; con i segreti della chiave di firma produce anche l'AAB per Google Play. Dettagli in [PLAY_STORE.md](PLAY_STORE.md).
- Per lavorarci in locale: Node 24, JDK 21, Android Studio → `npm ci && npm run sync && npx cap open android`.

## Salvataggio, privacy e cancellazione

- **💾 Codice di salvataggio** (Impostazioni): copia di tutti i dati di gioco sul server (`campanile_backups`), con un codice di 10 caratteri (es. `ABCDE-FGHJK`). Si aggiorna da solo dopo il comune del giorno e quando chiudi l'app. Dal benvenuto o dalle Impostazioni si recupera su un altro telefono.
- **🗑️ Elimina i miei dati** (Impostazioni → Privacy): cancella dal server nome, risultati, sfide create, gruppi, notifiche e salvataggio; facoltativamente anche i dati sul telefono.
- **privacy.html**: informativa privacy (completa i campi evidenziati con nome e email di contatto). I risultati più vecchi di 24 mesi vengono cancellati ogni notte (pg_cron `campanile-pulizia`).
- Pubblicazione su Google Play: vedi [PLAY_STORE.md](PLAY_STORE.md).

## Offline e promemoria
- **Offline:** alla prima apertura con internet il gioco salva in background tutti i comuni (circa 7 MB, salta se il telefono è in modalità risparmio dati). Poi funziona senza rete; serve internet solo per la mappa satellitare del jolly.
- **Aggiornamenti:** la pagina si scarica sempre dalla rete se disponibile, quindi le modifiche arrivano subito. Se cambi i file in `shapes/` o `prov/`, cambia `DATA` in `sw.js` (es. `data-v2`) per far riscaricare i dati.
- **Promemoria:** notifiche push vere tramite Supabase (vedi sotto). Dalle Impostazioni si può anche aggiungere un evento giornaliero a Google Calendar o scaricare un file `.ics`.

## Statistiche di tutti (Supabase)
- Tabella `campanile_results`: per ogni giorno solo un codice casuale del telefono, il numero di tentativi e se è stato indovinato. Nessun dato personale.
- Funzione `supabase/functions/campanile-stats`: salva il risultato del comune del giorno (non quelli dell'archivio) e restituisce percentuale di vittorie, media e distribuzione dei tentativi. Nella schermata del risultato compare "🌍 62% l'ha indovinato · media 3,4 · meglio del 40%".

## Amici: sfide e classifiche (Supabase)
Funzione `supabase/functions/campanile-social`, tabelle `campanile_players`, `campanile_challenges`, `campanile_challenge_results`, `campanile_groups`, `campanile_members`.
- **Sfida un amico**: scegli un comune e mandi il link `?s=codice`. Chi lo apre gioca quel comune con gli stessi indizi e vede la classifica della sfida. Chi ha creato la sfida riceve +1 🧭 per ogni amico che la gioca (fino a 3 per sfida).
- **Gruppi**: link di invito `?g=codice` o codice di 6 caratteri. Classifica con il risultato di oggi e i punti degli ultimi 7 giorni.
- **Classifiche di provincia, regione e Italia**: ultimi 7 giorni. Compare solo chi sceglie di partecipare (nome + comune di casa).
- **Punti**: comune del giorno indovinato = 7 − tentativi (6 al primo colpo, 1 al sesto o con il tentativo extra), perso = 0.
- Il telefono è identificato da un codice casuale; sul server ci sono solo il nome scelto, la provincia/regione (se partecipi) e i risultati.

## Notifiche push (Supabase)
Server: progetto Supabase `dati-json`, tutto con nomi `campanile*` per non toccare il resto.
- `supabase/migrations/…_campanile_push.sql` — tabelle `campanile_push` (iscritti: indirizzo push, ora scelta, fuso orario, ultimo giorno giocato) e `campanile_config` (chiavi VAPID e codice per l'invio programmato). RLS attivo e nessun accesso pubblico: ci lavora solo la funzione.
- `supabase/functions/campanile-push/index.ts` — funzione unica: iscrizione, aggiornamento, disiscrizione, notifica di prova, "tra 2 ore" e invio programmato. Le chiavi VAPID le ha generate la funzione e restano nel database.
- **pg_cron** chiama la funzione ogni 15 minuti e manda la notifica a chi ha superato l'ora scelta e non ha ancora giocato (una al giorno).

La notifica la compone il telefono (`sw.js`), così nome e risultati restano sul dispositivo:
- titolo e testo cambiano in base a nome, serie, risultato di ieri e livello ("🔥 Marco, serie di 4 giorni!", "Rivincita? Ieri era Scandiano…");
- icona dell'app, icona bianca `badge.png` per la barra di stato, e come immagine grande la **sagoma del comune del giorno**;
- pulsanti "🎯 Gioca ora" e "⏰ Tra 2 ore".

Se pubblichi il sito su un altro dominio non serve cambiare nulla. Per usare un altro progetto Supabase: applica la migrazione, pubblica la funzione con `verify_jwt` disattivato, crea il job cron (vedi la migrazione) e aggiorna `PUSH_FN` e `VAPID_PUB` in `index.html` e `PUSH_FN` in `sw.js`.

## Pubblicarlo online (gratis)
**Netlify Drop** (il più semplice): vai su https://app.netlify.com/drop e trascina la cartella. Ottieni subito un indirizzo pubblico.

**Vercel**: `npx vercel` dentro la cartella, oppure importa la cartella da un repository GitHub.

**GitHub Pages**: crea un repository, carica i file, poi Settings → Pages → Deploy from branch → `main` / root.

Poi puoi collegare un dominio tuo (es. campanile.it) dal pannello dell'hosting.

> Il gioco va aperto da un indirizzo web (http/https). Aprendo `index.html` con doppio clic dal computer i dati non si caricano: per provarlo in locale usa `npx serve` o `python3 -m http.server` nella cartella.

## Immagini satellitari
Il jolly mappa usa **Leaflet** con le immagini **Esri World Imagery**, che non richiedono chiave.
Condizioni d'uso Esri: gratuito per usi non commerciali con l'attribuzione (già mostrata in basso a destra sulla mappa).
Se il gioco diventa commerciale (pubblicità, abbonamenti) serve un account ArcGIS Location Platform, oppure passare a Mapbox.

### Passare a Mapbox
1. Crea un account su https://account.mapbox.com e copia il tuo *access token* pubblico (inizia con `pk.`).
2. In `index.html` cerca:
   ```js
   const MAP_PROVIDER = "esri";
   const MAPBOX_TOKEN = "";
   ```
   e cambia in:
   ```js
   const MAP_PROVIDER = "mapbox";
   const MAPBOX_TOKEN = "pk.il-tuo-token";
   ```
3. Nel pannello Mapbox limita il token al tuo dominio (URL restrictions), così nessuno può usarlo altrove.

Mapbox ha una quota gratuita mensile; oltre si paga in base alle tessere caricate.

## Fonti dei dati
- Confini comunali: ISTAT, confini amministrativi generalizzati (CC-BY 3.0); openpolis/geojson-italy
- Coordinate dei municipi: opendatasicilia/comuni-italiani
- Popolazione: matteocontrini/comuni-json
- Altitudine: Mapzen/AWS Terrain Tiles

I progressi dei giocatori (serie, album, bussole) restano salvati nel browser di ciascuno (localStorage).
