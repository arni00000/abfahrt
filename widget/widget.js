const M = Modifier, P = c => ColorProvider(c, c), mid = Alignment.CenterVertically;
const { Normal, SemiBold, Bold } = FontWeight;
const API = "https://www.mvg.de/api/bgw-pt/v3";
const HOME = { id: "de:09162:11", name: "Leonrodplatz" };
const K = { ground: P("#0A1656"), box: P("#1B2875"), ink: P("#FFFFFF"), soft: P("#AAB4E8"), accent: P("#FFD800") };
const BADGE = { TRAM: "#C51A1A", BUS: "#00586A", REGIONAL_BUS: "#00586A", UBAHN: "#005A99", SBAHN: "#2F6E2A", BAHN: "#555555" };
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...more });
const key = d => d.line + " → " + d.to;
const URL_OF = "https://www.mvg.de/";

async function getJson(path) {
  const r = await fetch(API + path);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

widget = {
  initialState: { station: HOME, deps: [], picked: [], view: "board", at: 0 },
  refreshMinutes: 5,
  leftOut: { small: ["refresh"], wide: ["refresh"] },
  async load(ctx) {
    const id = ctx.state.station.id;
    const list = await getJson("/departures?globalId=" + encodeURIComponent(id) + "&limit=40");
    if (!Array.isArray(list)) throw new Error("shape");
    ctx.state.deps = list.map(d => ({ line: String(d.label), to: String(d.destination), type: String(d.transportType), t: d.realtimeDepartureTime || d.plannedDepartureTime, late: d.delayInMinutes || 0, off: !!d.cancelled }));
    ctx.state.at = ctx.now;
  },
  timeline(ctx) { return Array.from({ length: 4 }, (_, i) => ({ at: ctx.now + (i + 1) * 300000, state: {} })); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    async station(ctx, a) {
      const found = (await getJson("/locations?query=" + encodeURIComponent(a.text))).filter(x => x.type === "STATION");
      const s = found.find(x => x.place === "München") || found[0];
      if (!s) throw new Error("Station nicht gefunden");
      Object.assign(ctx.state, { station: { id: s.globalId, name: s.name }, deps: [], picked: [], view: "board" });
      await widget.load(ctx);
    },
    filter(ctx) { ctx.state.view = ctx.state.view === "filter" ? "board" : "filter"; },
    pick(ctx, a) { const p = ctx.state.picked; ctx.state.picked = p.includes(a.k) ? p.filter(k => k !== a.k) : [...p, a.k]; },
    all(ctx) { ctx.state.picked = []; },
  },
  render(ctx) {
    const s = ctx.state, W = ctx.width, H = ctx.height, flat = H < 160, small = ctx.size === "small", filter = s.view === "filter";
    const E = W < 150 || flat ? 16 : 20;
    const deps = s.deps.filter(d => (!s.picked.length || s.picked.includes(key(d))) && d.t > ctx.now - 30000).sort((a, b) => a.t - b.t).slice(0, 12);
    const clock = t => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: ctx.timeZone }).format(new Date(t));
    const when = d => d.off ? "fällt aus" : clock(d.t);
    const stale = s.at && ctx.now - s.at > 600000;
    const title = stale ? "Stand " + clock(s.at) : s.station.name;
    const icon = (name, says, act) => IconButton(M.size(20).requiredSize(32), { onClick: action(act) }, Icon(name, M.size(20), { tint: K.ink, contentDescription: says }));
    const icons = withRefresh => [icon("search", "Station ändern", "station"), icon(filter ? "check" : "filter", filter ? "Fertig" : "Linien wählen", "filter"), withRefresh ? icon("arrowClockwise", "Aktualisieren", "refresh") : null];
    const badge = d => Box(M.width(34).height(22).background(Color(BADGE[d.type] || "#555555"), RoundedCornerShape(4)), { contentAlignment: Alignment.Center }, say(d.line, 13, Bold, P("#FFFFFF")));
    const narrow = W < 250, scale = Math.min(ctx.fontScale, 1.3);
    const time = (i, d, size) => say(when(d), size, Bold, i === 0 || d.late > 0 || d.off ? K.accent : K.ink, M, { fontFeatureSettings: "tnum" });
    const fit = text => W < 180 ? (text.length > 11 ? 11 : 13) : 13;
    const dest = (d, m = M) => say(d.to, fit(d.to), SemiBold, K.ink, m, { maxLines: 2 });
    const row = (i, d) => narrow
      ? Column(M.fillMaxWidth().height(60 * scale).clickable(openUrl(URL_OF)), { verticalArrangement: Arrangement.Center },
        Row({ verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(8) }, badge(d), time(i, d, 13)), dest(d))
      : Row(M.fillMaxWidth().height(40 * scale).clickable(openUrl(URL_OF)), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(8) },
        badge(d), dest(d, M.weight(1)), time(i, d, 15));
    const empty = text => Box(M.weight(1).fillMaxWidth(), { contentAlignment: Alignment.Center }, say(text, 15, SemiBold, K.soft, M, { maxLines: 2, textAlign: TextAlign.Center }));
    const rows = from => deps.length > from
      ? LazyColumn(M.weight(1), itemsIndexed(deps.slice(from), { key: (i, d) => key(d) + d.t + i }, (i, d) => row(i + from, d)))
      : empty(s.deps.length ? "Nichts für diese Auswahl" : ctx.loadError ? "Keine Daten" : "Lädt");
    const keys = [...new Set([...s.deps.map(key), ...s.picked])].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    const mark = on => Icon(on ? "checkCircleFilled" : "circle", M.size(20), { tint: on ? K.accent : K.soft, contentDescription: on ? "gewählt" : "nicht gewählt" });
    const option = (line, to, on, act) => narrow
      ? Column(M.fillMaxWidth().heightIn({ min: 52 }).clickable(act).padding({ vertical: 4 }), { verticalArrangement: Arrangement.spacedBy(2) },
        Row({ verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(6) }, mark(on), say(line, 13, Bold, K.ink)),
        say(to, fit(to), SemiBold, K.ink, M.fillMaxWidth(), { maxLines: 2 }))
      : Row(M.fillMaxWidth().heightIn({ min: 40 }).clickable(act), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(8) },
        mark(on), say(line, 13, Bold, K.ink, M.width(28)), say(to, 13, SemiBold, K.ink, M.weight(1), { maxLines: 2 }));
    const options = LazyColumn(M.weight(1), item({ key: "all" }, option("Alle", "anzeigen", !s.picked.length, action("all"))),
      items(keys, { key: k => k }, k => option(k.split(" → ")[0], k.split(" → ")[1], s.picked.includes(k), action("pick", { k }))));
    const root = child => Surface({ color: K.ground, contentColor: K.ink }, child);
    const pad = M.fillMaxSize().padding({ horizontal: E, top: 12, bottom: 12 });

    if (flat) return root(Row(pad, { horizontalArrangement: Arrangement.spacedBy(8), verticalAlignment: mid },
      Column(M.weight(1).fillMaxHeight(), filter ? options : rows(0)),
      Column({ verticalArrangement: Arrangement.spacedBy(8) }, icons(false))));

    if (small) {
      const d = deps[0];
      return root(Column(pad,
        say(title, 13, SemiBold, K.soft),
        filter ? options : d ? Column(M.weight(1).fillMaxWidth().clickable(openUrl(URL_OF)), { verticalArrangement: Arrangement.Center },
          say(when(d), d.off ? 15 : 28, Bold, K.accent, M, { fontFeatureSettings: "tnum" }),
          badge(d),
          dest(d, M.fillMaxWidth())) : empty(s.deps.length ? "Nichts gewählt" : ctx.loadError ? "Keine Daten" : "Lädt"),
        Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween }, icons(false))));
    }

    const wideHead = W >= 250;
    const d = deps[0], hero = !filter && H >= 280 && d;
    return root(Column(pad,
      wideHead ? Row(M.fillMaxWidth().height(32), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(8) }, say(title, 17, Bold, K.ink, M.weight(1)), icons(true))
        : say(title, 15, Bold, K.ink),
      HorizontalDivider(M.padding({ top: 6, bottom: 4 }), { color: K.ink, thickness: 2 }),
      hero ? Column(M.fillMaxWidth().padding({ vertical: 4 }).clickable(openUrl(URL_OF)),
        narrow ? [say(when(d), d.off ? 17 : 28, Bold, K.accent, M, { fontFeatureSettings: "tnum" }), badge(d)]
          : Row({ verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(8) }, badge(d), say(when(d), d.off ? 17 : 34, Bold, K.accent, M, { fontFeatureSettings: "tnum" })),
        say(d.to, narrow ? fit(d.to) : 17, SemiBold, K.ink, M.fillMaxWidth(), { maxLines: 2 })) : null,
      filter ? options : rows(hero ? 1 : 0),
      wideHead ? null : Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween }, icons(true))));
  },
};
