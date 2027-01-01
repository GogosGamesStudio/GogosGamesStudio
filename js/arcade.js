/* Three small games: guess the vehicle (one a day), wheelie balance, faster or slower. */
V = window.VEH || [];
const rnd = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const dayNo = (d = new Date()) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2027, 0, 1)) / 864e5) + 1;
const G_LIST = V.filter((v) => v.kind !== "pedal").sort((a, b) => a.id < b.id ? -1 : 1);
const answerOf = (n) => { const L = G_LIST.length, block = Math.floor((n - 1) / L); return shuffle(G_LIST, rnd(block * 7919 + 27))[((n - 1) % L + L) % L]; };

/* ---- guess the vehicle ---- */
if (page === "arcade-guess") {
  const n = dayNo(), A = answerOf(n), MAX = 6, S = store.get("guess", {}); if (S.n !== n) Object.assign(S, { n, g: [], done: 0 });
  const kinds = { scooter: "Scooter", ebike: "E-bike" }, arrow = (a, b) => a === b ? "" : a < b ? "Higher" : "Lower";
  const cell = (ok, txt, hint, l) => `<td class="${ok ? "ok" : ""}"${l ? ` data-l="${l}"` : ""}>${txt}${hint ? `<small>${hint}</small>` : ""}</td>`;
  const row = (v) => `<tr>${cell(v === A, esc(v.name), "")}${cell(v.kind === A.kind, kinds[v.kind], "", "Kind")}${cell(v.price === A.price, v.price == null ? "Special" : v.price ? "$" + short(v.price) : "Free", v.price === A.price ? "" : v.price == null || A.price == null ? "No" : arrow(v.price, A.price), "Price")}${cell(v.stock === A.stock, `${unit.of(v.stock)} ${unit.name()}`, arrow(v.stock, A.stock), "Stock speed")}${cell(v.motors === A.motors, v.motors, arrow(v.motors, A.motors), "Motors")}${cell(v.volt === A.volt, v.volt + " V", arrow(v.volt, A.volt), "Battery")}${cell(v.kg === A.kg, v.kg + " kg", arrow(v.kg, A.kg), "Weight")}</tr>`;
  const draw = () => {
    const L = S.g.map(by); $("#rows").innerHTML = L.map(row).join("") + Array.from({ length: Math.max(0, MAX - L.length) }, () => "<tr>" + '<td aria-hidden="true">&nbsp;<small>&nbsp;</small></td>'.repeat(7) + "</tr>").join("");
    $("#gopts").innerHTML = [...G_LIST].sort((a, b) => a.name.localeCompare(b.name)).map((v) => `<button type="button" data-g="${v.id}"${S.done || S.g.includes(v.id) ? " disabled" : ""}>${esc(v.name)}</button>`).join(""); $("#gopts").hidden = !!S.done;
    const st = store.get("guessStats", { played: 0, won: 0, streak: 0, best: 0, last: 0 }), alive = st.last >= n - 1 ? st.streak : 0; $("#gplayed").textContent = st.played; $("#gwon").textContent = st.played ? Math.round(st.won / st.played * 100) + "%" : "0%"; $("#gstreak").textContent = alive; $("#gbest").textContent = st.best;
    $("#gend").hidden = !S.done; if (S.done) { $("#gpic").innerHTML = pic(A, 1); $("#gres").textContent = S.done === 1 ? `Correct, it's the ${A.name}` : `It was the ${A.name}`; $("#glink").href = `/garage/${A.id}/`; }
    $("#gleft").textContent = S.done ? "" : `${MAX - S.g.length} ${MAX - S.g.length === 1 ? "try" : "tries"} left`;
  };
  $("#gopts").addEventListener("click", (e) => { const id = e.target.closest("[data-g]")?.dataset.g; if (!id || S.done || S.g.includes(id)) return; S.g.push(id); const win = by(id) === A; if (win || S.g.length >= MAX) { S.done = win ? 1 : 2; const st = store.get("guessStats", { played: 0, won: 0, streak: 0, best: 0, last: 0 }); st.played++; if (win) { st.won++; st.streak = st.last === n - 1 ? st.streak + 1 : 1; st.best = Math.max(st.best, st.streak); st.last = n; } else st.streak = 0; store.set("guessStats", st); } store.set("guess", S); draw(); if (S.done) $("#gend").scrollIntoView({ block: "nearest" }); });
  $("#gshare").addEventListener("click", async () => { const t = `Guess the vehicle, day ${n}: ${S.done === 1 ? `${S.g.length} of ${MAX}` : "not found"}. gogosgames.com/arcade/guess/`; try { await navigator.clipboard.writeText(t); toast("Result copied"); } catch { toast(t); } });
  document.addEventListener("unit", draw); setInterval(() => { if (dayNo() !== n) location.reload(); }, 5000); draw();
}

/* ---- faster or slower ---- */
if (page === "arcade-higher") {
  const Q = [["Which one is faster stock?", (v) => v.stock, (x) => `${unit.of(x)} ${unit.name()}`, 1], ["Which one is faster with every part?", (v) => v.parts, (x) => `${unit.of(x)} ${unit.name()}`, 1], ["Which one is heavier?", (v) => v.kg, (x) => x + " kg", 1], ["Which one costs more?", (v) => v.price, (x) => x ? cash(x) : "Free", 1], ["Which one pulls harder off the line?", (v) => v.pull, (x) => `${x} of 17`, 1]];
  let run = 0, best = store.get("higher", 0), cur, lock = false; const box = $("#vs"), P = V.filter((v) => v.up && v.img);
  const next = () => { lock = false; let q, a, b; do { q = Q[Math.floor(Math.random() * Q.length)]; [a, b] = shuffle(P, Math.random); } while (q[1](a) == null || q[1](b) == null || q[1](a) === q[1](b)); cur = { q, a, b }; $("#hq2").textContent = q[0]; box.innerHTML = [a, b].map((v, i) => `<button type="button" data-i="${i}"><span class="pic">${pic(v, 1)}</span>${esc(v.name)}<em></em></button>`).join(""); };
  const stats = () => { $("#hrun").textContent = run; $("#hbest").textContent = best; };
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b || lock) return; lock = true; const { q, a, b: c } = cur, val = [q[1](a), q[1](c)], w = val[0] > val[1] ? 0 : 1, ok = +b.dataset.i === w; $$("button", box).forEach((x, i) => { x.disabled = true; $("em", x).textContent = q[2](val[i]); if (i === w) x.classList.add("ok"); else if (!ok) x.classList.add("no"); }); if (ok) { run++; if (run > best) { best = run; store.set("higher", best); } stats(); setTimeout(next, 1100); } else { $("#hmsg").textContent = `Your run ended at ${run}.`; $("#hagain").hidden = false; } });
  $("#hagain").addEventListener("click", () => { run = 0; stats(); $("#hmsg").textContent = ""; $("#hagain").hidden = true; next(); }); stats(); next();
}

/* ---- wheelie balance ---- */
const WH = { bal: .86, end: 1.42, g: 3.3, up: 3.7, down: 2.15, damp: 1.25 };
function wheelieStep(s, gas, dt, r) { /* s: a angle, w turning speed, t seconds in the wheelie, d metres, v km/h, kick next bump */
  const hard = 1 + Math.min(1.1, s.t / 55); s.w += (WH.g * hard * Math.sin(s.a - WH.bal) + (gas ? WH.up : -WH.down) * (1 + (hard - 1) * .55) - WH.damp * s.w) * dt;
  if (s.t > 3) { s.kick -= dt; if (s.kick <= 0) { s.w += (r() < .5 ? -1 : 1) * (.22 + .22 * r()) * hard; s.bump = .25; s.kick = 2.2 + 3 * r() / hard; } } s.bump = Math.max(0, (s.bump || 0) - dt);
  s.a += s.w * dt; if (s.a < 0) { s.a = 0; s.w = Math.max(0, s.w); } s.v += ((gas ? 78 : 34) - s.v) * dt * .55; s.go += s.v / 3.6 * dt;
  if (!s.up && s.a > .24) s.up = true; if (s.up) { s.t += dt; s.d += s.v / 3.6 * dt; }
  return s.a > WH.end ? "over" : s.up && s.a <= .02 ? "down" : "";
}
if (page === "arcade-wheelie") {
  const c = $("#wh"), x = c.getContext("2d"), M = window.RIDE, im = new Image(); im.src = M.src; let s, on = false, gas = false, last = 0, acc = 0, best = store.get("wheelie", 0), tok = null, res = null;
  const fresh = () => ({ a: 0, w: 0, t: 0, d: 0, v: 30, go: 0, kick: 3, up: false }); s = fresh();
  const fit = () => { const k = Math.min(2, devicePixelRatio || 1), b = c.getBoundingClientRect(); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); draw(); };
  const hill = (y, h, sp, col, seed) => { const W = c.width, st = W / 9, o = s.go * sp * W / 900; x.fillStyle = col; x.beginPath(); x.moveTo(0, c.height); const i0 = Math.floor(o / st) - 1; for (let i = i0; i <= i0 + 12; i++) { const r = Math.sin(i * 12.9898 + seed) * 43758.5453, f = r - Math.floor(r); x.lineTo(i * st - o, y - f * h); } x.lineTo(W, c.height); x.fill(); };
  function draw() {
    const W = c.width, H = c.height, road = H * .8; const sky = x.createLinearGradient(0, 0, 0, road); sky.addColorStop(0, "#0f2550"); sky.addColorStop(1, "#5d86c4"); x.fillStyle = sky; x.fillRect(0, 0, W, H);
    hill(road - H * .16, H * .16, 1.2, "#3c5f97", 1); hill(road - H * .05, H * .13, 3, "#254172", 7);
    const lp = W / 2.6, o2 = s.go * 26 * W / 900 % lp; x.fillStyle = "#16284b"; for (let i = -1; i < 5; i++) { const px = i * lp - o2 + lp; x.fillRect(px, road - H * .5, W * .006, H * .5); x.fillRect(px - W * .045, road - H * .5, W * .05, H * .012); }
    x.fillStyle = "#23262d"; x.fillRect(0, road, W, H - road); x.fillStyle = "#8b919d"; x.fillRect(0, road, W, H * .008); x.fillStyle = "#d9dce2"; const dw = W / 5, o = s.go * 60 * W / 900 % dw; for (let i = -1; i < 7; i++) x.fillRect(i * dw - o + dw, road + (H - road) * .5, dw * .5, H * .012);
    if (im.complete && im.naturalWidth) { const w = Math.min(W * .58, H * .68 * M.w / M.h), k = w / M.w, px = W * .5 - w * .42, sh = s.bump ? Math.sin(s.bump * 90) * H * .004 : 0; x.fillStyle = "rgba(0,0,0,.35)"; x.beginPath(); x.ellipse(px + (M.front - M.rear) * k * Math.cos(s.a) * .5, road + H * .022, (M.front - M.rear) * k * .62 * Math.max(.35, Math.cos(s.a)), H * .012, 0, 0, 7); x.fill();
      x.save(); x.translate(px, road + H * .02 + sh - M.r * k); x.rotate(-s.a); x.drawImage(im, -M.rear * k, -(M.ground - M.r) * k, M.w * k, M.h * k); x.restore(); }
    /* balance bar */ const bw = Math.min(W * .5, 460 * W / 900 + 120), bx = (W - bw) / 2, by2 = H * .07, bh = H * .022, at = (a) => bx + Math.min(1, a / WH.end) * bw; x.fillStyle = "rgba(255,255,255,.28)"; x.fillRect(bx, by2, bw, bh); x.fillStyle = "#fff"; x.fillRect(at(WH.bal - .2), by2, at(WH.bal + .2) - at(WH.bal - .2), bh); x.fillStyle = "#2f7bff"; x.fillRect(at(s.a) - bh * .3, by2 - bh * .6, bh * .6, bh * 2.2);
    x.fillStyle = "#fff"; x.textAlign = "right"; x.font = `800 ${Math.round(Math.min(H * .11, W * .11))}px Archivo, Arial, sans-serif`; x.fillText(s.t.toFixed(1) + " s", W * .955, H * .24); x.font = `600 ${Math.round(H * .034)}px Archivo, Arial, sans-serif`; x.fillText(`${Math.round(s.d)} m`, W * .955, H * .3);
  }
  const over = $("#wover"), end = (why) => { on = false; gas = false; res = { t: Math.floor(s.t * 10) / 10, tok }; const nb = res.t > best; if (nb) { best = res.t; store.set("wheelie", best); } $("#wt").textContent = res.t.toFixed(1) + " s"; $("#wp").textContent = (why === "over" ? "You looped out." : "The front wheel came down.") + (nb ? " That's your new best." : ` Your best is ${best.toFixed(1)} s.`); $("#wgo").textContent = "Ride again"; over.hidden = false; $("#wform").hidden = !(tok && res.t >= 2); $("#wgo").focus({ preventScroll: true }); };
  const go = async () => { s = fresh(); s.v = 34; acc = 0; last = 0; on = true; over.hidden = true; tok = null; res = null; requestAnimationFrame(loop); if (API) try { const r = await fetch(API + "/v1/run", { method: "POST" }); if (r.ok) tok = (await r.json()).t; } catch {} };
  function loop(t) { if (!on) return; if (last) acc += Math.min(.1, (t - last) / 1000); last = t; let why = ""; while (acc >= 1 / 120 && !why) { why = wheelieStep(s, gas, 1 / 120, Math.random); acc -= 1 / 120; } draw(); why ? end(why) : requestAnimationFrame(loop); }
  const st = $("#stage"); st.addEventListener("pointerdown", (e) => { if (e.target.closest("button,form")) return; e.preventDefault(); if (on) gas = true; }); ["pointerup", "pointercancel", "blur"].forEach((n) => addEventListener(n, () => { gas = false; })); st.addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("keydown", (e) => { if (/INPUT/.test(document.activeElement.tagName) || (e.code !== "Space" && e.code !== "KeyW" && e.code !== "ArrowUp")) return; if (on) { e.preventDefault(); gas = true; } }); addEventListener("keyup", (e) => { if (["Space", "KeyW", "ArrowUp"].includes(e.code)) gas = false; }); document.addEventListener("visibilitychange", () => { if (document.hidden && on) end("down"); });
  $("#wgo").addEventListener("click", go); im.onload = draw; new ResizeObserver(fit).observe(c); fit();
  const board = async () => { const el = $("#wboard"); if (!API) return; try { const d = await live.ask(API + "/v1/board"); el.innerHTML = d.b.length ? `<table><thead><tr><th>Place</th><th>Name</th><th class="r">Time</th></tr></thead><tbody>${d.b.map((r, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(r[0])}</b></td><td class="r num">${(+r[1]).toFixed(1)} s</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nobody is on today\'s board yet.</p>'; } catch { el.innerHTML = '<p class="mut">The board can\'t be reached right now. Your own best is still saved on this device.</p>'; } };
  const nm = $("#wname"); nm.value = store.get("abc", ""); nm.addEventListener("input", () => { nm.value = nm.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3); });
  $("#wform").addEventListener("submit", async (e) => { e.preventDefault(); if (!res?.tok) return; if (nm.value.length !== 3) return toast("Use three letters"); const b = $("#wform button"); b.disabled = true; try { const r = await fetch(API + "/v1/score", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: res.tok, n: nm.value, s: res.t }) }), d = await r.json(); if (!r.ok) toast(d.e || "That didn't work"); else { store.set("abc", nm.value); $("#wform").hidden = true; toast(d.place ? `You are number ${d.place} today` : "Saved"); board(); } } catch { toast("The board can't be reached right now"); } b.disabled = false; });
  board();
}
if (page === "arcade") { const b = store.get("wheelie", 0), h = store.get("higher", 0), g = store.get("guess", {}); if (b) $("#awh").textContent = `Your best: ${b.toFixed(1)} seconds`; if (h) $("#ahi").textContent = `Your best run: ${h}`; if (g.n === dayNo() && g.done) $("#agu").textContent = "Done for today. A new one comes at midnight."; }
