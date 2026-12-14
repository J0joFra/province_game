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

## Offline e promemoria
- **Offline:** alla prima apertura con internet il gioco salva in background tutti i comuni (circa 7 MB, salta se il telefono è in modalità risparmio dati). Poi funziona senza rete; serve internet solo per la mappa satellitare del jolly.
- **Aggiornamenti:** la pagina si scarica sempre dalla rete se disponibile, quindi le modifiche arrivano subito. Se cambi i file in `shapes/` o `prov/`, cambia `DATA` in `sw.js` (es. `data-v2`) per far riscaricare i dati.
- **Promemoria:** usa le notifiche con il *periodic background sync* di Chrome per Android. Funziona solo con l'app **installata** sulla schermata Home e l'orario non è preciso (lo decide Android, in base a quanto usi l'app). In alternativa, dalle Impostazioni si può aggiungere un evento giornaliero a Google Calendar o scaricare un file `.ics`. Per notifiche a orario esatto servono le notifiche push con un piccolo server.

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
