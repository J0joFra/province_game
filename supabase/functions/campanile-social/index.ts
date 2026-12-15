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
/* filtro delle parole offensive (stesso codice nel gioco e nel server) */
const BADSUB = "cazz minchi stronz vaffancul fancul coglion puttan mignott merda froci ricchion culatton mongoloid pompin sborr segaiol inculat fuck shit cunt nigg fagg whore asshol motherf hitler nazis pedofil stupr";
const BADTOK = "culo culi figa fica fighe troia troie zoccola zoccole negro negra negre terrone terroni dick slut porn porno sex sesso rape nazi isis kkk vaffa bitch bitches ritardato ritardata handicappato frocio troio coglione vagina tette suca sucame bocchino puttanella";
const OKSUB = /cazzago|cazzano|moscazzano|truccazzano|faggeto|faggiano|shi+take|scazzott/g;   // comuni e parole innocue che contengono pezzi vietati
const _rx = (w: string) => w.replace(/[^a-z]/g, "").split("").map(c => c + "+").join("");
const BAD1 = new RegExp(BADSUB.split(" ").map(_rx).join("|"));
const BAD3 = new RegExp("(?:^| )(?:" + "porcodio diocan dioporc porcamadonn madonnaputt diobest diomaial dioboia ostiadio porcod".split(" ").map((w) => w.split("").map((c) => c + "+ ?").join("")).join("|") + ")");   // bestemmie: anche staccate, ma dall'inizio di una parola
const BAD2 = new RegExp("^(?:" + BADTOK.split(" ").map(_rx).join("|") + ")$");
function badText(s: unknown) {
  const t = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[0@4]/g, (m) => (({ "0": "o", "@": "a", "4": "a" }) as Record<string, string>)[m]).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t").replace(/€/g, "e");
  if (BAD1.test(t.replace(/[^a-z]/g, "").replace(OKSUB, ""))) return true;
  if (BAD3.test(t.replace(/[^a-z]+/g, " ").trim())) return true;
  return t.split(/[^a-z]+/).some((w) => w && BAD2.test(w));
}
const PID = (col: unknown) => sql`left(md5('campanile-pid:' || ${col}), 12)`;
const pidOf = (dev: string) => sql`left(md5('campanile-pid:' || ${dev}), 12)`;
// nome mostrato agli altri: nascosto se segnalato da più persone
const NAME = sql`case when p.hidden then 'Giocatore' else coalesce(p.name, 'Giocatore') end`;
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
      if (badText(name)) return bad("nome non adatto");
      const prov = typeof b.prov === "string" && /^[A-Z]{2}$/.test(b.prov) ? b.prov : null;
      const reg = prov ? clean(b.reg, 40) || null : null;
      // nome nuovo = si riparte da zero con le segnalazioni
      const [old] = await sql`select name from public.campanile_players where dev = ${dev}`;
      if (old && old.name !== name) await sql`delete from public.campanile_reports where kind = 'name' and target_dev = ${dev}`;
      await sql`insert into public.campanile_players (dev, name, prov, reg, pid) values (${dev}, ${name}, ${prov}, ${reg}, ${pidOf(dev)})
        on conflict (dev) do update set name = excluded.name, prov = excluded.prov, reg = excluded.reg, pid = excluded.pid,
          hidden = case when campanile_players.name = excluded.name then campanile_players.hidden else false end, updated_at = now()`;
      return json({ ok: true });
    }

    /* ---------- sfide ---------- */
    if (a === "ch_create") {
      const comune = typeof b.comune === "string" && /^[0-9]{6}$/.test(b.comune) ? b.comune : null;
      if (!comune) return bad("comune");
      if (badText(b.msg)) return bad("messaggio non adatto");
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
      const [c] = await sql`select c.comune, case when c.msg_hidden then null else c.msg end as msg, c.dev = ${dev} as mine,
          case when p.hidden or p.name is null then 'Un amico' else p.name end as from_name, ${PID(sql`c.dev`)} as from_pid
        from public.campanile_challenges c left join public.campanile_players p on p.dev = c.dev where c.code = ${code}`;
      if (!c) return json({ error: "sfida non trovata" }, 404);
      return json({ comune: c.comune, msg: c.msg, from: c.from_name, from_pid: c.mine ? null : c.from_pid, mine: c.mine });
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
      const rows = await sql`select ${NAME} as name, ${PID(sql`r.dev`)} as pid, r.tries, r.won, r.dev = ${dev} as me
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
      if (badText(name)) return bad("nome non adatto");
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
      const [g] = await sql`select case when hidden then 'Gruppo' else name end as name from public.campanile_groups where code = ${code}`;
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
      const rows = await sql`select g.code, case when g.hidden then 'Gruppo' else g.name end as name, (select count(*)::int from public.campanile_members x where x.code = g.code) as members
        from public.campanile_members m join public.campanile_groups g on g.code = m.code where m.dev = ${dev} order by m.joined_at`;
      return json({ rows });
    }
    if (a === "g_board") {
      const code = okCode(b.code); if (!code) return bad("codice");
      const [mem] = await sql`select 1 from public.campanile_members where code = ${code} and dev = ${dev}`;
      if (!mem) return json({ error: "non sei nel gruppo" }, 403);
      const [g] = await sql`select case when hidden then 'Gruppo' else name end as name from public.campanile_groups where code = ${code}`;
      const rows = await sql`select ${NAME} as name, ${PID(sql`m.dev`)} as pid, m.dev = ${dev} as me,
          max(r.tries) filter (where r.day = ${T}) as t_tries, bool_or(r.won) filter (where r.day = ${T}) as t_won,
          coalesce(sum(${PTS}), 0)::int as pts, count(r.day)::int as played
        from public.campanile_members m left join public.campanile_players p on p.dev = m.dev
        left join public.campanile_results r on r.dev = m.dev and r.day > ${T - 7} and r.day <= ${T}
        where m.code = ${code} group by m.dev, p.name, p.hidden order by pts desc, played asc, name`;
      return json({ name: g?.name, day: T, rows });
    }

    /* ---------- classifiche di provincia, regione e Italia (settimana) ---------- */
    if (a === "area") {
      const scope = b.scope === "prov" || b.scope === "reg" ? b.scope : "it";
      const key = scope === "prov" ? (typeof b.key === "string" && /^[A-Z]{2}$/.test(b.key) ? b.key : null) : scope === "reg" ? clean(b.key, 40) : "it";
      if (!key) return bad("zona");
      const rows = await sql`with pts as (
          select p.dev, ${NAME} as name, p.pid, coalesce(sum(${PTS}), 0)::int as pts, count(r.day)::int as played
          from public.campanile_players p join public.campanile_results r on r.dev = p.dev and r.day > ${T - 7} and r.day <= ${T}
          where ${scope === "prov" ? sql`p.prov = ${key}` : scope === "reg" ? sql`p.reg = ${key}` : sql`p.prov is not null`}
          group by p.dev, p.name, p.hidden, p.pid),
        ranked as (select *, rank() over (order by pts desc, played asc) as rk, count(*) over () as tot from pts)
        select name, pid, pts, played, rk::int, tot::int, dev = ${dev} as me from ranked where rk <= 20 or dev = ${dev} order by rk, name limit 21`;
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

    /* ---------- segnalazioni: nome di un giocatore, messaggio di una sfida, nome di un gruppo ---------- */
    if (a === "report") {
      const kind = b.kind === "msg" || b.kind === "group" ? b.kind : "name";
      const [{ n }] = await sql`select count(*)::int n from public.campanile_reports where by_dev = ${dev} and created_at > now() - interval '1 day'`;
      if (n >= 30) return json({ error: "troppe segnalazioni oggi" }, 429);
      let target: string | null = null, ref = "", snap: string | null = null;
      if (kind === "name") {
        ref = typeof b.pid === "string" && /^[0-9a-f]{12}$/.test(b.pid) ? b.pid : ""; if (!ref) return bad("giocatore");
        const [p] = await sql`select dev, name from public.campanile_players where pid = ${ref}`; if (p) { target = p.dev; snap = p.name; }
      } else if (kind === "msg") {
        ref = okCode(b.code) || ""; if (!ref) return bad("codice");
        const [c] = await sql`select dev, msg from public.campanile_challenges where code = ${ref}`; if (c) { target = c.dev; snap = c.msg; }
      } else {
        ref = okCode(b.code) || ""; if (!ref) return bad("codice");
        const [g] = await sql`select dev, name from public.campanile_groups where code = ${ref}`; if (g) { target = g.dev; snap = g.name; }
      }
      if (!target) return json({ error: "non trovato" }, 404);
      if (target === dev) return json({ ok: true });
      await sql`insert into public.campanile_reports (by_dev, target_dev, kind, ref, snapshot) values (${dev}, ${target}, ${kind}, ${ref}, ${snap})
        on conflict (by_dev, kind, ref) do nothing`;
      const [{ k }] = await sql`select count(distinct by_dev)::int k from public.campanile_reports where kind = ${kind} and ref = ${ref}`;
      const hide = k >= (kind === "msg" ? 2 : 3);
      if (hide && kind === "name") await sql`update public.campanile_players set hidden = true where pid = ${ref}`;
      if (hide && kind === "msg") await sql`update public.campanile_challenges set msg_hidden = true where code = ${ref}`;
      if (hide && kind === "group") await sql`update public.campanile_groups set hidden = true where code = ${ref}`;
      return json({ ok: true, hidden: hide });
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
        await t`delete from public.campanile_reports where by_dev = ${dev} or target_dev = ${dev}`;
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
