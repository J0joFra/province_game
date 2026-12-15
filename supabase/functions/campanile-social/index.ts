// Campanile — sfide tra amici e classifiche (gruppi, provincia, regione, Italia).
// Tutto passa da qui: le tabelle non sono accessibili direttamente. Il telefono si identifica con un codice casuale (dev).
// Nelle classifiche di provincia, regione e Italia compare solo chi ha scelto di partecipare (prov valorizzata).
// Punti: comune del giorno indovinato = 7 - tentativi (minimo 1), perso = 0. Classifica settimanale = ultimi 7 giorni.
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 4 });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const bad = (e: string) => json({ error: e }, 400);

const EPOCH = Date.UTC(2026, 11, 12);
function today() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - EPOCH) / 864e5) + 1;
}
const okDev = (d: unknown) => typeof d === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(d) ? d : null;
const okCode = (c: unknown) => typeof c === "string" && /^[a-z0-9]{6}$/.test(c) ? c : null;
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
function newCode() { const a = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; const b = crypto.getRandomValues(new Uint8Array(6)); for (const x of b) s += a[x % a.length]; return s; }
const PTS = sql`case when r.won then greatest(1, 7 - r.tries) else 0 end`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const a = String(b.a || "");
    const dev = okDev(b.dev);
    if (!dev) return bad("dev");
    const T = today();

    /* ---------- profilo: nome e (facoltativi) provincia/regione per le classifiche locali ---------- */
    if (a === "profile") {
      const name = clean(b.name, 20);
      if (!name) return bad("nome");
      const prov = typeof b.prov === "string" && /^[A-Z]{2}$/.test(b.prov) ? b.prov : null;
      const reg = prov ? clean(b.reg, 40) || null : null;
      await sql`insert into public.campanile_players (dev, name, prov, reg) values (${dev}, ${name}, ${prov}, ${reg})
        on conflict (dev) do update set name = excluded.name, prov = excluded.prov, reg = excluded.reg, updated_at = now()`;
      return json({ ok: true });
    }

    /* ---------- sfide ---------- */
    if (a === "ch_create") {
      const comune = typeof b.comune === "string" && /^[0-9]{6}$/.test(b.comune) ? b.comune : null;
      if (!comune) return bad("comune");
      const [{ n }] = await sql`select count(*)::int n from public.campanile_challenges where dev = ${dev} and created_at > now() - interval '1 day'`;
      if (n >= 30) return json({ error: "troppe sfide oggi" }, 429);
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        const r = await sql`insert into public.campanile_challenges (code, dev, comune, msg) values (${code}, ${dev}, ${comune}, ${clean(b.msg, 80) || null})
          on conflict do nothing returning code`;
        if (r.length) return json({ code });
      }
      return json({ error: "riprova" }, 500);
    }
    if (a === "ch_get") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const [c] = await sql`select c.comune, c.msg, c.dev = ${dev} as mine, coalesce(p.name, 'Un amico') as from_name
        from public.campanile_challenges c left join public.campanile_players p on p.dev = c.dev where c.code = ${code}`;
      if (!c) return json({ error: "sfida non trovata" }, 404);
      return json({ comune: c.comune, msg: c.msg, from: c.from_name, mine: c.mine });
    }
    if (a === "ch_result") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const tries = Math.round(Number(b.tries));
      if (!(tries >= 1 && tries <= 7)) return bad("tentativi");
      const [c] = await sql`select dev from public.campanile_challenges where code = ${code}`;
      if (!c) return json({ error: "sfida non trovata" }, 404);
      if (c.dev === dev) return json({ ok: false, reason: "tua" });
      await sql`insert into public.campanile_challenge_results (code, dev, tries, won) values (${code}, ${dev}, ${tries}, ${!!b.won}) on conflict do nothing`;
      return json({ ok: true });
    }
    if (a === "ch_board") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const rows = await sql`select coalesce(p.name, 'Giocatore') as name, r.tries, r.won, r.dev = ${dev} as me
        from public.campanile_challenge_results r left join public.campanile_players p on p.dev = r.dev
        where r.code = ${code} order by r.won desc, r.tries asc, r.created_at asc limit 50`;
      return json({ rows });
    }
    if (a === "ch_mine") {
      const rows = await sql`select c.code, c.comune, c.created_at,
          count(r.dev)::int as plays, count(r.dev) filter (where r.won)::int as wins, min(r.tries) filter (where r.won) as best
        from public.campanile_challenges c left join public.campanile_challenge_results r on r.code = c.code
        where c.dev = ${dev} group by c.code order by c.created_at desc limit 20`;
      return json({ rows });
    }

    /* ---------- gruppi di amici ---------- */
    if (a === "g_create") {
      const name = clean(b.name, 30); if (!name) return bad("nome");
      const [{ n }] = await sql`select count(*)::int n from public.campanile_groups where dev = ${dev}`;
      if (n >= 10) return json({ error: "massimo 10 gruppi" }, 429);
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        const r = await sql`insert into public.campanile_groups (code, name, dev) values (${code}, ${name}, ${dev}) on conflict do nothing returning code`;
        if (r.length) { await sql`insert into public.campanile_members (code, dev) values (${code}, ${dev}) on conflict do nothing`; return json({ code, name }); }
      }
      return json({ error: "riprova" }, 500);
    }
    if (a === "g_join") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const [g] = await sql`select name from public.campanile_groups where code = ${code}`;
      if (!g) return json({ error: "gruppo non trovato" }, 404);
      const [{ n }] = await sql`select count(*)::int n from public.campanile_members where code = ${code}`;
      if (n >= 100) return json({ error: "gruppo pieno" }, 429);
      await sql`insert into public.campanile_members (code, dev) values (${code}, ${dev}) on conflict do nothing`;
      return json({ code, name: g.name });
    }
    if (a === "g_leave") {
      const code = okCode(b.code); if (!code) return bad("codice");
      await sql`delete from public.campanile_members where code = ${code} and dev = ${dev}`;
      return json({ ok: true });
    }
    if (a === "g_mine") {
      const rows = await sql`select g.code, g.name, (select count(*)::int from public.campanile_members x where x.code = g.code) as members
        from public.campanile_members m join public.campanile_groups g on g.code = m.code where m.dev = ${dev} order by m.joined_at`;
      return json({ rows });
    }
    if (a === "g_board") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const [mem] = await sql`select 1 from public.campanile_members where code = ${code} and dev = ${dev}`;
      if (!mem) return json({ error: "non sei nel gruppo" }, 403);
      const [g] = await sql`select name from public.campanile_groups where code = ${code}`;
      const rows = await sql`select coalesce(p.name, 'Giocatore') as name, m.dev = ${dev} as me,
          max(r.tries) filter (where r.day = ${T}) as t_tries, bool_or(r.won) filter (where r.day = ${T}) as t_won,
          coalesce(sum(${PTS}), 0)::int as pts, count(r.day)::int as played
        from public.campanile_members m left join public.campanile_players p on p.dev = m.dev
        left join public.campanile_results r on r.dev = m.dev and r.day > ${T - 7} and r.day <= ${T}
        where m.code = ${code} group by m.dev, p.name order by pts desc, played asc, name`;
      return json({ name: g?.name, day: T, rows });
    }

    /* ---------- classifiche di provincia, regione e Italia (settimana) ---------- */
    if (a === "area") {
      const scope = b.scope === "prov" || b.scope === "reg" ? b.scope : "it";
      const key = scope === "prov" ? (typeof b.key === "string" && /^[A-Z]{2}$/.test(b.key) ? b.key : null) : scope === "reg" ? clean(b.key, 40) : "it";
      if (!key) return bad("zona");
      const rows = await sql`with pts as (
          select p.dev, p.name, coalesce(sum(${PTS}), 0)::int as pts, count(r.day)::int as played
          from public.campanile_players p join public.campanile_results r on r.dev = p.dev and r.day > ${T - 7} and r.day <= ${T}
          where ${scope === "prov" ? sql`p.prov = ${key}` : scope === "reg" ? sql`p.reg = ${key}` : sql`p.prov is not null`}
          group by p.dev, p.name),
        ranked as (select *, rank() over (order by pts desc, played asc) as rk, count(*) over () as tot from pts)
        select name, pts, played, rk::int, tot::int, dev = ${dev} as me from ranked where rk <= 20 or dev = ${dev} order by rk, name limit 21`;
      return json({ scope, key, rows });
    }
    /* ---------- salvataggio con codice: per cambiare telefono o reinstallare ---------- */
    if (a === "bk_save") {
      const raw = JSON.stringify(b.data ?? null);
      if (!b.data || typeof b.data !== "object" || raw.length > 400000) return bad("dati");
      const [old] = await sql`select code from public.campanile_backups where dev = ${dev}`;
      if (old) { await sql`update public.campanile_backups set data = ${sql.json(b.data)}, updated_at = now() where dev = ${dev}`; return json({ code: old.code }); }
      for (let i = 0; i < 5; i++) {
        const al = "abcdefghjkmnpqrstuvwxyz23456789"; let code = "";
        for (const x of crypto.getRandomValues(new Uint8Array(10))) code += al[x % al.length];
        const r = await sql`insert into public.campanile_backups (code, dev, data) values (${code}, ${dev}, ${sql.json(b.data)}) on conflict do nothing returning code`;
        if (r.length) return json({ code });
      }
      return json({ error: "riprova" }, 500);
    }
    if (a === "bk_load") {
      const code = typeof b.code === "string" ? b.code.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
      if (!/^[a-z0-9]{10}$/.test(code)) return bad("codice");
      const [r] = await sql`select data, dev, updated_at from public.campanile_backups where code = ${code}`;
      if (!r) return json({ error: "codice non trovato" }, 404);
      return json({ data: r.data, at: r.updated_at });
    }

    /* ---------- elimina tutti i dati di questo telefono dal server ---------- */
    if (a === "delete") {
      await sql.begin(async (t) => {
        await t`delete from public.campanile_challenge_results where dev = ${dev} or code in (select code from public.campanile_challenges where dev = ${dev})`;
        await t`delete from public.campanile_challenges where dev = ${dev}`;
        await t`delete from public.campanile_members where dev = ${dev}`;
        await t`update public.campanile_groups set dev = 'rimosso' where dev = ${dev}`;
        await t`delete from public.campanile_groups g where g.dev = 'rimosso' and not exists (select 1 from public.campanile_members m where m.code = g.code)`;
        await t`delete from public.campanile_results where dev = ${dev}`;
        await t`delete from public.campanile_players where dev = ${dev}`;
        await t`delete from public.campanile_backups where dev = ${dev}`;
        if (typeof b.endpoint === "string" && b.endpoint.startsWith("https://")) await t`delete from public.campanile_push where endpoint = ${b.endpoint}`;
      });
      return json({ ok: true });
    }
    return bad("azione");
  } catch (e) {
    console.log("errore", String(e).slice(0, 300));
    return json({ error: "server" }, 500);
  }
});
