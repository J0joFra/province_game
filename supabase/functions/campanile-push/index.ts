// Campanile — notifiche push del comune del giorno.
// Azioni (POST JSON, campo "a"): key | sub | state | unsub | test | later | cron
// Le chiavi VAPID vengono generate qui la prima volta e restano nel database (tabella campanile_config).
import webpush from "npm:web-push@3.6.7";
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

let VAPID: { pub: string; priv: string } | null = null;
async function vapid() {
  if (VAPID) return VAPID;
  const rows = await sql`select k, v from public.campanile_config where k in ('vapid_public', 'vapid_private')`;
  const m = Object.fromEntries(rows.map((r) => [r.k, r.v]));
  if (!m.vapid_public || !m.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    await sql`insert into public.campanile_config (k, v) values ('vapid_public', ${k.publicKey}), ('vapid_private', ${k.privateKey}) on conflict (k) do nothing`;
    return vapid();
  }
  VAPID = { pub: m.vapid_public, priv: m.vapid_private };
  webpush.setVapidDetails("mailto:campanile@example.com", VAPID.pub, VAPID.priv);
  return VAPID;
}

// giorno del gioco (N° 1 = 12 dicembre 2026) nel fuso orario dell'utente
const EPOCH = Date.UTC(2026, 11, 12);
function local(tz: string, now = new Date()) {
  let p: Record<string, string>;
  try {
    p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now).map((x) => [x.type, x.value]));
  } catch { return local("Europe/Rome", now); }
  const day = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - EPOCH) / 864e5) + 1;
  return { day, hour: +p.hour };
}

const okTz = (tz: unknown) => { try { new Intl.DateTimeFormat("en", { timeZone: String(tz) }); return String(tz).slice(0, 64); } catch { return "Europe/Rome"; } };
const okHour = (h: unknown) => Math.min(23, Math.max(0, Math.round(Number(h) || 9)));
const okEndpoint = (e: unknown) => typeof e === "string" && /^https:\/\/[^\s]{10,800}$/.test(e) ? e : null;

async function send(row: { endpoint: string; p256dh: string; auth: string }, payload: unknown) {
  await vapid();
  try {
    await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "normal" });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await sql`delete from public.campanile_push where endpoint = ${row.endpoint}`;
    else await sql`update public.campanile_push set fails = fails + 1 where endpoint = ${row.endpoint}`;
    console.log("push fallita", code, String(e).slice(0, 200));
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method === "GET") return json({ publicKey: (await vapid()).pub });
    const b = await req.json().catch(() => ({}));
    const a = b.a;
    if (a === "key") return json({ publicKey: (await vapid()).pub });

    if (a === "cron") {
      const [{ v }] = await sql`select v from public.campanile_config where k = 'cron_secret'`;
      if (req.headers.get("x-cron-secret") !== v) return json({ error: "no" }, 401);
      const rows = await sql`select endpoint, p256dh, auth, hour, tz, done_day, sent_day, snooze_at from public.campanile_push where fails < 20`;
      let sent = 0;
      for (const r of rows) {
        const L = local(r.tz);
        if (r.done_day === L.day) continue;
        const snoozed = r.snooze_at && new Date(r.snooze_at) <= new Date();
        const due = (L.hour >= r.hour && r.sent_day !== L.day) || snoozed;
        if (!due) continue;
        await sql`update public.campanile_push set sent_day = ${L.day}, snooze_at = null where endpoint = ${r.endpoint}`;
        if (await send(r, { t: "daily", n: L.day })) sent++;
      }
      return json({ checked: rows.length, sent });
    }

    const endpoint = okEndpoint(b.endpoint ?? b.sub?.endpoint);
    if (!endpoint) return json({ error: "endpoint" }, 400);

    if (a === "sub") {
      const k = b.sub?.keys || {};
      if (typeof k.p256dh !== "string" || typeof k.auth !== "string" || k.p256dh.length > 200 || k.auth.length > 100) return json({ error: "keys" }, 400);
      await sql`insert into public.campanile_push (endpoint, p256dh, auth, hour, tz, done_day)
        values (${endpoint}, ${k.p256dh}, ${k.auth}, ${okHour(b.hour)}, ${okTz(b.tz)}, ${Number(b.done) || 0})
        on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, hour = excluded.hour, tz = excluded.tz,
          done_day = greatest(campanile_push.done_day, excluded.done_day), fails = 0, updated_at = now()`;
      return json({ ok: true });
    }
    if (a === "state") {
      const r = await sql`update public.campanile_push set hour = ${okHour(b.hour)}, tz = ${okTz(b.tz)}, done_day = greatest(done_day, ${Number(b.done) || 0}), updated_at = now()
        where endpoint = ${endpoint} returning endpoint`;
      return json({ ok: true, known: r.length > 0 });
    }
    if (a === "unsub") {
      await sql`delete from public.campanile_push where endpoint = ${endpoint}`;
      return json({ ok: true });
    }
    if (a === "later") {
      await sql`update public.campanile_push set snooze_at = now() + interval '2 hours' where endpoint = ${endpoint}`;
      return json({ ok: true });
    }
    if (a === "test") {
      const [r] = await sql`select endpoint, p256dh, auth, tz from public.campanile_push where endpoint = ${endpoint}`;
      if (!r) return json({ error: "sconosciuto" }, 404);
      const ok = await send(r, { t: "test", n: local(r.tz).day });
      return json({ ok });
    }
    return json({ error: "azione" }, 400);
  } catch (e) {
    console.log("errore", String(e).slice(0, 300));
    return json({ error: "server" }, 500);
  }
});
