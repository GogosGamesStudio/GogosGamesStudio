#!/usr/bin/env python3
"""Builds the public site from the repo files and the saved numbers.

Run:  python3 tools/build.py <repo folder> <store folder> <output folder>
Output: the homepage and static files, /vehicle-games/, /game/<id>/, /lookup/, /badge/<id>.svg,
/data/*.json for the pages' scripts, sitemap.xml and 404.html.
"""
import hashlib, html, json, os, re, shutil, sys, time

STATIC = ['index.html', 'CNAME', 'robots.txt', 'googlec459b890c8eb9618.html']
SITE = 'https://gogosgames.com'


def load(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def wjson(path, data):
    write(path, json.dumps(data, separators=(',', ':'), ensure_ascii=False))


e = lambda s: html.escape(str(s if s is not None else ''), quote=True)

EMOJI = re.compile('[\U0001F000-\U0001FAFF\U0001F1E6-\U0001F1FF☀-➿⬀-⯿←-⇿⌀-⏿'
                   '■-◿️‍⃣〰〽㊗㊙™®©✅❌]')


def clean_name(name):
    """Roblox titles carry emoji and [UPDATE] tags. The board shows the plain name."""
    raw = EMOJI.sub('', str(name or ''))
    s = re.sub(r'[\[\(\{][^\]\)\}]{0,40}[\]\)\}]', ' ', raw)
    s = re.sub(r'\s+', ' ', s).strip(' -|:~,.;!')
    if len(re.sub(r'[^\w]', '', s)) < 2:
        s = re.sub(r'[\[\]\(\)\{\}]', ' ', raw)
        s = re.sub(r'\s+', ' ', s).strip(' -|:~,.;')
    return s or 'Untitled game'


def slug_words(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:60] or 'game'


def fmt(n):
    try:
        return '{:,}'.format(int(round(n)))
    except (TypeError, ValueError):
        return '-'


def compact(n):
    if n is None:
        return '-'
    a = abs(n)
    f = lambda v, u: ('%.1f' % v).rstrip('0').rstrip('.') + u
    if a >= 1e9:
        return f(n / 1e9, 'B')
    if a >= 1e6:
        return f(n / 1e6, 'M')
    if a >= 1e4:
        return f(n / 1e3, 'K')
    return fmt(n)


def mean(xs):
    return sum(xs) / len(xs) if xs else None


def trend(points, now, span):
    """Average of the last `span` seconds against the span before it. None until both have data."""
    cur = [v for t, v in points if t >= now - span]
    prev = [(t, v) for t, v in points if now - 2 * span <= t < now - span]
    if len(cur) < 4 or len(prev) < 4 or prev[0][0] > now - 1.5 * span:
        return None
    a, b = mean(cur), mean([v for _, v in prev])
    if not b or b < 5:
        return None
    return round((a - b) / b, 4)


def day_text(ts):
    return time.strftime('%d %b %Y', time.gmtime(ts)).lstrip('0') if ts else '-'


def iso_day(s):
    m = re.match(r'(\d{4})-(\d\d)-(\d\d)', s or '')
    if not m:
        return '-'
    months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
    return '%d %s %s' % (int(m.group(3)), months[int(m.group(2)) - 1], m.group(1))


def badge_svg(label, value):
    w = lambda s: int(sum(7.2 if c.isdigit() else 3.9 if c == ' ' else 4.2 if c in ',.' else 6.9 for c in s) + 14)
    lw, vw = w(label), w(value)
    tw = lw + vw
    t = e(label + ': ' + value)
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="20" role="img" aria-label="%s"><title>%s</title>'
            '<linearGradient id="s" x2="0" y2="100%%"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-opacity=".12"/></linearGradient>'
            '<clipPath id="r"><rect width="%d" height="20" rx="4" fill="#fff"/></clipPath><g clip-path="url(#r)">'
            '<rect width="%d" height="20" fill="#1c1b2b"/><rect x="%d" width="%d" height="20" fill="#16a864"/><rect width="%d" height="20" fill="url(#s)"/></g>'
            '<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">'
            '<text x="%.1f" y="14">%s</text><text x="%.1f" y="14" font-weight="bold">%s</text></g></svg>'
            % (tw, t, t, tw, lw, lw, vw, tw, lw / 2, e(label), lw + vw / 2, e(value)))


NAV = '''<header class="nav stuck" id="nav"><div class="wrap"><div class="nav-in">
<a class="logo" href="/" aria-label="Gogos Games home"><span class="logo-mark" aria-hidden="true">G</span><span class="logo-txt">Gogos Games</span></a>
<nav class="nav-links" aria-label="Pages"><a href="/#games">Our games</a><a href="/vehicle-games/"%s>Vehicle games</a><a href="/lookup/"%s>Look up a game</a><a href="/#community">Community</a></nav>
<div class="nav-right"><a class="btn sm" href="/lookup/" aria-label="Look up a game"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4" stroke-linecap="round"/></svg><span class="lbl">Look up</span></a>
<a class="btn discord sm" href="https://discord.gg/gogosgames" target="_blank" rel="noopener">Discord</a></div>
</div></div></header>'''
FOOT = '''<footer><div class="wrap foot-in">
<span>&copy; %s Gogos Games Studios. Numbers from Roblox&rsquo;s public game pages. Not affiliated with Roblox Corporation.</span>
<nav aria-label="Elsewhere"><a href="/">Home</a><a href="/vehicle-games/">Vehicle games</a><a href="/lookup/">Look up a game</a><a href="https://discord.gg/gogosgames" target="_blank" rel="noopener">Discord</a></nav>
</div></footer>'''
HEAD = '''<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#0e1013">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="preconnect" href="https://tr.rbxcdn.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/stats.css?v={{V}}">
<link rel="stylesheet" href="/assets/theme.css?v={{V}}">'''
BG = '<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div><div class="gridlines" aria-hidden="true"></div>'


def fill(tpl, values):
    for k, v in values.items():
        tpl = tpl.replace('{{%s}}' % k, str(v))
    left = re.findall(r'\{\{[A-Z_0-9]+\}\}', tpl)
    if left:
        raise SystemExit('template value missing: %s' % ', '.join(sorted(set(left))))
    return tpl


def icon_html(g, size, cls='ic'):
    if g.get('i'):
        return '<img class="%s" src="%s" alt="" width="%d" height="%d" loading="lazy">' % (cls, e(g['i']), size, size)
    letters = ''.join(w[0] for w in re.sub(r'[^\w ]', '', g['n']).split()[:2]).upper() or 'G'
    return '<span class="%s ph" style="width:%dpx;height:%dpx">%s</span>' % (cls, size, size, e(letters))


def trend_html(t):
    if t is None:
        return '<span class="tr flat">new</span>'
    p = round(t * 100)
    if p == 0:
        return '<span class="tr flat">0%</span>'
    return '<span class="tr %s">%s%d%%</span>' % ('up' if p > 0 else 'down', '+' if p > 0 else '', p)


def row_html(g, rank, cats):
    rating = '%d%%' % round(g['r'] * 100) if g.get('r') is not None else '-'
    return ('<a class="brow%s" href="/game/%d/" data-id="%d"><span class="rk">%d</span>'
            '<span class="nm">%s<span class="tx"><b>%s</b><small>%s</small></span></span>'
            '<span class="ct"><span class="cat c-%s">%s</span></span><span class="pl"><b>%s</b><small>playing</small></span>'
            '<span class="td">%s</span><span class="rt">%s</span><span class="vs">%s</span></a>'
            % (' own' if g.get('own') else '', g['id'], g['id'], rank, icon_html(g, 44), e(g['n']), e(g['c'] or 'Unknown creator'), g['k'], e(cats[g['k']]),
               fmt(g['p']), trend_html(g.get('t1')), rating, compact(g['v'])))


def main():
    src, store, out = sys.argv[1:4]
    now = int(time.time())
    cfg = load(os.path.join(src, 'tools', 'config.json'), {})
    cats = {k: v['label'] for k, v in cfg['categories'].items()}
    own = set(cfg.get('own', []))
    games = load(os.path.join(store, 'games.json'), {})
    events = load(os.path.join(store, 'events.json'), [])
    meta = load(os.path.join(store, 'meta.json'), {})
    if os.path.isdir(out):
        shutil.rmtree(out)
    os.makedirs(out)

    # static files
    for f in STATIC:
        if os.path.exists(os.path.join(src, f)):
            shutil.copy(os.path.join(src, f), os.path.join(out, f))
    shutil.copytree(os.path.join(src, 'assets'), os.path.join(out, 'assets'))
    ver = hashlib.sha1(b''.join(open(os.path.join(src, 'assets', f), 'rb').read() for f in sorted(os.listdir(os.path.join(src, 'assets'))))).hexdigest()[:8]
    head = HEAD.replace('{{V}}', ver)
    home = os.path.join(out, 'index.html')
    if os.path.exists(home):
        s = open(home, encoding='utf-8').read().replace('/assets/theme.css?v=dev', '/assets/theme.css?v=' + ver)
        open(home, 'w', encoding='utf-8', newline='\n').write(s)
    year = time.strftime('%Y', time.gmtime(now))
    tpl = lambda name: open(os.path.join(src, 'pages', name), encoding='utf-8').read()
    common = lambda active: {'HEAD': head, 'BG': BG, 'V': ver, 'FOOT': FOOT % year,
                             'NAV': NAV % (' class="cur"' if active == 'board' else '', ' class="cur"' if active == 'lookup' else '')}

    # every game: numbers for the board and its own history file
    board, hists = [], {}
    for sid, g in games.items():
        h = load(os.path.join(store, 'hist', sid + '.json'), {})
        r = h.get('r') or []
        if not r:
            continue
        hists[sid] = h
        hourly = [(b[0] * 3600, b[1] / b[2]) for b in h.get('h', []) if b[2]]
        up, down = g.get('up', 0), g.get('down', 0)
        last24 = [v for t, v in r if t >= now - 86400]
        board.append({
            'id': g['id'], 'n': clean_name(g.get('name')), 'c': re.sub(r'\s+', ' ', EMOJI.sub('', g.get('creator', ''))).strip(), 'k': g.get('cat', 'car'),
            'p': g.get('playing', 0), 'pk': max(last24) if last24 else g.get('playing', 0),
            't1': trend(r, now, 86400), 't7': trend(hourly, now, 7 * 86400),
            'r': round(up / (up + down), 4) if up + down >= 20 else None, 'up': up, 'dn': down,
            'v': g.get('visits', 0), 'f': g.get('favs', 0), 'u': g.get('updated'), 'cr': g.get('created'),
            'm': g.get('max', 0), 'i': g.get('icon'), 'th': g.get('thumb'), 'pl': g.get('place'),
            'fs': g.get('firstSeen', now), 'pa': g.get('peak', 0), 'pat': g.get('peakAt', 0),
            'own': g['id'] in own,
        })
    board.sort(key=lambda x: -x['p'])
    by_cat = {}
    for i, g in enumerate(board):
        g['ra'] = i + 1
        lst = by_cat.setdefault(g['k'], [])
        lst.append(g)
        g['rc'] = len(lst)
    totals = {k: sum(g['p'] for g in by_cat.get(k, [])) for k in cats}
    totals['all'] = sum(totals.values())
    stamp = meta.get('lastRun', now)
    public = [{k: v for k, v in g.items() if k not in ('th',)} for g in board]
    wjson(os.path.join(out, 'data', 'board.json'), {'at': stamp, 'cats': cats, 'order': cfg.get('order'), 'totals': totals, 'games': public})

    for sid, h in hists.items():
        wjson(os.path.join(out, 'data', 'g', sid + '.json'), {
            'r': h.get('r', []),
            'h': [[b[0], round(b[1] / b[2]), b[3]] for b in h.get('h', []) if b[2]],
            'd': [[b[0], round(b[1] / b[2]), b[3]] + b[4:8] for b in h.get('d', []) if b[2]]})
    for k in ['all'] + list(cats):
        h = load(os.path.join(store, 'hist', '_' + k + '.json'), {})
        wjson(os.path.join(out, 'data', 'g', '_' + k + '.json'), {
            'r': h.get('r', []), 'h': [[b[0], round(b[1] / b[2]), b[3]] for b in h.get('h', []) if b[2]], 'd': []})

    names = {str(g['id']): g for g in board}
    ev = []
    for x in sorted(events, key=lambda e: e['t'], reverse=True):
        g = names.get(str(x['id']))
        if g:
            ev.append({'t': x['t'], 'id': x['id'], 'type': x['type'], 'v': x.get('v', 0), 'n': g['n'], 'i': g.get('i'), 'k': g['k']})
        if len(ev) >= 40:
            break
    wjson(os.path.join(out, 'data', 'events.json'), ev)

    # badges
    for g in board:
        write(os.path.join(out, 'badge', '%d.svg' % g['id']), badge_svg('playing now', fmt(g['p'])))

    # the board page
    tiles = ''.join('<button class="cat-tile glass" type="button" data-cat="%s"><span class="k">%s</span><b class="v">%s</b><small>%d games</small></button>'
                    % (k, e(lbl), fmt(totals[k]), len(board) if k == 'all' else len(by_cat.get(k, []))) for k, lbl in [('all', 'All vehicle games')] + [(k, cats[k]) for k in cfg['order']])
    evh = ''.join(event_html(x, now) for x in ev[:12]) or '<p class="muted">Nothing yet. Updates and new records show up here as they happen.</p>'
    desc = ('%s people are playing vehicle games on Roblox right now. See every scooter, bike, motorbike and car game ranked by live players, with history and ratings.'
            % fmt(totals['all']))
    write(os.path.join(out, 'vehicle-games', 'index.html'), fill(tpl('board.html'), dict(common('board'), **{
        'DESC': e(desc), 'TILES': tiles, 'ROWS': ''.join(row_html(g, i + 1, cats) for i, g in enumerate(board)),
        'COUNT': len(board), 'EVENTS': evh, 'UPDATED': time.strftime('%d %b %Y, %H:%M UTC', time.gmtime(stamp))})))

    # one page per game
    gt = tpl('game.html')
    for g in board:
        same = [x for x in by_cat[g['k']] if x['id'] != g['id']][:6]
        sim = ''.join('<a class="sim glass" href="/game/%d/">%s<span><b>%s</b><small>%s playing</small></span></a>' % (x['id'], icon_html(x, 48), e(x['n']), fmt(x['p'])) for x in same)
        rating = '%d%%' % round(g['r'] * 100) if g.get('r') is not None else '-'
        about = re.sub(r'[ \t]+', ' ', EMOJI.sub('', games[str(g['id'])].get('desc', ''))).strip()
        name = g['n']
        desc = '%s has %s players right now. Live player count, peak players, visits, rating and player history for the Roblox game by %s.' % (name, fmt(g['p']), g['c'] or 'its creator')
        write(os.path.join(out, 'game', str(g['id']), 'index.html'), fill(gt, dict(common('game'), **{
            'ID': g['id'], 'NAME': e(name), 'DESC': e(desc), 'CREATOR': e(g['c'] or 'Unknown creator'), 'CAT': g['k'], 'CATLABEL': e(cats[g['k']]),
            'ICON': icon_html(g, 96, 'gh-ic'), 'THUMB': e(g.get('th') or g.get('i') or ''), 'OGIMG': e(g.get('th') or g.get('i') or ''),
            'PLACE': g.get('pl') or '', 'PLAYING': fmt(g['p']), 'PEAK24': fmt(g['pk']), 'PEAKALL': fmt(g['pa']), 'PEAKAT': day_text(g['pat']),
            'VISITS': compact(g['v']), 'VISITSFULL': fmt(g['v']), 'FAVS': compact(g['f']), 'FAVSFULL': fmt(g['f']), 'RATING': rating,
            'VOTES': '%s up, %s down' % (fmt(g['up']), fmt(g['dn'])), 'UPDATED': iso_day(g['u']), 'CREATED': iso_day(g['cr']),
            'MAX': g['m'] or '-', 'RANKALL': g['ra'], 'RANKCAT': g['rc'], 'TOTAL': len(board), 'CATCOUNT': len(by_cat[g['k']]),
            'TRACKED': day_text(g['fs']), 'SIMILAR': sim or '<p class="muted">No other games in this group yet.</p>',
            'ABOUT': e(about) if about else 'The creator has not written a description.',
            'URL': '%s/game/%d/' % (SITE, g['id']), 'SLUG': slug_words(name), 'OWN': 'true' if g['own'] else 'false'})))

    write(os.path.join(out, 'lookup', 'index.html'), fill(tpl('lookup.html'), common('lookup')))
    write(os.path.join(out, '404.html'), fill(tpl('404.html'), common('')))

    urls = [SITE + '/', SITE + '/vehicle-games/', SITE + '/lookup/'] + ['%s/game/%d/' % (SITE, g['id']) for g in board]
    lastmod = time.strftime('%Y-%m-%d', time.gmtime(now))
    write(os.path.join(out, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join('  <url><loc>%s</loc><lastmod>%s</lastmod></url>\n' % (u, lastmod) for u in urls) + '</urlset>\n')
    print('Built %d game pages, %d players on the board, version %s' % (len(board), totals['all'], ver))


def event_html(x, now):
    s = now - x['t']
    when = 'just now' if s < 120 else '%d min ago' % (s // 60) if s < 3600 else '%d h ago' % (s // 3600) if s < 86400 else '%d days ago' % (s // 86400)
    what = {'update': 'was updated', 'record': 'hit a new record: %s playing' % fmt(x['v']), 'new': 'joined the board'}.get(x['type'], '')
    ic = '<img src="%s" alt="" width="36" height="36" loading="lazy">' % e(x['i']) if x.get('i') else '<span class="ph" style="width:36px;height:36px"></span>'
    return '<a class="ev" href="/game/%d/">%s<span><b>%s</b> %s<small>%s</small></span></a>' % (x['id'], ic, e(x['n']), what, when)


if __name__ == '__main__':
    main()
