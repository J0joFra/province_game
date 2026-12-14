/* Campanile — service worker: gioco offline + promemoria giornaliero */
const VER = "campanile-2026-12-14";
const APP = "app-" + VER;          // pagina, icone, librerie
const DATA = "data-v1";            // comuni, sagome, province (cambiano di rado)
const STATE = "campanile-state";   // stato per il promemoria, scritto dalla pagina
const SHELL = ["./", "index.html", "manifest.json", "icon.svg", "icon-192.png", "icon-512.png"];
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
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(APP).then(x => x.put("index.html", c)); return r; })
      .catch(async () => (await caches.match("index.html")) || (await caches.match("./"))));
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

/* ===== promemoria ===== */
const EPOCH = new Date(2026, 11, 12);
const dayNo = d => { const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return Math.round((a - EPOCH) / 864e5) + 1; };
async function readState() {
  try { const r = await (await caches.open(STATE)).match("state"); return r ? await r.json() : null; } catch (e) { return null; }
}
async function writeState(st) { await (await caches.open(STATE)).put("state", new Response(JSON.stringify(st))); }
async function maybeRemind() {
  const st = await readState();
  if (!st || !st.on) return;
  const now = new Date(), n = dayNo(now);
  if (now.getHours() < st.hour || st.done === n || st.notified === n) return;
  // se l'app è aperta in primo piano non disturbo
  const cl = await self.clients.matchAll({type:"window"});
  if (cl.some(c => c.visibilityState === "visible")) return;
  st.notified = n; await writeState(st);
  const body = st.streak > 1 ? `Hai una serie di ${st.streak} giorni: non perderla!` : "Riconosci il comune dalla sagoma? 6 tentativi.";
  await self.registration.showNotification(`🔔 Campanile N° ${n} è pronto`, {body, icon:"icon-192.png", badge:"icon-192.png", tag:"campanile-daily", renotify:true});
}
self.addEventListener("periodicsync", e => { if (e.tag === "campanile-reminder") e.waitUntil(maybeRemind()); });
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const cl = await self.clients.matchAll({type:"window", includeUncontrolled:true});
    for (const c of cl) if ("focus" in c) return c.focus();
    return self.clients.openWindow("./");
  })());
});
