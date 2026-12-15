# Campanile su Google Play

L'app è un progetto **Capacitor** (cartella `android/`): i file del gioco sono dentro l'app, non serve un dominio.
Package: `app.campanile.gioco` (non si può cambiare dopo la prima pubblicazione).

## 1. Provare l'app sul telefono (APK di prova)
1. Su GitHub: **Actions → App Android → l'ultima esecuzione verde → Artifacts → campanile-debug-apk**.
2. Scarica lo zip sul telefono, aprilo e installa `app-debug.apk` (Android chiede di consentire l'installazione da questa fonte).
Si può avviare a mano anche da **Actions → App Android → Run workflow**.

## 2. Chiave di firma (una volta sola)
Serve per firmare l'AAB da caricare su Play. Sul tuo computer (serve Java, già incluso in Android Studio):

```bash
keytool -genkeypair -v -keystore campanile.keystore -alias campanile -keyalg RSA -keysize 2048 -validity 10000
```

Conserva `campanile.keystore` e le password in un posto sicuro (con la "Firma dell'app di Google Play" attiva questa diventa la chiave di caricamento: se la perdi si può reimpostare dalla Play Console, ma è una seccatura).

Poi in GitHub: **Settings → Secrets and variables → Actions → New repository secret**:

| Nome | Valore |
|---|---|
| `CAMPANILE_KEYSTORE_BASE64` | il contenuto di `base64 -w0 campanile.keystore` (su Mac: `base64 -i campanile.keystore`) |
| `CAMPANILE_KEYSTORE_PASSWORD` | password del keystore |
| `CAMPANILE_KEY_ALIAS` | `campanile` |
| `CAMPANILE_KEY_PASSWORD` | password della chiave (spesso uguale) |

Dalla build successiva in Artifacts c'è anche **campanile-release-aab** → `app-release.aab`, da caricare su Play. Il numero di versione (`versionCode`) cresce da solo a ogni build.

## 3. Play Console
- **Crea app** → nome "Campanile — il comune del giorno", gioco, gratuito.
- **Test → Test interno** (o chiuso): carica `app-release.aab`, aggiungi i tester. Account personali creati dopo novembre 2023: test chiuso con almeno 12 tester per 14 giorni prima della produzione.
- **Scheda dello Store**: icona `icon-512.png`, screenshot in `screenshots/`, grafica in evidenza 1024×500 (da fare), descrizione breve e completa.
- **Norme dell'app**: informativa privacy → `https://j0jofra.github.io/province_game/privacy.html` (completa prima nome ed email); accesso all'app: nessun login; annunci: no; classificazione contenuti: questionario — rispondi **sì** a "gli utenti possono interagire / scambiarsi contenuti" (nomi, messaggi delle sfide, gruppi), e indica che ci sono filtro, segnalazione e blocco; pubblico: 13+ consigliato (con sotto i 13 scattano i requisiti Famiglie).
- **Eliminazione account/dati**: in app (Impostazioni → Privacy → Elimina i miei dati); come URL indica la pagina privacy, sezione "Come eliminare i tuoi dati".

## 4. Sicurezza dei dati
- Raccoglie dati: **Sì**. Condivisi con terze parti: **No**. Crittografati in transito: **Sì**. L'utente può chiederne l'eliminazione: **Sì**.
- *Informazioni personali → Nome* (facoltativo, soprannome): funzionalità app.
- *Attività nell'app → Altri contenuti generati dall'utente* (risultati, sfide, messaggi): funzionalità app.
- *Identificatori dispositivo o altri ID* (codice casuale del dispositivo): funzionalità app.
- La provincia è scelta a mano dall'utente, non letta dal GPS: nessun dato di posizione.
- Nessun dato usato per pubblicità o analisi.

## 4b. Moderazione (contenuti creati dagli utenti)
Nomi, messaggi delle sfide e nomi dei gruppi sono visibili ad altri: Google chiede filtro, segnalazione e blocco. Ci sono tutti:
- **Filtro**: parolacce, insulti e bestemmie bloccati nel gioco e sul server (`badText` in `index.html` e in `campanile-social`). Per aggiungere parole modifica `BADSUB`/`BADTOK` in **entrambi** i file.
- **Segnala**: si tocca un giocatore in qualsiasi classifica, il messaggio di una sfida o "Segnala il nome del gruppo". Dopo 3 persone diverse (2 per un messaggio) il contenuto si nasconde da solo.
- **Blocca**: dal tocco su un giocatore; vale solo su quel telefono.
- **Regole**: `privacy.html#it-regole`, linkate sotto ogni campo di testo.

Controlla le segnalazioni ogni tanto, dal SQL editor di Supabase:
```sql
-- segnalazioni da rivedere
select kind, ref, snapshot, count(distinct by_dev) as quanti, max(created_at) as ultima
from campanile_reports where not reviewed group by kind, ref, snapshot order by quanti desc, ultima desc;
-- nascondi a mano un nome (ref = pid), un messaggio o un gruppo (ref = codice)
update campanile_players set hidden = true where pid = '...';
update campanile_challenges set msg_hidden = true where code = '...';
update campanile_groups set hidden = true where code = '...';
-- segna come viste
update campanile_reports set reviewed = true where ref = '...';
```

## 5. Aggiornamenti
Ogni modifica al gioco: push su `main` → nuova build in Actions → carica il nuovo AAB su Play. Il sito si aggiorna subito, l'app dopo la revisione di Google (di solito poche ore).
