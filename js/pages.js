/* One block per page. A page only runs its own block. VEH (all vehicles) is put into the pages that need it. */
V = window.VEH || [];
const card = (v) => `<a class="veh" href="/garage/${v.id}/"><span class="pic">${pic(v)}</span><h3>${esc(v.name)}</h3><span class="row"><span>${v.price == null ? "Special" : esc(priceText(v))}</span><b><span data-kmh="${v.stock}">${unit.of(v.stock)}</span> to <span data-kmh="${v.best}">${unit.of(v.best)}</span> <span data-unit>${unit.name()}</span></b></span><span class="speed" aria-hidden="true"><u style="width:${v.best / 1.82}%"></u><i style="width:${v.stock / 1.82}%"></i></span></a>`;

/* ---- what should I buy ---- */
const buy = $("#buy"); if (buy) {
  const inp = $("input", buy), out = $("#pick"), read = () => Math.min(5e6, +inp.value.replace(/\D/g, "") || 0);
  const draw = (save) => { const m = read(), b = bestFor(m, V); if (save) store.set("cash", m); if (!b) return; const K = Object.keys(PARTS).filter((k) => b.set.has(k)), L = [[b.v.name, b.v.price ? cash(b.v.price) : "Free"], ...K.map((k) => [PARTS[k][0], cash(b.v.up[k][0])]), ...(b.bat ? [["Own battery", cash(b.v.bat[0])]] : [])], showL = L.length > 6 ? [...L.slice(0, 5), [`${L.length - 5} more parts`, cash(b.total - L.slice(0, 5).reduce((a, x) => a + (+x[1].replace(/\D/g, "") || 0), 0))]] : L;
    out.innerHTML = `<div class="pic">${pic(b.v, 1)}</div><div class="t"><h3>${esc(b.v.name)}</h3><p class="big" style="margin:6px 0 0"><span data-kmh="${b.speed}">${unit.of(b.speed)}</span> <span data-unit>${unit.name()}</span></p><ul>${showL.map((x) => `<li><span>${esc(x[0])}</span><b>${x[1]}</b></li>`).join("")}<li><span>Left over</span><b>${cash(m - b.total)}</b></li></ul><a class="more" href="/garage/${b.v.id}/#${[...b.set].join("-")}${b.bat ? "-own" : ""}">See this build</a></div>`; };
  const nice = () => { const n = read(); inp.value = n ? num(n) : ""; }; inp.value = num(store.get("cash", 10000)); draw();
  inp.addEventListener("input", () => { const end = inp.value.length === inp.selectionStart; nice(); if (end) inp.setSelectionRange(inp.value.length, inp.value.length); draw(1); });
  $$("[data-money]", buy).forEach((b) => b.addEventListener("click", () => { inp.value = num(+b.dataset.money); draw(1); }));
}

/* ---- garage ---- */
if (page === "garage") {
  const S = Object.assign({ kind: "all", sort: "price" }, store.get("garage", {})), g = $("#grid");
  const draw = () => { const f = { price: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9), top: (a, b) => b.best - a.best, stock: (a, b) => b.stock - a.stock, name: (a, b) => a.name.localeCompare(b.name), light: (a, b) => a.kg - b.kg }[S.sort] || (() => 0), L = V.filter((v) => S.kind === "all" || (S.kind === "bike" ? v.kind !== "scooter" : v.kind === "scooter")).sort(f); g.innerHTML = L.map(card).join(""); $("#count").textContent = `${L.length} vehicles`; $$("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === S.kind))); $("#sort").value = S.sort; store.set("garage", S); };
  $$("[data-kind]").forEach((b) => b.addEventListener("click", () => { S.kind = b.dataset.kind; draw(); })); $("#sort").addEventListener("change", (e) => { S.sort = e.target.value; draw(); }); draw();
}

/* ---- one vehicle: the tuning tool ---- */
if (page === "vehicle") {
  const v = by(window.ONE_ID), box = $("#parts"); if (v.up && box) {
    let set = new Set(), bat = ""; const code = location.hash.slice(1).split("-").filter(Boolean); code.forEach((k) => { if (v.up[k]) set = withNeeds(v, set, k); }); if (code.includes("own")) bat = "cash"; if (code.includes("plasma")) bat = "plasma"; if (code.includes("graphene")) bat = "graphene";
    const batCost = () => bat ? bat === "cash" ? v.bat[0] : null : 0;
    const draw = () => {
      const sp = speedOf(v, set, bat), c = partsCost(v, set) + (batCost() || 0); $$("input[data-part]", box).forEach((i) => { i.checked = set.has(i.dataset.part); }); $("#bat").value = bat;
      $("#sp").dataset.kmh = sp; $("#add").dataset.kmh = sp - v.stock; $("#cparts").textContent = cash(partsCost(v, set)); $("#cbat").textContent = bat ? bat === "cash" ? cash(v.bat[0]) : "From crates" : "$0"; $("#cveh").textContent = priceText(v).length > 14 ? "Special" : priceText(v); $("#ctotal").textContent = $("#mt").textContent = cash(c + (v.price || 0)); $("#sp2").dataset.kmh = sp; unit.draw($(".tune")); $("#add").textContent = unit.of(sp) - unit.of(v.stock);
      $("#batnote").textContent = bat ? (bat === "cash" ? `${v.bat[1]}. ` : "You only get these cells from cell crates. ") + "It takes the place of the four battery parts." : ""; const h = [...Object.keys(PARTS).filter((k) => set.has(k)), ...(bat ? [bat === "cash" ? "own" : bat] : [])].join("-"); history.replaceState(null, "", h ? "#" + h : location.pathname);
    };
    box.addEventListener("change", (e) => { const k = e.target.dataset.part; if (k) { set = e.target.checked ? withNeeds(v, set, k) : without(v, set, k); draw(); } }); $("#bat").addEventListener("change", (e) => { bat = e.target.value; draw(); });
    $("#all").addEventListener("click", () => { set = new Set(Object.keys(v.up)); draw(); }); $("#none").addEventListener("click", () => { set = new Set(); bat = ""; draw(); }); $("#share").addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href); toast("Link to this build copied"); } catch { toast("Copy the address of this page to share the build"); } }); document.addEventListener("unit", draw); draw();
  }
}

/* ---- compare ---- */
if (page === "compare") {
  const H = location.hash.slice(1).split("+").filter(by), pick = H.length ? H.slice(0, 3) : ["g2-ultra", "g4"], t = $("#cmp"), n = innerWidth < 700 ? 2 : 3; while (pick.length < n) pick.push(V.find((v) => !pick.includes(v.id) && v.img)?.id || V[0].id); pick.length = Math.max(2, Math.min(n, pick.length));
  const R = [["Price", (v) => v.price, (v) => v.price == null ? "Special" : priceText(v), -1], ["Top speed, stock", (v) => v.stock, (v) => `${unit.of(v.stock)} ${unit.name()}`, 1], ["All speed parts", (v) => v.parts, (v) => v.up ? `${unit.of(v.parts)} ${unit.name()}` : "None", 1], ["Parts and best cash battery", (v) => v.best, (v) => `${unit.of(v.best)} ${unit.name()}`, 1], ["All parts cost", (v) => v.up ? Object.values(v.up).reduce((a, p) => a + p[0], 0) : null, (v) => v.up ? cash(Object.values(v.up).reduce((a, p) => a + p[0], 0)) : "None", -1], ["Pull off the line", (v) => v.pull ?? null, (v) => v.pull ? `${v.pull} of 17` : "Not rated", 1], ["Hill", (v) => v.hill, (v) => v.hill ? `${v.hill} degrees` : "Not listed", 1], ["Motors", (v) => v.motors, (v) => v.motors || "None", 1], ["Weight", (v) => v.kg, (v) => `${v.kg} kg`, -1]];
  const draw = () => { const P = pick.map(by); t.innerHTML = `<thead><tr><td></td>${P.map((v, i) => `<td><div class="pic">${pic(v)}</div><select class="sel" data-i="${i}" aria-label="Vehicle ${i + 1}">${V.map((o) => `<option value="${o.id}"${o === v ? " selected" : ""}>${esc(o.name.replace(/^(KuKirin|Dualtron) /, ""))}</option>`).join("")}</select></td>`).join("")}</tr></thead><tbody>${R.map(([n, val, txt, dir]) => { const x = P.map(val), ok = x.filter((y) => y != null), b = dir > 0 ? Math.max(...ok) : Math.min(...ok), one = new Set(ok).size > 1; return `<tr><td>${n}</td>${P.map((v, i) => `<td${one && x[i] === b ? ' class="best"' : ""}>${esc(txt(v))}</td>`).join("")}</tr>`; }).join("")}</tbody>`; history.replaceState(null, "", "#" + pick.join("+")); };
  t.addEventListener("change", (e) => { if (e.target.dataset.i) { pick[e.target.dataset.i] = e.target.value; draw(); $(`[data-i="${e.target.dataset.i}"]`, t).focus(); } }); document.addEventListener("unit", draw); draw();
}

/* ---- today: the lists empty themselves at your own midnight and on Monday ---- */
if (page === "today") {
  const week = () => { const d = new Date(); return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5 + 3) / 7); };
  const run = (id, key) => { const el = $("#" + id), S = () => { const s = store.get(id, {}); return s.k === key() ? s : { k: key(), on: [] }; }; const draw = () => { const s = S(); let sum = 0; $$("input", el).forEach((i) => { i.checked = s.on.includes(i.dataset.id); if (!i.checked) sum += +i.dataset.cash || 0; }); const o = $(`#${id}sum`); if (o) o.textContent = cash(sum); }; el.addEventListener("change", (e) => { const s = S(), on = new Set(s.on); e.target.checked ? on.add(e.target.dataset.id) : on.delete(e.target.dataset.id); store.set(id, { k: key(), on: [...on] }); draw(); }); draw(); let last = key(); setInterval(() => { if (key() !== last) { last = key(); draw(); } }, 5000); };
  run("daily", dayKey); run("weekly", week);
}

/* ---- charts ---- */
const mover = (t) => t == null ? '<span class="mut">New</span>' : t === 0 ? '<span class="mut">0%</span>' : `<span class="${t > 0 ? "up" : "down"}">${t > 0 ? "+" : ""}${t}%</span>`;
if (page === "charts") {
  const G = window.GAMES, S = { k: "all" }, tb = $("#board tbody"); let q = "";
  const draw = () => { const g = live.d?.g || {}, now = (x) => g[x.id] || x.s, L = G.filter((x) => (S.k === "all" || x.k === S.k) && x.n.toLowerCase().includes(q)).sort((a, b) => now(b)[0] - now(a)[0]); tb.innerHTML = L.map((x, i) => { const s = now(x), r = s[3] + s[4]; return `<tr${x.own ? ' class="own"' : ""}><td class="num">${i + 1}</td><td><a class="gcell" href="/game/${x.id}/">${x.ic ? `<img src="${esc(x.ic)}" alt="" width="46" height="46" loading="lazy">` : '<span class="ph"></span>'}<span><b>${esc(x.n)}</b><small>${esc(x.by)}</small></span></a></td><td class="r num"><b>${num(s[0])}</b></td><td class="r num hide-s">${mover(s[6])}</td><td class="r num hide-s">${r > 20 ? Math.round(s[3] / r * 100) + "%" : "New"}</td><td class="r num hide-s">${short(s[1])}</td></tr>`; }).join("") || '<tr><td colspan="6">No game with that name on the chart.</td></tr>'; const t = G.reduce((a, x) => a + now(x)[0], 0); $("#total").textContent = num(t); };
  $$("[data-k]").forEach((b) => b.addEventListener("click", () => { S.k = b.dataset.k; $$("[data-k]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); })); $("#gq").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); draw(); }); document.addEventListener("live", draw); draw();
}
if (page === "charts" || page === "game") {
  const el = $("#chart"), id = el.dataset.id; let r = "24h", P = null; const seed = window.SEED || [];
  const draw = () => chart(el, P, { label: "players" }), load = async () => { $$("[data-r]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === r))); try { const p = await hist(id, r), from = Date.now() / 1000 - { "24h": 864e2, "7d": 6048e2, "30d": 2592e3, all: 1e12 }[r], old = seed.filter((x) => x[0] >= from && (!p.length || x[0] < p[0][0] - 600)); P = r === "24h" ? p : [...old, ...p]; } catch { P = null; el.innerHTML = '<p class="mut">The history can\'t be reached right now. Try again in a minute.</p>'; return; } draw(); };
  $$("[data-r]").forEach((b) => b.addEventListener("click", () => { r = b.dataset.r; load(); })); let w = el.clientWidth; new ResizeObserver(() => { if (P && Math.abs(el.clientWidth - w) > 8) { w = el.clientWidth; draw(); } }).observe(el); load();
}
if (page === "game") document.addEventListener("live", () => { const s = live.d.g[$("#chart").dataset.id]; if (!s) return; const set = (k, v) => { const e = $("#" + k); if (e) e.textContent = v; }; set("gp", num(s[0])); set("gv", num(s[1])); set("gf", num(s[2])); if (s[3] + s[4] > 20) set("gr", Math.round(s[3] / (s[3] + s[4]) * 100) + "%"); if (s[5]) set("gu", ago(s[5])); if (s[7]) set("gk", num(s[7])); });

/* ---- news ---- */
if (page === "news" || page === "home") document.addEventListener("live", () => { const L = (live.d.ev || []).filter((e) => e.a * 1e3 <= Date.now()).sort((a, b) => b.a - a.a), el = $("#news"); if (!L.length || !L[0].img) return; const n = +el.dataset.n || 99, key = L.map((e) => e.i).join(); if (el.dataset.k === key) return; el.dataset.k = key; el.innerHTML = L.slice(0, n).map((e) => `<a href="https://www.roblox.com/events/${encodeURIComponent(e.i)}" target="_blank" rel="noopener"><img src="${esc(e.img || "/img/hero-960.webp")}" alt="" width="768" height="432" loading="lazy"><h3>${esc(e.n)}</h3><time>${dateText(e.a * 1e3)}</time></a>`).join(""); });

/* ---- help: search inside the answers ---- */
if (page === "help") { const q = $("#hq"), D = $$(".qa details"); q.addEventListener("input", () => { const w = q.value.toLowerCase().split(/\s+/).filter(Boolean); let n = 0; D.forEach((d) => { const ok = w.every((k) => d.textContent.toLowerCase().includes(k)); d.hidden = !ok; n += ok; }); $$(".group").forEach((g) => { g.hidden = !$$("details", g).some((d) => !d.hidden); }); $("#hnone").hidden = !!n; }); const open = () => { const d = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d?.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "center" }); } }; addEventListener("hashchange", open); open(); }
