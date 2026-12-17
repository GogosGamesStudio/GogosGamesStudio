/* Gogos Games stats pages: vehicle games board, game pages and game lookup.
   Saved numbers come from /data (written by tools/build.py about every 10 minutes).
   Live numbers come from Roblox through RoProxy, the same way the homepage gets them. */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('en-US');
const fmt = (n) => Number.isFinite(+n) && n !== null ? nf.format(Math.round(+n)) : '-';
const compact = (n) => {
  if(!Number.isFinite(+n) || n === null) return '-';
  const a = Math.abs(n), f = (v, u) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') + u;
  return a >= 1e9 ? f(n / 1e9, 'B') : a >= 1e6 ? f(n / 1e6, 'M') : a >= 1e4 ? f(n / 1e3, 'K') : nf.format(Math.round(n));
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const dayText = (ms) => { const d = new Date(ms); return isNaN(d) ? '-' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
const hm = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
function ago(ms){
  const s = Math.round((Date.now() - ms) / 1000);
  if(!Number.isFinite(s)) return '-';
  if(s < 60) return 'just now';
  const m = Math.round(s / 60); if(m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if(h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24); if(d < 31) return d + (d === 1 ? ' day ago' : ' days ago');
  const mo = Math.round(d / 30.4); if(mo < 12) return mo + (mo === 1 ? ' month ago' : ' months ago');
  const y = Math.round(d / 365); return y + (y === 1 ? ' year ago' : ' years ago');
}
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}☀-➿⬀-⯿←-⇿⌀-⏿■-◿️‍⃣〰〽㊗㊙™®©]/gu;
function cleanName(name){
  const raw = String(name || '').replace(EMOJI, '');
  const tidy = (s) => s.replace(/\s+/g, ' ').replace(/^[\s\-|:~,.;!]+|[\s\-|:~,.;!]+$/g, '');
  let s = tidy(raw.replace(/[[({][^\])}]{0,40}[\])}]/g, ' '));
  if(s.replace(/[^\p{L}\p{N}_]/gu, '').length < 2) s = tidy(raw.replace(/[[\](){}]/g, ' '));
  return s || 'Untitled game';
}
const initials = (s) => (String(s).replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || 'G').toUpperCase();
const icon = (src, name, size, cls) => src
  ? `<img class="${cls || ''}" src="${esc(src)}" alt="" width="${size}" height="${size}" loading="lazy">`
  : `<span class="${cls || ''} ph" style="width:${size}px;height:${size}px">${esc(initials(name))}</span>`;
const param = (k) => new URLSearchParams(location.search).get(k);

async function getJSON(url, ms){
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms || 10000);
  try{
    const r = await fetch(url, { signal:ac.signal, cache:'no-store' });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  }finally{ clearTimeout(timer); }
}
const saved = (p) => getJSON('/data/' + p + '?t=' + Math.floor(Date.now() / 120000));
const RP = { games:'https://games.roproxy.com', thumbs:'https://thumbnails.roproxy.com', apis:'https://apis.roproxy.com' };
const rbx = (host, path) => getJSON(RP[host] + path, 9000);

let toastT;
function toast(msg){
  const t = $('toast'); if(!t) return;
  $('toastText').textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1900);
}
async function copy(text, msg){
  try{ await navigator.clipboard.writeText(text); }
  catch(e){ const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); }catch(_){} ta.remove(); }
  toast(msg || 'Copied');
}

/* ---------- chart ---------- */
const RANGES = {
  '24h': { span:864e5, gap:75 * 6e4 },
  '7d':  { span:7 * 864e5, gap:75 * 6e4 },
  '30d': { span:30 * 864e5, gap:5 * 36e5 },
  'all': { span:Infinity, gap:4 * 864e5 }
};
/* history file -> points for a range: [{t (ms), v, pk}] */
function series(h, range){
  const now = Date.now(), cut = now - RANGES[range].span;
  if(range === '24h' || range === '7d') return (h.r || []).map(([t, v]) => ({ t:t * 1000, v })).filter(p => p.t >= cut);
  if(range === '30d') return (h.h || []).map(([t, v, pk]) => ({ t:t * 36e5, v, pk })).filter(p => p.t >= cut);
  const d = (h.d || []).map(([t, v, pk]) => ({ t:t * 864e5, v, pk }));
  return d.length >= 2 ? d : (h.h || []).map(([t, v, pk]) => ({ t:t * 36e5, v, pk }));
}
function lineChart(host, pts, range){
  if(!host) return;
  const W = host.clientWidth || 600, H = host.clientHeight || 250;
  if(pts.length < 2){
    host.innerHTML = '<div class="chart-empty">' + (pts.length ? 'The line starts after the next save. Saves happen about every 10 minutes.' : 'No numbers saved for this time yet.') + '</div>';
    return;
  }
  const L = 52, R = 10, T = 12, B = 26, t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const pad = Math.max(1, (hi - lo) * .2); lo = Math.max(0, lo - pad); hi += pad;
  if(hi - lo < 8){ const mid = (hi + lo) / 2; lo = Math.max(0, Math.floor(mid - 4)); hi = lo + 8; }
  const x = t => L + (W - L - R) * ((t - t0) / Math.max(1, t1 - t0)), y = v => T + (H - T - B) * (1 - (v - lo) / Math.max(1, hi - lo));
  let d = '', area = '', seg = [];
  const flush = () => { if(seg.length){ const s = seg.map(p => x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1)).join('L'); d += 'M' + s; area += `M${x(seg[0].t).toFixed(1)},${H - B}L${s}L${x(seg[seg.length - 1].t).toFixed(1)},${H - B}Z`; } seg = []; };
  const gap = (RANGES[range] || RANGES['24h']).gap;
  pts.forEach((p, i) => { if(i && p.t - pts[i - 1].t > gap) flush(); seg.push(p); }); flush();
  let grid = '';
  for(let i = 0; i <= 4; i++){ const v = lo + (hi - lo) * i / 4; grid += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 10}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${compact(Math.round(v))}</text>`; }
  const long = t1 - t0 > 36 * 36e5;
  const tf = (t) => long ? new Date(t).getDate() + ' ' + MONTHS[new Date(t).getMonth()] : hm(t);
  const xl = [t0, (t0 + t1) / 2, t1].map((t, i) => `<text class="ax" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="${['start','middle','end'][i]}">${tf(t)}</text>`).join('');
  const last = pts[pts.length - 1], uid = host.id || 'c';
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Players over time, last value ${fmt(last.v)}">
    <defs><linearGradient id="af-${uid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#d4a53c" stop-opacity=".16"/><stop offset="1" stop-color="#d4a53c" stop-opacity="0"/></linearGradient></defs>
    ${grid}${xl}<path d="${area}" fill="url(#af-${uid})"/><path class="line" d="${d}"/>
    <circle class="head" r="4.5" cx="${x(last.t).toFixed(1)}" cy="${y(last.v).toFixed(1)}"/>
    <line class="cur" y1="${T}" y2="${H - B}" x1="-10" x2="-10" visibility="hidden"/><circle class="pt" r="5" cx="-10" cy="-10" visibility="hidden"/>
  </svg><div class="chart-tip"></div>`;
  const svg = host.querySelector('svg'), cur = svg.querySelector('.cur'), dot = svg.querySelector('.pt'), tip = host.querySelector('.chart-tip');
  const when = (t) => range === 'all' ? dayText(t) : range === '30d' ? dayText(t) + ', ' + hm(t) : (long ? new Date(t).getDate() + ' ' + MONTHS[new Date(t).getMonth()] + ', ' : '') + hm(t);
  const show = (cx0) => {
    const r = svg.getBoundingClientRect(), px = (cx0 - r.left) * (W / r.width), t = t0 + (px - L) / (W - L - R) * (t1 - t0);
    let best = pts[0]; for(const p of pts) if(Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    const cx = x(best.t), cy = y(best.v);
    cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); cur.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
    tip.innerHTML = best.pk != null ? `<b>${fmt(best.v)}</b> on average, peak <b>${fmt(best.pk)}</b>, ${when(best.t)}` : `<b>${fmt(best.v)}</b> playing, ${when(best.t)}`;
    tip.style.left = Math.min(r.width - 90, Math.max(90, cx / W * r.width)) + 'px'; tip.style.top = (cy / H * r.height) + 'px'; tip.style.opacity = 1;
  };
  svg.addEventListener('pointermove', e => show(e.clientX));
  svg.addEventListener('pointerdown', e => show(e.clientX));
  svg.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.style.opacity = 0; });
}
function rangeButtons(host, onPick){
  if(!host) return;
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]'); if(!b) return;
    host.querySelectorAll('[data-range]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    onPick(b.dataset.range);
  });
}
const trendHtml = (t) => {
  if(t == null) return '<span class="tr flat">new</span>';
  const p = Math.round(t * 100);
  return p === 0 ? '<span class="tr flat">0%</span>' : `<span class="tr ${p > 0 ? 'up' : 'down'}">${p > 0 ? '+' : ''}${p}%</span>`;
};

/* ---------- board ---------- */
async function board(){
  const st = { cat:param('cat') || 'all', sort:param('sort') || 'p', q:param('q') || '', range:'24h', data:null, hist:{}, live:new Map() };
  $('q').value = st.q; if($('sort').querySelector(`option[value="${st.sort}"]`)) $('sort').value = st.sort; else st.sort = 'p';
  const rowHtml = (g, i, cats) => `<a class="brow${g.own ? ' own' : ''}" href="/game/${g.id}/" data-id="${g.id}"><span class="rk">${i}</span>`
    + `<span class="nm">${icon(g.i, g.n, 44, 'ic')}<span class="tx"><b>${esc(g.n)}</b><small>${esc(g.c || 'Unknown creator')}</small></span></span>`
    + `<span class="ct"><span class="cat c-${g.k}">${esc(cats[g.k] || g.k)}</span></span><span class="pl"><b>${fmt(g.p)}</b><small>playing</small></span>`
    + `<span class="td">${trendHtml(g.t1)}</span><span class="rt">${g.r != null ? Math.round(g.r * 100) + '%' : '-'}</span><span class="vs">${compact(g.v)}</span></a>`;
  const keyOf = { p:g => g.p, t1:g => g.t1 == null ? -1e9 : g.t1, r:g => g.r == null ? -1 : g.r, v:g => g.v, u:g => Date.parse(g.u) || 0, cr:g => Date.parse(g.cr) || 0 };
  function list(){
    const q = st.q.trim().toLowerCase();
    return st.data.games.filter(g => (st.cat === 'all' || g.k === st.cat) && (!q || (g.n + ' ' + g.c).toLowerCase().includes(q)))
      .sort((a, b) => keyOf[st.sort](b) - keyOf[st.sort](a) || b.p - a.p);
  }
  function renderRows(){
    const L = list(), cats = st.data.cats;
    const html = L.map((g, i) => rowHtml(g, i + 1, cats)).join('');
    const rows = $('rows'); if(rows.dataset.sig !== html){ rows.dataset.sig = html; rows.innerHTML = html; }
    $('empty').hidden = L.length > 0;
    $('shown').textContent = L.length + (L.length === 1 ? ' game' : ' games') + (st.cat === 'all' ? '' : ' in ' + (cats[st.cat] || st.cat));
  }
  function renderTiles(){
    const d = st.data, sum = (k) => d.games.filter(g => k === 'all' || g.k === k).reduce((a, g) => a + (g.p || 0), 0);
    document.querySelectorAll('.cat-tile').forEach(t => { t.setAttribute('aria-pressed', String(t.dataset.cat === st.cat)); t.querySelector('.v').textContent = fmt(sum(t.dataset.cat)); });
    const seg = ['all'].concat(d.order || Object.keys(d.cats)).map(k => `<button type="button" data-cat="${k}" aria-pressed="${k === st.cat}">${k === 'all' ? 'All' : esc(d.cats[k])}</button>`).join('');
    if($('catSeg').innerHTML !== seg) $('catSeg').innerHTML = seg;
    $('chartNow').textContent = fmt(sum(st.cat));
    $('chartTitle').textContent = st.cat === 'all' ? 'Players in vehicle games' : 'Players in ' + st.cat + ' games';
  }
  async function renderChart(){
    const key = '_' + st.cat;
    try{ if(!st.hist[key]) st.hist[key] = await saved('g/' + key + '.json'); }
    catch(e){ $('chart').innerHTML = '<div class="chart-empty">The history could not be loaded. Try again in a minute.</div>'; return; }
    lineChart($('chart'), series(st.hist[key], st.range), st.range);
    $('chartNote').textContent = (st.cat === 'all' ? 'All games on this board added together.' : 'All ' + st.cat + ' games on this board added together.')
      + ' Last saved ' + ago(st.data.at * 1000) + '.';
  }
  function syncUrl(){
    const u = new URLSearchParams(); if(st.cat !== 'all') u.set('cat', st.cat); if(st.sort !== 'p') u.set('sort', st.sort); if(st.q) u.set('q', st.q);
    history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : '') + location.hash);
  }
  const setCat = (k) => { st.cat = k; syncUrl(); renderTiles(); renderRows(); renderChart(); };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if(b){ setCat(b.dataset.cat); } });
  $('q').addEventListener('input', () => { st.q = $('q').value; syncUrl(); renderRows(); });
  $('sort').addEventListener('change', () => { st.sort = $('sort').value; syncUrl(); renderRows(); });
  rangeButtons($('range'), (r) => { st.range = r; renderChart(); });

  async function reload(){
    try{ const d = await saved('board.json'); for(const g of d.games){ const l = st.live.get(g.id); if(l && l.at > d.at * 1000) g.p = l.p; } st.data = d; }
    catch(e){ if(!st.data) { $('chart').innerHTML = '<div class="chart-empty">The list could not be loaded. Try again in a minute.</div>'; } return; }
    st.hist = {}; renderTiles(); renderRows(); renderChart();
  }
  /* live numbers for the games on screen, once a minute while the tab is open */
  async function live(){
    if(document.hidden || !st.data) return;
    const ids = list().slice(0, 50).map(g => g.id); if(!ids.length) return;
    try{
      const res = await rbx('games', '/v1/games?universeIds=' + ids.join(','));
      const now = Date.now();
      for(const x of res.data || []){ const g = st.data.games.find(g => g.id === x.id); if(g && Number.isFinite(x.playing)){ g.p = x.playing; st.live.set(g.id, { p:x.playing, at:now }); } }
      renderTiles(); renderRows();
    }catch(e){ /* the saved numbers stay on screen */ }
  }
  await reload();
  live();
  setInterval(live, 60000);
  setInterval(reload, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) live(); });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderChart, 150); });
}

/* ---------- one game ---------- */
async function game(){
  const id = +document.body.dataset.id;
  let h = null, me = null, range = '24h';
  $('share').addEventListener('click', () => copy(location.origin + location.pathname, 'Link copied'));
  document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => copy($(b.dataset.copy).textContent, 'Copied')));
  const draw = () => { if(h) lineChart($('chart'), series(h, range), range); };
  rangeButtons($('range'), (r) => { range = r; draw(); });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(draw, 150); });

  function heat(){
    const rows = (h.h || []).filter(b => b[0] * 36e5 > Date.now() - 28 * 864e5);
    if(rows.length < 72){ $('heat').innerHTML = '<div class="chart-empty">This needs about 3 days of saved numbers. Check back soon.</div>'; return; }
    const sum = Array.from({ length:7 }, () => Array(24).fill(0)), n = Array.from({ length:7 }, () => Array(24).fill(0));
    for(const [hr, v] of rows){ const d = new Date(hr * 36e5); const wd = (d.getDay() + 6) % 7; sum[wd][d.getHours()] += v; n[wd][d.getHours()]++; }
    const avg = sum.map((r, i) => r.map((s, j) => n[i][j] ? s / n[i][j] : null));
    const all = avg.flat().filter(v => v != null), max = Math.max(1, ...all), min = Math.min(...all);
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    let best = { v:-1 };
    let html = '<div class="heat-grid"><span></span>' + Array.from({ length:24 }, (_, i) => `<span class="h">${i % 6 === 0 ? String(i).padStart(2, '0') : ''}</span>`).join('');
    avg.forEach((r, i) => {
      html += `<span class="l">${days[i]}</span>` + r.map((v, j) => {
        if(v == null) return '<span class="c"></span>';
        if(v > best.v) best = { v, d:i, h:j };
        const a = .08 + .92 * (v - min) / Math.max(1, max - min);
        return `<span class="c" style="background:rgba(212,165,60,${a.toFixed(2)})" title="${days[i]} ${String(j).padStart(2, '0')}:00, about ${fmt(v)} players"></span>`;
      }).join('');
    });
    html += '</div>';
    if(best.v >= 0) html += `<p class="heat-best">Busiest: <b>${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][best.d]} around ${String(best.h).padStart(2, '0')}:00</b>, about ${fmt(best.v)} players.</p>`;
    $('heat').innerHTML = html;
  }
  function facts(){
    if(!me) return;
    $('fT1').innerHTML = trendHtml(me.t1); $('fT7').innerHTML = trendHtml(me.t7);
    $('fServers').textContent = me.m ? fmt(Math.ceil((me.p || 0) / me.m)) : '-';
  }
  try{
    const [hist, b] = await Promise.all([saved('g/' + id + '.json'), saved('board.json').catch(() => null)]);
    h = hist; me = b && b.games.find(g => g.id === id);
    draw(); heat(); facts();
    if(b) $('chartSub').textContent = 'Saved about every 10 minutes. Last saved ' + ago(b.at * 1000) + '.';
  }catch(e){ $('chart').innerHTML = '<div class="chart-empty">The history could not be loaded. Try again in a minute.</div>'; }

  async function live(){
    if(document.hidden) return;
    try{
      const res = await rbx('games', '/v1/games?universeIds=' + id);
      const x = (res.data || [])[0]; if(!x) return;
      $('sNow').textContent = fmt(x.playing);
      $('sNowSub').textContent = 'Live from Roblox, ' + hm(Date.now());
      if(me){ me.p = x.playing; me.m = x.maxPlayers || me.m; facts(); }
      if(x.updated) $('fUpd').textContent = ago(Date.parse(x.updated));
    }catch(e){ $('sNowSub').textContent = 'Saved number, live data is not reachable right now'; }
  }
  live(); setInterval(live, 30000);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) live(); });
}

/* ---------- lookup ---------- */
async function lookup(){
  const out = $('out'), form = $('form');
  let liveT = null, tracked = null;
  const msg = (t) => { out.innerHTML = `<div class="lk-msg">${t}</div>`; };
  saved('board.json').then(b => { tracked = new Map(b.games.map(g => [g.id, g])); }).catch(() => { tracked = new Map(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault(); const q = $('q').value.trim(); if(!q) return;
    history.pushState(null, '', '/lookup/?q=' + encodeURIComponent(q)); run();
  });
  addEventListener('popstate', run);

  async function universeFromPlace(pid){
    try{ const r = await rbx('apis', '/universes/v1/places/' + pid + '/universe'); return r && r.universeId ? r.universeId : null; }catch(e){ return null; }
  }
  async function run(){
    clearInterval(liveT);
    const u = param('u'), q = param('q') || '';
    $('q').value = q;
    if(u && /^\d+$/.test(u)) return show(+u);
    if(!q.trim()){ out.innerHTML = ''; return; }
    const link = q.match(/roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i) || q.match(/[?&]placeId=(\d+)/i);
    if(link || /^\d{3,}$/.test(q.trim())){
      const num = link ? link[1] : q.trim();
      msg('Looking it up');
      const uni = await universeFromPlace(num);
      if(uni) return show(uni);
      if(!link) return show(+num);
      return msg('Roblox does not know that game link. Check that it is the link of a game page.');
    }
    return search(q.trim());
  }
  async function search(q){
    msg('Searching Roblox');
    let res;
    try{ res = await rbx('apis', '/search-api/omni-search?' + new URLSearchParams({ searchQuery:q, pageToken:'', sessionId:'lookup' + Math.floor(Date.now() / 36e5), pageType:'all' })); }
    catch(e){ return msg('Roblox search is not reachable right now. Paste the game link instead.'); }
    const found = [];
    for(const grp of res.searchResults || []) if(grp.contentGroupType === 'Game') for(const c of grp.contents || []) if(c.universeId && !c.isSponsored && !found.some(f => f.universeId === c.universeId)) found.push(c);
    if(!found.length) return msg('No games found with that name.');
    const list = found.slice(0, 12), icons = {};
    try{ const t = await rbx('thumbs', '/v1/games/icons?universeIds=' + list.map(c => c.universeId).join(',') + '&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false'); for(const x of t.data || []) if(x.state === 'Completed') icons[x.targetId] = x.imageUrl; }catch(e){}
    out.innerHTML = `<div class="glass lk-card"><h2 class="h3">Roblox search results for &ldquo;${esc(q)}&rdquo;</h2><div class="lk-list">` + list.map(c => {
      const n = cleanName(c.name);
      return `<button class="lk-item" type="button" data-u="${c.universeId}">${icon(icons[c.universeId], n, 44)}<span><b>${esc(n)}</b><small>${tracked && tracked.has(c.universeId) ? 'On our vehicle games board' : 'Roblox game'}</small></span><span class="pl"><b>${fmt(c.playerCount)}</b><small>playing</small></span></button>`;
    }).join('') + '</div></div>';
    out.querySelectorAll('[data-u]').forEach(b => b.addEventListener('click', () => { history.pushState(null, '', '/lookup/?u=' + b.dataset.u); run(); }));
  }
  async function show(uni){
    msg('Loading the game');
    let g;
    try{ const r = await rbx('games', '/v1/games?universeIds=' + uni); g = (r.data || [])[0]; }
    catch(e){ return msg('Roblox is not reachable right now. Try again in a minute.'); }
    if(!g) return msg('No game found with that ID.');
    const [votes, ic] = await Promise.all([
      rbx('games', '/v1/games/' + uni + '/votes').catch(() => null),
      rbx('thumbs', '/v1/games/icons?universeIds=' + uni + '&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false').then(t => ((t.data || [])[0] || {}).imageUrl).catch(() => null)
    ]);
    const n = cleanName(g.name), up = votes && votes.upVotes || 0, dn = votes && votes.downVotes || 0;
    while(tracked === null) await new Promise(r => setTimeout(r, 100));
    const onBoard = tracked.get(g.id);
    out.innerHTML = `<div class="glass lk-card">
      <div class="lk-top">${icon(ic, n, 84)}<div style="flex:1;min-width:200px"><h2>${esc(n)}</h2><div class="by">by ${esc(String((g.creator || {}).name || 'Unknown creator').replace(EMOJI, ''))}${g.genre_l1 || g.genre ? '<span class="mi">' + esc(g.genre_l1 || g.genre) + '</span>' : ''}</div></div>
        <a class="btn hot sm" href="https://www.roblox.com/games/${g.rootPlaceId}" target="_blank" rel="noopener">Play on Roblox</a></div>
      <div class="stat-grid">
        <div class="glass st"><div class="k"><i class="dot"></i>Playing now</div><div class="v g num" id="lkNow">${fmt(g.playing)}</div><div class="s" id="lkSub">Live from Roblox, ${hm(Date.now())}</div></div>
        <div class="glass st"><div class="k">Visits</div><div class="v" title="${fmt(g.visits)}">${compact(g.visits)}</div></div>
        <div class="glass st"><div class="k">Favourites</div><div class="v" title="${fmt(g.favoritedCount)}">${compact(g.favoritedCount)}</div></div>
        <div class="glass st"><div class="k">Rating</div><div class="v">${up + dn ? Math.round(up / (up + dn) * 100) + '%' : '-'}</div><div class="s">${up + dn ? fmt(up) + ' up, ' + fmt(dn) + ' down' : 'No votes found'}</div></div>
        <div class="glass st"><div class="k">Last updated</div><div class="v" style="font-size:18px">${g.updated ? ago(Date.parse(g.updated)) : '-'}</div></div>
        <div class="glass st"><div class="k">Server size</div><div class="v">${g.maxPlayers || '-'}</div><div class="s">Released ${g.created ? dayText(Date.parse(g.created)) : '-'}</div></div>
        <div class="glass st"><div class="k">Universe ID</div><div class="v" style="font-size:18px">${g.id}</div><div class="s">Place ID ${g.rootPlaceId}</div></div>
      </div>
      <div class="lk-note">${onBoard ? `We save this game&rsquo;s numbers. <a href="/game/${g.id}/">Open its page</a> for player history, busiest hours and a live badge.`
        : 'We only keep history for vehicle games. Scooter, bike, motorbike and car games with 20 or more players join the <a href="/vehicle-games/">vehicle games board</a> on their own within a few hours.'}</div>
    </div>`;
    liveT = setInterval(async () => {
      if(document.hidden) return;
      try{ const r = await rbx('games', '/v1/games?universeIds=' + uni); const x = (r.data || [])[0]; if(x && $('lkNow')){ $('lkNow').textContent = fmt(x.playing); $('lkSub').textContent = 'Live from Roblox, ' + hm(Date.now()); } }catch(e){}
    }, 30000);
  }
  run();
}

const page = document.body.dataset.page;
if(page === 'board') board();
else if(page === 'game') game();
else if(page === 'lookup') lookup();
})();
