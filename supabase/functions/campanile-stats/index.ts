// Campanile — statistiche di tutti i giocatori sul comune del giorno.
// POST {a:"result", day, dev, tries, won}  salva il risultato (uno per telefono e giorno)
// POST {a:"stats", day}                   → {players, wins, avg, dist:[1..6, 7=con tentativo extra], lost}
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200, cache = 0) => new Response(JSON.stringify(b), {
  status: s, headers: { ...CORS, "Content-Type": "application/json", ...(cache ? { "Cache-Control": `public, max-age=${cache}` } : {}) },
});

// giorno di oggi in Italia (N° 1 = 12 dicembre 2026), con un giorno di margine per gli altri fusi orari
const EPOCH = Date.UTC(2026, 11, 12);
function todayRome() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - EPOCH) / 864e5) + 1;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const day = Math.round(Number(b.day));
    if (!Number.isFinite(day) || day < 1 || day > todayRome() + 1) return json({ error: "giorno" }, 400);

    if (b.a === "result") {
      // si salva solo il giorno stesso (non l'archivio), per non falsare le statistiche
      if (Math.abs(day - todayRome()) > 1) return json({ ok: false, reason: "archivio" });
      const dev = String(b.dev || "");
      const tries = Math.round(Number(b.tries));
      if (!/^[a-zA-Z0-9-]{8,64}$/.test(dev) || !(tries >= 1 && tries <= 7)) return json({ error: "dati" }, 400);
      await sql`insert into public.campanile_results (day, dev, tries, won) values (${day}, ${dev}, ${tries}, ${!!b.won}) on conflict do nothing`;
      return json({ ok: true });
    }
    if (b.a === "stats") {
      const rows = await sql`select tries, won, count(*)::int n from public.campanile_results where day = ${day} group by tries, won`;
      const dist = [0, 0, 0, 0, 0, 0, 0];
      let players = 0, wins = 0, sum = 0;
      for (const r of rows) {
        players += r.n;
        if (r.won) { wins += r.n; sum += r.tries * r.n; dist[r.tries - 1] += r.n; }
      }
      return json({ day, players, wins, lost: players - wins, avg: wins ? Math.round(sum / wins * 10) / 10 : null, dist }, 200, 60);
    }
    return json({ error: "azione" }, 400);
  } catch (e) {
    console.log("errore", String(e).slice(0, 300));
    return json({ error: "server" }, 500);
  }
});
