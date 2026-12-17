#!/usr/bin/env python3
"""Collects player numbers for vehicle games on Roblox and keeps their history.

Run:  python3 tools/collect.py <store folder>
It only reads Roblox's public web pages for games (no keys, no accounts).
The store folder is the database: games.json, meta.json, events.json and hist/<id>.json.
Nothing is ever written half way: each file is written to a temp file and then swapped in.
"""
import json, os, queue, re, socket, sys, threading, time, urllib.request, urllib.error, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
UA = 'Mozilla/5.0 (compatible; stats-collector/1.0)'
HOSTS = {
    'games':  ['https://games.roblox.com', 'https://games.roproxy.com'],
    'thumbs': ['https://thumbnails.roblox.com', 'https://thumbnails.roproxy.com'],
    'apis':   ['https://apis.roblox.com', 'https://apis.roproxy.com'],
}
KEEP_RECENT = 7 * 86400 + 3600      # raw points: 7 days
KEEP_HOURLY = 45 * 86400            # hourly buckets: 45 days
MIN_GAP = 240                       # two runs closer than 4 minutes: the second one only refreshes meta
stats = {'requests': 0, 'errors': 0, 'fallbacks': 0}
START = time.time()
REQ_TIMEOUT = 12                    # seconds per request
RUN_BUDGET = 330                    # stop asking Roblox after 5.5 minutes, so a run never piles onto the next one
DISCOVER_BUDGET = 150               # time allowed for looking for new games
notes = [0]


def note(msg):
    # a short line for every slow or failed request, at most 40 per run
    notes[0] += 1
    if notes[0] <= 40:
        log('  ' + msg)


def log(*a):
    print(*a, flush=True)


socket.setdefaulttimeout(REQ_TIMEOUT)
_addrinfo = socket.getaddrinfo


def _ipv4_first(*a, **k):
    # some cloud machines can't reach IPv6 addresses, so try IPv4 ones first
    return sorted(_addrinfo(*a, **k), key=lambda r: r[0] != socket.AF_INET)


socket.getaddrinfo = _ipv4_first


def fetch(url):
    # A hard limit for the whole request: some servers accept the connection and then never answer.
    box = queue.Queue(maxsize=1)

    def work():
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=REQ_TIMEOUT) as r:
                box.put(('ok', r.read()))
        except Exception as e:
            box.put(('err', e))
    threading.Thread(target=work, daemon=True).start()
    try:
        kind, val = box.get(timeout=REQ_TIMEOUT + 3)
    except queue.Empty:
        raise TimeoutError('no answer in %ds' % (REQ_TIMEOUT + 3))
    if kind == 'err':
        raise val
    return val


prefer = {}                         # which address answered last, per host group


def get(host, path, tries=3):
    """Asks Roblox, then the backup proxy. "Too many requests" or a server error moves on to the
    other address at once; the one that answered is tried first for the rest of the run."""
    bases = HOSTS[host]
    first = prefer.get(host, 0)
    order = [(first + i) % len(bases) for i in range(len(bases))]
    dead, last = set(), None
    for rnd in range(tries):
        for n in order:
            if n in dead:
                continue
            if time.time() - START > RUN_BUDGET:
                stats['errors'] += 1
                raise RuntimeError('%s: time budget used' % host)
            base = bases[n]
            site = base.split('//')[1].split('.')[1]
            stats['requests'] += 1
            t0 = time.time()
            try:
                data = json.loads(fetch(base + path).decode('utf-8'))
                if n:
                    stats['fallbacks'] += 1
                prefer[host] = n
                if time.time() - t0 > 6:
                    note('%s %s took %.0fs' % (site, host, time.time() - t0))
                return data
            except urllib.error.HTTPError as e:
                last = 'HTTP %s' % e.code
                note('%s %s answered %s' % (site, host, e.code))
                if e.code != 429 and e.code < 500:
                    dead.add(n)         # this address refuses the request, don't ask it again
            except Exception as e:      # network trouble
                last = repr(e)[:120]
                note('%s %s failed after %.0fs: %s' % (site, host, time.time() - t0, last[:60]))
        if len(dead) == len(bases):
            break
        if rnd < tries - 1:
            time.sleep(2 + rnd * 3)
    stats['errors'] += 1
    raise RuntimeError('%s %s: %s' % (host, path[:90], last))


def load(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, path)


def norm(s):
    return ' ' + re.sub(r'[^a-z0-9]+', ' ', str(s or '').lower()).strip() + ' '


def has_word(text, words):
    t = norm(text)
    return any(norm(w) in t for w in words)


def classify(cfg, name):
    for key in cfg['order']:
        if has_word(name, cfg['categories'][key]['words']):
            return key
    return None


def desc_cat(cfg, desc, qcat):
    """Category from the Roblox description: two different vehicle words, or one word of the search that found it."""
    t = norm(desc)
    best, score = None, 0
    for key in cfg['order']:
        n = sum(1 for w in set(cfg['categories'][key]['words']) if norm(w) in t)
        if key == qcat and n >= 1 and score < 2:
            best, score = key, max(n, 2)
        elif n >= 2 and n > score:
            best, score = key, n
    return best


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def iso_ts(s):
    """Roblox time string -> unix seconds (0 if unknown)."""
    if not s:
        return 0
    m = re.match(r'(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)', s)
    if not m:
        return 0
    import calendar
    return calendar.timegm(tuple(int(x) for x in m.groups()) + (0, 0, 0))


# ---------------------------------------------------------------- discovery
def discover(cfg, games, now, first_run, events, meta):
    """Searches Roblox for vehicle games. Returns True when every search ran.
    If time runs out, the next run carries on from where this one stopped."""
    found = {}
    until = time.time() + DISCOVER_BUDGET
    every = [(key, q) for key in cfg['order'] for q in cfg['categories'][key]['queries']]
    start = meta.get('discoverPos', 0) % len(every)
    todo = every[start:] + every[:start]
    done = fails = 0
    for key, q in todo:
        if time.time() > until:
            log('  discovery paused after %ds: %d of %d searches done, the rest runs next time' % (DISCOVER_BUDGET, done, len(todo)))
            break
        token, t0, before = '', time.time(), len(found)
        for page in range(1, 4):
            path = '/search-api/omni-search?' + urllib.parse.urlencode(
                {'searchQuery': q, 'pageToken': token, 'sessionId': 'stats%d' % (now // 3600), 'pageType': 'all'})
            try:
                res = get('apis', path)
            except RuntimeError as e:
                log('  search failed:', e)
                fails += 1
                break
            for grp in res.get('searchResults') or []:
                if grp.get('contentGroupType') != 'Game':
                    continue
                for c in grp.get('contents') or []:
                    uid = c.get('universeId')
                    if not uid or c.get('isSponsored'):
                        continue
                    old = found.get(uid)
                    if not old or page < old['page']:
                        found[uid] = {'name': c.get('name') or '', 'playing': c.get('playerCount') or 0, 'page': page, 'qcat': key}
            token = res.get('nextPageToken') or ''
            time.sleep(0.4)
            if not token or time.time() > until:
                break
        if fails:
            log('  search is not answering, the rest is tried next run')
            break
        done += 1
        log('  "%s": %d new candidates in %.0fs' % (q, len(found) - before, time.time() - t0))
    meta['discoverPos'] = (start + done) % len(every)
    added = 0
    excl = set(int(x) for x in cfg.get('excludeIds', []))
    for uid, c in found.items():
        sid = str(uid)
        if sid in games or uid in excl:
            continue
        if c['playing'] < cfg['minPlayersToAdd'] or has_word(c['name'], cfg.get('excludeWords', [])):
            continue
        cat = classify(cfg, c['name']) or (c['qcat'] if c['page'] <= 2 else None)
        if not cat:
            continue
        games[sid] = {'id': uid, 'cat': cat, 'qcat': c['qcat'], 'name': c['name'], 'firstSeen': now, 'lastActive': now, 'peak': 0, 'peakAt': 0}
        added += 1
        if not first_run:
            events.append({'t': now, 'id': uid, 'type': 'new', 'v': c['playing']})
    log('  discovery: %d candidates, %d added' % (len(found), added))
    return done == len(todo)


# ---------------------------------------------------------------- history
def add_point(h, now, playing, g):
    r = h.setdefault('r', [])
    r.append([now, playing])
    while r and r[0][0] < now - KEEP_RECENT:
        r.pop(0)
    hr = now // 3600
    hb = h.setdefault('h', [])
    if hb and hb[-1][0] == hr:
        b = hb[-1]; b[1] += playing; b[2] += 1; b[3] = max(b[3], playing)
    else:
        hb.append([hr, playing, 1, playing])
    while hb and hb[0][0] < (now - KEEP_HOURLY) // 3600:
        hb.pop(0)
    dy = now // 86400
    db = h.setdefault('d', [])
    extra = [g.get('visits', 0), g.get('favs', 0), g.get('up', 0), g.get('down', 0)]
    if db and db[-1][0] == dy:
        b = db[-1]; b[1] += playing; b[2] += 1; b[3] = max(b[3], playing); b[4:8] = extra
    else:
        db.append([dy, playing, 1, playing] + extra)


def main():
    if len(sys.argv) < 2:
        sys.exit('usage: collect.py <store folder>')
    store = sys.argv[1]
    cfg = load(os.path.join(HERE, 'config.json'), None)
    if not cfg:
        sys.exit('tools/config.json is missing or broken')
    now = int(time.time())
    meta = load(os.path.join(store, 'meta.json'), {})
    games = load(os.path.join(store, 'games.json'), {})
    events = load(os.path.join(store, 'events.json'), [])
    first_run = not games
    out = {'changed': 'false', 'backup': 'false'}

    if meta.get('lastRun') and now - meta['lastRun'] < MIN_GAP:
        log('Last run was %ds ago, nothing to do.' % (now - meta['lastRun']))
        return finish(out)

    # 1. find games
    for inc in cfg.get('include', []):
        sid = str(inc['id'])
        if sid not in games:
            games[sid] = {'id': inc['id'], 'cat': inc['cat'], 'name': '', 'firstSeen': now, 'lastActive': now, 'peak': 0, 'peakAt': 0}
        games[sid]['cat'] = inc['cat']
    if first_run or now - meta.get('lastDiscover', 0) >= cfg['discoverEveryHours'] * 3600:
        log('Looking for vehicle games')
        if discover(cfg, games, now, not meta.get('lastDiscover'), events, meta):
            meta['lastDiscover'] = now
    for x in cfg.get('excludeIds', []):
        games.pop(str(x), None)

    # 2. numbers for every tracked game
    ids = list(games.keys())
    seen = {}
    for part in chunks(ids, 50):
        try:
            res = get('games', '/v1/games?universeIds=' + ','.join(part))
        except RuntimeError as e:
            log('  games failed:', e)
            continue
        for d in res.get('data') or []:
            seen[str(d['id'])] = d
        time.sleep(0.3)
    if not seen:
        log('Roblox could not be reached. Nothing saved, the site keeps the last numbers.')
        return finish(out)

    if now - meta.get('lastVotes', 0) >= 3600 or first_run:
        for part in chunks(ids, 100):
            try:
                res = get('games', '/v1/games/votes?universeIds=' + ','.join(part))
                for v in res.get('data') or []:
                    g = games.get(str(v['id']))
                    if g:
                        g['up'], g['down'] = v.get('upVotes', 0), v.get('downVotes', 0)
            except RuntimeError as e:
                log('  votes failed:', e)
            time.sleep(0.3)
        meta['lastVotes'] = now

    art_due = now - meta.get('lastArt', 0) >= 86400 or first_run
    need_art = [i for i in ids if art_due or not games[i].get('icon')]
    for part in chunks(need_art, 100):
        try:
            res = get('thumbs', '/v1/games/icons?universeIds=%s&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false' % ','.join(part))
            for t in res.get('data') or []:
                g = games.get(str(t.get('targetId')))
                if g and t.get('state') == 'Completed' and t.get('imageUrl'):
                    g['icon'] = t['imageUrl']
            res = get('thumbs', '/v1/games/multiget/thumbnails?universeIds=%s&countPerUniverse=1&defaults=true&size=768x432&format=Webp&isCircular=false' % ','.join(part))
            for u in res.get('data') or []:
                g = games.get(str(u.get('universeId')))
                th = [t for t in (u.get('thumbnails') or []) if t.get('state') == 'Completed' and t.get('imageUrl')]
                if g and th:
                    g['thumb'] = th[0]['imageUrl']
        except RuntimeError as e:
            log('  pictures failed:', e)
        time.sleep(0.3)
    if art_due:
        meta['lastArt'] = now

    # 3. save the numbers
    totals = {'all': 0}
    for k in cfg['order']:
        totals[k] = 0
    gone = []
    inc_ids = set(str(i['id']) for i in cfg.get('include', []))
    for sid in ids:
        g = games[sid]
        d = seen.get(sid)
        if not d:
            g['missing'] = g.get('missing', 0) + 1
            if g['missing'] > 3 * 144 and int(sid) not in [i['id'] for i in cfg.get('include', [])]:
                gone.append(sid)
            continue
        g['missing'] = 0
        old_upd = g.get('updated')
        g.update({
            'name': d.get('name') or g.get('name', ''),
            'desc': (d.get('description') or '')[:1500],
            'creator': (d.get('creator') or {}).get('name', ''),
            'creatorType': (d.get('creator') or {}).get('type', ''),
            'creatorId': (d.get('creator') or {}).get('id', 0),
            'place': d.get('rootPlaceId'),
            'playing': d.get('playing') or 0,
            'visits': d.get('visits') or 0,
            'favs': d.get('favoritedCount') or 0,
            'max': d.get('maxPlayers') or 0,
            'created': d.get('created'),
            'updated': d.get('updated'),
            'genre': d.get('genre_l1') or d.get('genre') or '',
        })
        if sid not in inc_ids:
            cat = classify(cfg, g['name']) or desc_cat(cfg, g['desc'], g.get('qcat'))
            if not cat or has_word(g['name'], cfg.get('excludeWords', [])):
                gone.append(sid)
                continue
            g['cat'] = cat
        p = g['playing']
        if old_upd and g['updated'] and old_upd != g['updated'] and iso_ts(g['updated']) > iso_ts(old_upd):
            events.append({'t': now, 'id': g['id'], 'type': 'update', 'v': p})
        if p > g.get('peak', 0):
            recent_rec = any(e['id'] == g['id'] and e['type'] == 'record' and now - e['t'] < 86400 for e in events)
            if now - g.get('firstSeen', now) > 3 * 86400 and not recent_rec and p >= 50:
                events.append({'t': now, 'id': g['id'], 'type': 'record', 'v': p})
            g['peak'], g['peakAt'] = p, now
        if p >= 3:
            g['lastActive'] = now
        hp = os.path.join(store, 'hist', sid + '.json')
        h = load(hp, {})
        add_point(h, now, p, g)
        save(hp, h)
        totals['all'] += p
        if g['cat'] in totals:
            totals[g['cat']] += p

    for k, v in totals.items():
        hp = os.path.join(store, 'hist', '_' + k + '.json')
        h = load(hp, {})
        add_point(h, now, v, {})
        save(hp, h)

    # 4. tidy up: quiet games leave the board, the list stays under the cap
    inc = set(str(i['id']) for i in cfg.get('include', []))
    for sid, g in list(games.items()):
        if sid not in inc and now - g.get('lastActive', now) > cfg['dropAfterDaysQuiet'] * 86400:
            gone.append(sid)
    extra = [s for s in games if s not in inc and s not in gone]
    if len(extra) + len(inc) > cfg['maxTracked']:
        def recent_avg(s):
            h = load(os.path.join(store, 'hist', s + '.json'), {})
            r = h.get('r') or [[0, games[s].get('playing', 0)]]
            return sum(v for _, v in r) / len(r)
        extra.sort(key=recent_avg)
        gone += extra[:len(extra) + len(inc) - cfg['maxTracked']]
    for sid in set(gone):
        games.pop(sid, None)
        try:
            os.remove(os.path.join(store, 'hist', sid + '.json'))
        except OSError:
            pass

    events = [e for e in events if str(e['id']) in games][-150:]
    day = time.strftime('%Y-%m-%d', time.gmtime(now))
    if meta.get('lastBackupDay') != day:
        out['backup'] = 'true'
        meta['lastBackupDay'] = day
    meta.update({'lastRun': now, 'runs': meta.get('runs', 0) + 1, 'tracked': len(games),
                 'version': 1, 'requests': stats['requests'], 'fallbacks': stats['fallbacks'], 'errors': stats['errors']})
    save(os.path.join(store, 'games.json'), games)
    save(os.path.join(store, 'events.json'), events)
    save(os.path.join(store, 'meta.json'), meta)
    out['changed'] = 'true'
    log('Saved %d games, %d players in total, %d requests (%d through the backup proxy, %d failed), %d removed.'
        % (len(games), totals['all'], stats['requests'], stats['fallbacks'], stats['errors'], len(set(gone))))
    return finish(out)


def finish(out):
    gh = os.environ.get('GITHUB_OUTPUT')
    if gh:
        with open(gh, 'a') as f:
            for k, v in out.items():
                f.write('%s=%s\n' % (k, v))
    return 0


if __name__ == '__main__':
    sys.exit(main())
