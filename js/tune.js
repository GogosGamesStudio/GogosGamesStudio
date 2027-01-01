/* The rules of the tuning tree, shared by the tuning tool, the budget helper and the tests. All numbers come from vehicles.json. */
const PARTS = {
  s1: ["Battery Stage 1", "The first part of the tree. Everything else needs it.", []],
  s2: ["Battery Stage 2", "After Stage 1.", ["s1"]],
  br: ["Brake Upgrade", "25% more braking. After Stage 2.", ["s2"]],
  s3: ["Battery Stage 3", "After Stage 2 and the Brake Upgrade.", ["s2", "br"]],
  hd: ["High-Drain Cells", "Stronger launch. After Stage 3.", ["s3"]],
  wt: ["Weight Reduction", "8% more acceleration. After Stage 1.", ["s1"]],
  vesc: ["VESC Controller", "18% more acceleration. After Stage 1.", ["s1"]],
  hc: ["High-Current Tune", "8% more launch. After the VESC.", ["vesc"]],
  dm: ["Dual Motor", "12% more launch. After the High-Current Tune.", ["hc"]],
  rw: ["Motor Rewind", "After the Dual Motor.", ["dm"]],
  fw: ["Field Weakening", "After the Motor Rewind.", ["rw"]],
  cf: ["Carbon Parts", "6% lighter, 4% more launch.", ["s1"]],
  sm: ["Supermoto Tyres", "12% more grip, 10% more braking.", ["s1"]],
  hy: ["Hydraulic Brakes", "15% more braking.", ["s1"]]
};
const GROUPS = [["Speed and power", ["s1", "wt", "vesc", "hc", "dm", "rw", "fw", "s2", "s3", "hd"]], ["Brakes, grip and launch", ["br", "hy", "sm", "cf"]]];
const STAGES = ["s1", "s2", "s3", "hd"];
const needs = (v, k) => PARTS[k][2].map((n) => n === "dm" && !v.up.dm ? "hc" : n);
function withNeeds(v, set, k) { const s = new Set(set); const add = (x) => { if (!v.up[x] || s.has(x)) return; needs(v, x).forEach(add); s.add(x); }; add(k); return s; }
function without(v, set, k) { const s = new Set(set); const del = (x) => { s.delete(x); for (const y of [...s]) if (needs(v, y).includes(x)) del(y); }; del(k); return s; }
/* km/h with these parts. bat: "" (tree), "cash", "plasma" or "graphene". An own battery takes the place of the four battery parts. */
function speedOf(v, set, bat = "") {
  let other = 0, st = 0, all = 0; for (const [k, p] of Object.entries(v.up)) { const own = STAGES.includes(k); if (own) all += p[1]; if (set.has(k)) own ? st += p[1] : other += p[1]; }
  if (bat) return v.stock + other + v.cells[bat];
  return Math.round(v.stock + other + st * (v.off ? (all - v.off) / all : 1));
}
const gainOf = (v, k) => { if (!v.off || !STAGES.includes(k)) return v.up[k][1]; const all = STAGES.reduce((a, x) => a + v.up[x][1], 0); return Math.round(v.up[k][1] * (all - v.off) / all); };
const partsCost = (v, set) => [...set].reduce((a, k) => a + v.up[k][0], 0);
/* every order-safe set of the parts that add speed, once per vehicle */
const setsOf = (() => { const memo = new Map(); return (v) => { if (memo.has(v.id)) return memo.get(v.id); const K = ["s1", "s2", "br", "s3", "hd", "wt", "vesc", "hc", "dm", "rw", "fw"].filter((k) => v.up[k]); let L = [new Set()]; for (const k of K) L = L.concat(L.filter((s) => needs(v, k).every((n) => s.has(n))).map((s) => new Set([...s, k]))); const R = L.map((s) => ({ s, c: partsCost(v, s), v: speedOf(v, s) })); memo.set(v.id, R); return R; }; })();
/* the fastest thing this much cash can buy. own = ids the player already has (cost nothing) */
function bestFor(money, list, own = []) {
  let best = null; const better = (x) => !best || x.speed > best.speed || (x.speed === best.speed && x.total < best.total);
  for (const v of list) { if (!v.up) continue; const has = own.includes(v.id) || v.price === 0; if (v.price == null && !has) continue; const base = has ? 0 : v.price; if (base > money) continue;
    for (const o of setsOf(v)) { const t = base + o.c; if (t <= money) { const x = { v, set: o.s, bat: "", speed: o.v, total: t }; if (better(x)) best = x; } const t2 = t + v.bat[0]; if (t2 <= money) { const x = { v, set: o.s, bat: "cash", speed: speedOf(v, o.s, "cash"), total: t2 }; if (better(x)) best = x; } } }
  return best;
}
if (typeof module !== "undefined") module.exports = { PARTS, needs, withNeeds, without, speedOf, partsCost, setsOf, bestFor, gainOf };
