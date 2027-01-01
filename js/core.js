/* Shared by every page: live numbers, units, countdowns, search, menu. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const page = document.documentElement.dataset.page; let V = []; const by = (id) => V.find((v) => v.id === id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n) => Math.round(n).toLocaleString("en-US");
const short = (n) => { const a = Math.abs(n), f = (v, u) => v.toFixed(1).replace(/\.0$/, "") + u; return a >= 1e9 ? f(n / 1e9, "B") : a >= 1e6 ? f(n / 1e6, "M") : a >= 1e4 ? f(n / 1e3, "K") : num(n); };
const cash = (n) => "$" + num(n);
const store = { get(k, d) { try { const v = localStorage.getItem("gg." + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem("gg." + k, JSON.stringify(v)); } catch {} } };
const ago = (t) => { const s = Math.max(0, Date.now() / 1000 - t); return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : s < 172800 ? "yesterday" : `${Math.floor(s / 86400)} days ago`; };
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateText = (t, o = { day: "numeric", month: "long", year: "numeric" }) => new Date(t).toLocaleDateString("en-GB", o);
const left = (ms) => { let s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); s %= 86400; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), p = (x) => String(x).padStart(2, "0"); return d > 1 ? `${d} days ${h} h` : d ? `1 day ${h} h` : `${p(h)}:${p(m)}:${p(s % 60)}`; };
let toastT; function toast(t) { $(".toast")?.remove(); const e = document.createElement("div"); e.className = "toast"; e.setAttribute("role", "status"); e.textContent = t; document.body.append(e); clearTimeout(toastT); toastT = setTimeout(() => e.remove(), 2200); }

/* km/h or mph, one choice for the whole site */
const unit = { mph: store.get("mph", false), of: (k) => Math.round(unit.mph ? k * .621371 : k), name: () => unit.mph ? "mph" : "km/h", set(m) { unit.mph = m; store.set("mph", m); unit.draw(); document.dispatchEvent(new Event("unit")); }, draw(r = document) { $$("[data-kmh]", r).forEach((e) => { e.textContent = unit.of(+e.dataset.kmh); }); $$("[data-unit]", r).forEach((e) => { e.textContent = unit.name(); }); $$("[data-setunit]", r).forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.setunit === "mph") === unit.mph))); } };

/* picture of a vehicle, or its top speed in big numbers where no picture exists yet */
const pic = (v, eager) => v.img ? `<img src="/img/v/${v.id}.webp" alt="${esc(v.name)}" width="1280" height="1040"${eager ? "" : ' loading="lazy"'}>` : `<span><span class="n" data-kmh="${v.best}">${unit.of(v.best)}</span><small><span data-unit>${unit.name()}</span> tuned</small></span>`;
const priceText = (v) => v.price === 0 ? "Free" : v.price ? cash(v.price) : v.how;

/* ---- live numbers: our own server first, then Roblox through a public mirror, then the last saved numbers ---- */
const API = document.documentElement.dataset.api, OWN = [10634461028, 10199327179, 10358585896];
const live = { d: null, state: "wait", timer: 0, started: Date.now(),
  async ask(url, ms = 6000) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw Error(r.status); return await r.json(); } finally { clearTimeout(t); } },
  async load(force) {
    const keep = (() => { try { return JSON.parse(sessionStorage.getItem("gg.live")); } catch { return null; } })();
    if (keep && Date.now() / 1000 - keep.got < (keep.slow ? 280 : force ? 30 : 45)) return live.show(keep, "ok");
    try { if (!API) throw 0; const d = await live.ask(API + "/v1/live"); if (!d?.g?.[OWN[0]]) throw 0; d.got = Date.now() / 1000; try { sessionStorage.setItem("gg.live", JSON.stringify(d)); } catch {} return live.show(d, d.got - d.at < 1200 ? "ok" : "old"); } catch {}
    const base = live.d || await live.ask("/data/last.json").catch(() => null) || { at: 0, g: {} };
    try { const r = await live.ask("https://games.roproxy.com/v1/games?universeIds=" + OWN.join()); const d = { ...base, g: { ...base.g }, part: true }; for (const x of r.data) { const o = d.g[x.id] || []; d.g[x.id] = [x.playing || 0, x.visits || 0, x.favoritedCount || 0, o[3] || 0, o[4] || 0, Math.floor(Date.parse(x.updated) / 1000), o[6] ?? null, o[7] ?? null]; } d.own = Math.floor(Date.now() / 1000); return live.show(d, "part"); } catch {}
    live.show(base, "old");
  },
  show(d, state) {
    live.d = d; live.state = state; const g = d.g || {}, own = OWN.map((i) => g[i]).filter(Boolean), set = (k, v) => $$(`[data-live="${k}"]`).forEach((e) => { e.textContent = v; });
    set("own", num(own.reduce((a, x) => a + x[0], 0))); set("visits", short(own.reduce((a, x) => a + x[1], 0)));
    for (const i of OWN) if (g[i]) { set("p" + i, num(g[i][0])); set("v" + i, short(g[i][1])); set("f" + i, short(g[i][2])); if (g[i][3] + g[i][4]) set("r" + i, Math.round(g[i][3] / (g[i][3] + g[i][4]) * 100) + "%"); if (g[i][5]) set("u" + i, ago(g[i][5])); }
    if (d.dc) { set("members", num(d.dc[0])); set("online", num(d.dc[1])); } if (d.grp) set("group", short(d.grp));
    const t = state === "part" ? d.own : d.at; $$(".fresh").forEach((e) => { e.dataset.old ??= e.textContent; e.textContent = !t ? `Live numbers can't be reached right now. ${e.dataset.old}` : state === "old" ? `Live numbers can't be reached right now. These are from ${dateText(t * 1e3, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : `Updated ${ago(t)}`; });
    document.dispatchEvent(new CustomEvent("live", { detail: d }));
  },
  start() { live.load(); clearInterval(live.timer); live.timer = setInterval(() => { if (document.hidden || Date.now() - live.started > 9e5) return; live.load(true); }, 6e4); ["pointerdown", "keydown", "scroll"].forEach((e) => addEventListener(e, () => { live.started = Date.now(); }, { passive: true })); document.addEventListener("visibilitychange", () => { if (!document.hidden) live.load(); }); } };

/* next event of the game, straight from Roblox */
function nextEvent(d, now = Date.now()) { return (d?.ev || []).filter((e) => e.b * 1e3 > now - 36e5).sort((a, b) => a.a - b.a).find((e) => e.b * 1e3 > now); }

function clock() { const now = Date.now(); $$("[data-until]").forEach((e) => { const t = e.dataset.until === "midnight" ? new Date(new Date().setHours(24, 0, 0, 0)).getTime() : e.dataset.until === "monday" ? (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7)); })() : Date.parse(e.dataset.until); e.textContent = t > now ? left(t - now) : e.dataset.over || "Now"; }); }

/* codes: the list from the Discord, "used" is remembered on this device */
const codes = { list: null, used: () => store.get("codes", []),
  html(l, ticks) { const u = codes.used(); return l.map((c) => `<div class="code"><b>${esc(c[0])}</b>${c[1] ? `<span>${esc(c[1])}</span>` : "<span></span>"}<button class="copy" type="button" data-copy="${esc(c[0])}">Copy</button>${ticks ? `<label class="small"><input type="checkbox" data-code="${esc(c[0])}"${u.includes(c[0]) ? " checked" : ""}> Used</label>` : ""}</div>`).join(""); },
  draw() { const l = live.d?.codes?.length ? live.d.codes : codes.list; if (l) $$("[data-codes]").forEach((e) => { const k = JSON.stringify(l); if (e.dataset.k === k) return; e.dataset.k = k; e.innerHTML = codes.html(l.slice(0, +e.dataset.codes || 99), e.hasAttribute("data-ticks")); }); } };

/* line chart. p = [[seconds, value], ...] */
function chart(el, p, { label = "players", h = 300 } = {}) {
  if (!el) return; if (!p || p.length < 2) { el.innerHTML = '<p class="mut">Not enough saved numbers for this view yet.</p>'; return; }
  const W = Math.max(300, el.clientWidth), L = 52, R = 6, T = 14, B = 28, x0 = p[0][0], x1 = p[p.length - 1][0], mx = Math.max(...p.map((q) => q[1])), step = (() => { const r = Math.max(1, mx / 4), e = 10 ** Math.floor(Math.log10(r)); return [1, 2, 2.5, 5, 10].map((k) => k * e).find((k) => k >= r); })(), top = Math.max(step, Math.ceil(mx / step) * step);
  const X = (t) => L + (t - x0) / (x1 - x0 || 1) * (W - L - R), Y = (v) => T + (1 - v / top) * (h - T - B), long = x1 - x0 > 2.2 * 86400, d = p.map((q, i) => (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1)).join("");
  let g = ""; for (let v = 0; v <= top + 1e-6; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? "#e3e5ea" : "#101217"}"/><text x="${L - 9}" y="${Y(v) + 4}" text-anchor="end">${short(v)}</text>`;
  const n = W < 520 ? 3 : 6; for (let i = 0; i <= n; i++) { const t = x0 + (x1 - x0) * i / n; g += `<text x="${X(t)}" y="${h - 7}" text-anchor="${i ? i === n ? "end" : "middle" : "start"}">${new Date(t * 1e3).toLocaleString("en-GB", long ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" })}</text>`; }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${h}" height="${h}" role="img" aria-label="Line chart of ${esc(label)}, highest ${num(mx)}, last ${num(p[p.length - 1][1])}">${g}<path d="${d}L${X(x1)} ${Y(0)}L${X(x0)} ${Y(0)}Z" fill="#0b57e3" opacity=".09"/><path d="${d}" fill="none" stroke="#0b57e3" stroke-width="2.5" stroke-linejoin="round"/><g hidden><line y1="${T}" y2="${h - B}" stroke="#101217"/><circle r="5" fill="#0b57e3" stroke="#fff" stroke-width="2"/></g></svg><div class="tip" hidden></div>`;
  const s = $("svg", el), m = $("g[hidden]", s) || s.lastElementChild, tip = $(".tip", el), hide = () => { m.setAttribute("hidden", ""); tip.hidden = true; };
  s.onpointermove = (e) => { const b = s.getBoundingClientRect(), t = x0 + ((e.clientX - b.left) * W / b.width - L) / (W - L - R) * (x1 - x0); let q = p[0]; for (const o of p) if (Math.abs(o[0] - t) < Math.abs(q[0] - t)) q = o; const cx = X(q[0]), cy = Y(q[1]); m.removeAttribute("hidden"); m.firstChild.setAttribute("x1", cx); m.firstChild.setAttribute("x2", cx); m.lastChild.setAttribute("cx", cx); m.lastChild.setAttribute("cy", cy); tip.hidden = false; tip.textContent = `${num(q[1])} ${label}, ${new Date(q[0] * 1e3).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`; const hw = tip.offsetWidth / 2, px = cx * b.width / W; tip.style.left = Math.min(Math.max(px, hw), b.width - hw) + "px"; tip.style.top = Math.max(46, cy * b.height / h) + "px"; };
  s.onpointerleave = hide;
}
const hist = (id, r) => live.ask(`${API}/v1/hist?id=${id}&r=${r}`).then((d) => d.p);

/* search */
const find = { data: null, i: 0,
  async open() { const d = $("#find"); if (d.open) return; d.showModal(); $("input", d).value = ""; $("ul", d).innerHTML = ""; find.data ??= await live.ask("/data/search.json").catch(() => []); find.draw(""); },
  draw(q) { const w = q.toLowerCase().split(/\s+/).filter(Boolean), ul = $("#find ul"), R = find.data.map((x) => { const t = x[0].toLowerCase(), all = t + " " + (x[3] || "").toLowerCase(); if (!w.every((k) => all.includes(k))) return null; return [x, w.reduce((a, k) => a + (t.startsWith(k) ? 3 : t.includes(k) ? 2 : 0), 0) + (x[4] || 0)]; }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 12); find.i = 0; ul.innerHTML = R.map(([x], i) => `<li><a href="${esc(x[1])}"${i ? "" : ' class="on"'}>${esc(x[0])}<span>${esc(x[2])}</span></a></li>`).join(""); $("#find p").hidden = !!R.length; },
  key(e) { const L = $$("#find li a"); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!L.length) return; L[find.i]?.classList.remove("on"); find.i = (find.i + (e.key === "ArrowDown" ? 1 : L.length - 1)) % L.length; L[find.i].classList.add("on"); L[find.i].scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter" && L[find.i]) { e.preventDefault(); L[find.i].click(); $("#find").close(); } } };

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-copy],[data-find],[data-menu],[data-close],[data-setunit]"); if (!t) { if (e.target.id === "find") e.target.close(); return; }
  if (t.dataset.copy != null) { try { await navigator.clipboard.writeText(t.dataset.copy); toast(`${t.dataset.name || t.dataset.copy} copied`); } catch { const r = document.createRange(); const b = t.parentElement.querySelector("b"); if (b) { r.selectNodeContents(b); getSelection().removeAllRanges(); getSelection().addRange(r); } toast("Press and hold the text to copy it"); } }
  else if (t.dataset.setunit) unit.set(t.dataset.setunit === "mph");
  else if (t.dataset.find != null) { $("#menu").hidden = true; document.body.style.overflow = ""; find.open(); }
  else if (t.dataset.menu != null) { $("#menu").hidden = false; document.body.style.overflow = "hidden"; $("#menu button").focus(); }
  else { $("#menu").hidden = true; document.body.style.overflow = ""; $("#find").close(); }
});
document.addEventListener("change", (e) => { const c = e.target.dataset?.code; if (c) { const u = new Set(codes.used()); e.target.checked ? u.add(c) : u.delete(c); store.set("codes", [...u]); } });
document.addEventListener("keydown", (e) => { if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) { e.preventDefault(); find.open(); } if (e.key === "Escape" && !$("#menu").hidden) { $("#menu").hidden = true; document.body.style.overflow = ""; } });
document.addEventListener("DOMContentLoaded", () => { $("#find input").addEventListener("input", (e) => find.data && find.draw(e.target.value)); $("#find input").addEventListener("keydown", find.key); const u = codes.used(); $$("[data-code]").forEach((c) => { c.checked = u.includes(c.dataset.code); }); unit.draw(); clock(); setInterval(clock, 1000); live.start(); });
document.addEventListener("live", () => { codes.draw(); const e = nextEvent(live.d); $$("[data-event]").forEach((b) => { b.hidden = !e; if (!e) return; const on = e.a * 1e3 <= Date.now(); $("[data-ename]", b).textContent = e.n; const c = $("[data-ewhen]", b); if (on) { c.removeAttribute("data-until"); c.textContent = "Live now"; } else { c.dataset.until = new Date(e.a * 1e3).toISOString(); c.dataset.over = "Live now"; } const w = $("[data-edate]", b); if (w) w.textContent = new Date(e.a * 1e3).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + " your time"; const m = $("[data-eimg]", b); if (m && e.img && m.src !== e.img) m.src = e.img; const l = $("a", b); if (l) l.href = `https://www.roblox.com/events/${encodeURIComponent(e.i)}`; }); $$("[data-noevent]").forEach((b) => { b.hidden = !!e; }); clock(); });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
