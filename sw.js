/* Campanile — service worker: gioco offline + promemoria giornaliero */
const VER = "campanile-2026-12-15g";
const APP = "app-" + VER;          // pagina, icone, librerie
const DATA = "data-v1";            // comuni, sagome, province (cambiano di rado)
const STATE = "campanile-state";   // stato per il promemoria, scritto dalla pagina
const SHELL = ["./", "index.html", "manifest.json", "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png", "badge.png", "privacy.html"];
const LIBS = ["https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const app = await caches.open(APP);
    await app.addAll(SHELL);
    const data = await caches.open(DATA);
    await data.addAll(["comuni.json", "italia.json"]);
    await Promise.all(LIBS.map(u => fetch(u, {mode:"cors"}).then(r => r.ok && app.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("app-") && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isData = u => /\/(comuni|italia)\.json$|\/(shapes|prov)\/[A-Z]{2}\.json$/.test(u.pathname);

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  // pagina: prima la rete (così gli aggiornamenti arrivano subito), senza rete la copia salvata
  if (req.mode === "navigate") {
    const isApp = /\/(index\.html)?$/.test(u.pathname);   // altre pagine (es. privacy.html) non sostituiscono il gioco
    e.respondWith(fetch(req).then(r => { if (isApp && r.ok) { const c = r.clone(); caches.open(APP).then(x => x.put("index.html", c)); } return r; })
      .catch(async () => isApp ? (await caches.match("index.html")) || (await caches.match("./")) : (await caches.match(req)) || (await caches.match("index.html"))));
    return;
  }
  // dati dei comuni: dalla copia salvata, aggiornata in background
  if (u.origin === location.origin && isData(u)) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA), hit = await cache.match(req, {ignoreSearch:true});
      const net = fetch(req).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })());
    return;
  }
  // resto della app, librerie e font: copia salvata, altrimenti rete (e la salvo)
  if (u.origin === location.origin || u.host === "unpkg.com" || u.host === "fonts.googleapis.com" || u.host === "fonts.gstatic.com") {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok || r.type === "opaque") { const c = r.clone(); caches.open(APP).then(x => x.put(req, c)); }
      return r;
    })());
  }
  // le immagini satellitari non si salvano: servono internet
});

/* la pagina chiede di scaricare tutti i dati per giocare offline */
self.addEventListener("message", e => {
  const m = e.data || {};
  if (m.type === "warm" && Array.isArray(m.urls)) e.waitUntil(warm(m.urls, e.source));
});
async function warm(urls, client) {
  const cache = await caches.open(DATA);
  let done = 0;
  for (const u of urls) {
    try { if (!(await cache.match(u))) { const r = await fetch(u); if (r.ok) await cache.put(u, r); } done++; } catch (err) {}
  }
  if (client) client.postMessage({type:"warmed", done, total:urls.length});
}

/* ===== notifiche push (server: Supabase, funzione campanile-push) ===== */
const PUSH_FN = "https://noleeodnpfautgbhpmdv.supabase.co/functions/v1/campanile-push";
const EPOCH = new Date(2026, 11, 12);
const dayNo = d => { const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return Math.round((a - EPOCH) / 864e5) + 1; };
async function readState() {
  try { const r = await (await caches.open(STATE)).match("state"); return r ? await r.json() : {}; } catch (e) { return {}; }
}

/* comune del giorno: stessa estrazione della pagina */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
async function cachedJson(url) {
  const r = (await caches.match(url, {ignoreSearch:true})) || (await fetch(url));
  return r.json();
}
let POOL = null, CIDX = null;
async function dailyComune(n) {
  if (!POOL) {
    const d = await cachedJson("comuni.json");
    CIDX = {}; d.c.forEach(c => CIDX[c[0]] = c);
    POOL = shuffle(d.c.filter(c => c[5] >= 5000).map(c => c[0]).sort(), mulberry(20261212));
  }
  const id = POOL[((n - 1) % POOL.length + POOL.length) % POOL.length];
  return CIDX[id];
}
/* sagoma del comune del giorno disegnata come immagine grande della notifica */
async function silhouette(n, light) {
  try {
    if (typeof OffscreenCanvas === "undefined") return undefined;
    const c = await dailyComune(n), shapes = await cachedJson("shapes/" + c[2] + ".json"), sh = shapes[c[0]];
    if (!sh) return undefined;
    const [w, h, d] = sh, W = 720, H = 360, cv = new OffscreenCanvas(W, H), x = cv.getContext("2d");
    const g = x.createRadialGradient(W/2, H/2, 10, W/2, H/2, W/1.6);
    g.addColorStop(0, light ? "#ffffff" : "#24486a"); g.addColorStop(1, light ? "#e9eff5" : "#0e1f2e");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const k = Math.min((W * .8) / w, (H * .8) / h);
    x.translate((W - w * k) / 2, (H - h * k) / 2); x.scale(k, k);
    const p = new Path2D(d);
    x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 24 / k; x.shadowOffsetY = 8 / k;
    x.fillStyle = "#ff7a3d"; x.fill(p);
    x.shadowColor = "transparent"; x.lineWidth = 2 / k; x.strokeStyle = light ? "#b94b14" : "#ffd2bd"; x.stroke(p);
    const blob = await cv.convertToBlob({type:"image/jpeg", quality:.86}), b = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return "data:image/jpeg;base64," + btoa(s);
  } catch (e) { return undefined; }
}
/* testo personalizzato: nome, serie, risultato di ieri, livello */
function pick(arr, n) { return arr[((n % arr.length) + arr.length) % arr.length]; }
async function compose(n, kind) {
  const st = await readState(), nick = (st.nick || "").trim(), hey = nick ? nick + ", " : "";
  const last = st.last && st.last.n === n - 1 ? st.last : null;
  let title, body;
  if (kind === "test") {
    title = `🔔 ${nick ? "Ciao " + nick + "!" : "Notifiche attive!"}`;
    body = `Ogni giorno alle ${st.hour ?? 9}:00 ti avviso del nuovo comune, solo se non hai ancora giocato. Ecco la sagoma di oggi 👇`;
  } else if (st.streak >= 2) {
    title = `🔥 ${hey}serie di ${st.streak} giorni!`;
    body = pick([`Il comune N° ${n} ti aspetta: non spezzare la serie.`, `Ancora un comune e sono ${st.streak + 1} giorni di fila.`, `La serie è in gioco: riconosci la sagoma di oggi?`], n);
  } else if (last && !last.won) {
    title = `🔔 ${nick ? nick + ", rivincita?" : "Rivincita?"}`;
    body = `Ieri era ${last.name}. Oggi c'è un comune nuovo da indovinare.`;
  } else if (last && last.won) {
    title = `🎯 ${hey}ieri ${last.name} in ${last.tries}!`;
    body = pick([`Ci riesci anche oggi? Il comune N° ${n} è pronto.`, `Nuova sagoma, nuovo comune: sei ${st.level || "pronto"}?`], n);
  } else {
    title = pick([`🔔 ${hey}il comune N° ${n} è pronto`, `🗺️ ${hey}riconosci questa sagoma?`, `🔔 Nuovo comune del giorno${nick ? ", " + nick : ""}`], n);
    body = pick([`6 tentativi per indovinarlo. Da dove parti?`, `È vicino a casa tua o dall'altra parte d'Italia?`, `${st.level ? "Livello " + st.level + ": " : ""}oggi tocca a un comune nuovo.`], n);
  }
  const options = {
    body, icon:"icon-192.png", badge:"badge.png", tag:"campanile-daily", renotify:true,
    timestamp:Date.now(), vibrate:[90, 50, 90], data:{n, url:"./"},
    actions: kind === "test" ? [{action:"play", title:"🎯 Gioca"}] : [{action:"play", title:"🎯 Gioca ora"}, {action:"later", title:"⏰ Tra 2 ore"}],
  };
  if (st.sil !== false) { const img = await silhouette(n, st.light); if (img) options.image = img; }
  return {title, options};
}
async function notify(n, kind) {
  const {title, options} = await compose(n, kind);
  await self.registration.showNotification(title, options);
}
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) {}
  e.waitUntil((async () => {
    const n = d.n || dayNo(new Date()), st = await readState();
    // se nel frattempo hai già giocato, niente promemoria (ma Chrome vuole comunque una notifica: la mando solo per i test)
    if (d.t !== "test" && st.done === n) return;
    await notify(n, d.t === "test" ? "test" : "daily");
  })());
});
self.addEventListener("message", e => {
  const m = e.data || {};
  if (m.type === "preview") e.waitUntil(notify(m.n || dayNo(new Date()), m.kind || "daily"));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  if (e.action === "later") {
    e.waitUntil((async () => {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) await fetch(PUSH_FN, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({a:"later", endpoint:sub.endpoint})}).catch(() => {});
    })());
    return;
  }
  e.waitUntil((async () => {
    const cl = await self.clients.matchAll({type:"window", includeUncontrolled:true});
    for (const c of cl) if ("focus" in c) { c.postMessage({type:"open-today"}); return c.focus(); }
    return self.clients.openWindow("./");
  })());
});
self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil((async () => {
    const st = await readState();
    const key = e.oldSubscription && e.oldSubscription.options && e.oldSubscription.options.applicationServerKey;
    if (!key) return;
    const sub = await self.registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:key});
    await fetch(PUSH_FN, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({a:"sub", sub:sub.toJSON(), hour:st.hour ?? 9, tz:st.tz || "Europe/Rome", done:st.done || 0})});
  })());
});
