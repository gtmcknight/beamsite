// The room: every page view on your site, as it happens, for the globe.
//
// The Worker (src/index.js) tells it about each view the site's script reports: where Cloudflare places the visitor
// (their city, to a tenth of a degree), their country, and the first part of the page's path ("home" for the front
// page), never the rest of it. The room keeps the last day of them and sends each one on to every open globe within
// half a second, gathered into one message.
//
// The visitor's address is used only to count a reload as one view (same person, same part, 15 seconds) and to cap how
// many one address can report (a burst is dropped), held in memory and never written down; and, as a hash of it (with a
// random salt kept here), to tell a globe which of the views are its own viewer's, so theirs can say "You" and which of
// the day's views it was. The hash lives in memory: two minutes for a view, as long as the line is open for a globe.
// Nobody else's globe is ever told.
import { DurableObject } from 'cloudflare:workers';

const KEEP = 25 * 3600000; // a day, and the hour that a day in your time zone can run past it
const SEND = 500; // ms: views gathered into one message
const AGAIN = 15000; // ms: the same visitor on the same part again is a reload, not a view
const LAST = 800; // the last views a globe gets when it opens
const PLACES = 1500; // the busiest places of the last day, for the globe's lights (a whole day, so they never start the night dark)
const MINE = 120000; // ms: how long a view's hash is kept, for a globe that opens just after it to know it's its own
const FLAGS = 24; // the day's countries a globe is told, the most first, for the flags along its foot
const BURST = 30; // the most views one address can report in a minute (more are dropped: a script, not a person)

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.pinnedZone = env.TIME_ZONE || '';
    this.burst = new Map();
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS views (t INTEGER NOT NULL, lat REAL, lon REAL, city TEXT, cc TEXT, page TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS views_t ON views (t)');
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sql.exec('CREATE TABLE IF NOT EXISTS salt (v TEXT NOT NULL)');
    // (today's count and countries, kept as one row so a room that wakes doesn't count the day's views again: on the
    // free plan, reading every row of the day each time it woke would use up its reads)
    this.sql.exec('CREATE TABLE IF NOT EXISTS today (day INTEGER NOT NULL, n INTEGER NOT NULL, cc TEXT NOT NULL)');
    // (home: where the beams start and whose midnight starts "today". Unless HOME_LAT, HOME_LON or TIME_ZONE say, it's
    // wherever the globe was first opened, or the site first visited: the owner, nearly always, checking it works)
    this.sql.exec('CREATE TABLE IF NOT EXISTS home (lat REAL NOT NULL, lon REAL NOT NULL, city TEXT, zone TEXT)');
    this.home = this.sql.exec('SELECT lat, lon, city, zone FROM home').toArray()[0] || null;
    this.zone = this.pinnedZone || this.home?.zone || 'UTC'; // ("today" starts at midnight here)
    this.salt = this.sql.exec('SELECT v FROM salt').toArray()[0]?.v;
    if (!this.salt) { this.salt = crypto.randomUUID(); this.sql.exec('INSERT INTO salt VALUES (?)', this.salt); }
    this.out = [];
    this.outMe = []; this.outN = [];
    this.mine = []; // [t, hash, n] of the last two minutes' views (n: which of the day's views it was)
    this.seen = new Map();
  }

  // the first place anyone opens the globe or visits the site from becomes home (once, and only from a real place)
  claim(g) {
    if (this.home || !g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) return;
    this.home = { lat: g.lat, lon: g.lon, city: String(g.city || '').slice(0, 40), zone: String(g.zone || '').slice(0, 60) };
    this.sql.exec('INSERT INTO home VALUES (?, ?, ?, ?)', this.home.lat, this.home.lon, this.home.city, this.home.zone);
    if (!this.pinnedZone && this.home.zone && validZone(this.home.zone)) { this.zone = this.home.zone; this.day = undefined; }
  }
  homeOf() { return this.home; }

  // a visitor's address, hashed with the salt: the same person gets the same one, and it can't be turned back
  async tag(who) {
    if (!who) return '';
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${this.salt} ${who}`)));
    return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // a globe opening: the last views, the busiest places, today's count. (?lite: the homepage's card, which wants only
  // the count and the last view, then each batch like any globe)
  async fetch(req) {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected a websocket', { status: 426 });
    const lite = new URL(req.url).searchParams.has('lite');
    try { this.claim(JSON.parse(req.headers.get('x-geo') || 'null')); } catch { /* none */ }
    const me = lite ? '' : await this.tag(req.headers.get('cf-connecting-ip') || '');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ me });
    server.send(JSON.stringify(lite ? this.glance() : this.hello(me)));
    return new Response(null, { status: 101, webSocket: client });
  }

  // one page view, from the Worker: { page, lat, lon, city, cc, who }
  async view(v) {
    const now = Date.now();
    const b = this.burst.get(v.who); if (!b || now - b[1] > 60000) this.burst.set(v.who, [1, now]); else if (++b[0] > BURST) return;
    if (this.burst.size > 4000) for (const [k, [, t]] of this.burst) if (now - t > 60000) this.burst.delete(k);
    this.claim({ lat: v.lat, lon: v.lon, city: v.city, zone: v.zone });
    const again = `${v.who} ${v.page.split('/')[0]}`; // (one view per part of the site, whichever of its pages)
    if (now - (this.seen.get(again) || 0) < AGAIN) return;
    this.seen.set(again, now);
    if (this.seen.size > 4000) for (const [k, t] of this.seen) if (now - t >= AGAIN) this.seen.delete(k);
    const me = await this.tag(v.who);
    const row = [now, v.lat ?? null, v.lon ?? null, v.city || '', v.cc || '', v.page];
    this.sql.exec('INSERT INTO views VALUES (?, ?, ?, ?, ?, ?)', ...row);
    this.today(now, row);
    const n = this.count; // (which of the day's views this is: its visitor is told, as theirs)
    this.out.push(row);
    this.outMe.push(me); this.outN.push(n);
    if (me) { this.mine.push([now, me, n]); while (this.mine.length && now - this.mine[0][0] > MINE) this.mine.shift(); }
    this.soon ??= setTimeout(() => this.send(), SEND);
    if (now - (this.prunedAt || 0) > 600000) { this.prunedAt = now; this.sql.exec('DELETE FROM views WHERE t < ?', now - KEEP); }
  }

  // today's views and countries, in your time zone (read back from their row when the room wakes; a new day starts at 0)
  today(now, row) {
    const start = dayStart(now, this.zone);
    if (this.day !== start) {
      const kept = this.sql.exec('SELECT day, n, cc FROM today').toArray()[0];
      this.day = start;
      this.count = kept?.day === start ? kept.n : 0;
      this.countries = new Map(kept?.day === start ? JSON.parse(kept.cc) : []);
      if (!kept) this.sql.exec('INSERT INTO today VALUES (?, 0, ?)', start, '[]');
    }
    if (row) {
      this.count++;
      if (row[4]) this.countries.set(row[4], (this.countries.get(row[4]) || 0) + 1);
      this.sql.exec('UPDATE today SET day = ?, n = ?, cc = ?', start, this.count, JSON.stringify([...this.countries]));
    }
    return { day: start, today: this.count, countries: this.countries.size };
  }
  // the day's countries with the most views, for the globe's flags: [cc, n], the most first
  flags() { return [...this.countries].sort((a, b) => b[1] - a[1]).slice(0, FLAGS); }

  // me: the hash of whoever is opening this globe; mine: which of the views are theirs (the last two minutes')
  hello(me) {
    const now = Date.now();
    const views = this.sql.exec('SELECT t, lat, lon, city, cc, page FROM views ORDER BY t DESC LIMIT ?', LAST).raw().toArray().reverse();
    this.placesNow(now);
    const ts = new Map(me ? this.mine.filter(([t, h]) => h === me && now - t < MINE).map(([t, , n]) => [t, n]) : []);
    const mine = views.flatMap((v, i) => (ts.has(v[0]) ? [i] : []));
    return { type: 'hello', now, ...this.today(now), flags: this.flags(), views, places: this.places, ...(mine.length ? { mine, mineN: mine.map((i) => ts.get(views[i][0])) } : {}) };
  }
  // the homepage card's hello: today's count, the last view, and the busiest places (its lights)
  glance() {
    const now = Date.now(), last = this.sql.exec('SELECT t, lat, lon, city, cc, page FROM views ORDER BY t DESC LIMIT 1').raw().toArray();
    return { type: 'hello', now, ...this.today(now), views: last, places: this.placesNow(now).slice(0, 150) };
  }
  // the busiest places of the last day (worked out at most once a minute)
  placesNow(now) {
    if (!this.places || now - this.placesAt > 60000) {
      this.places = this.sql.exec('SELECT round(lat, 1), round(lon, 1), count(*) AS n FROM views WHERE t > ? AND lat IS NOT NULL GROUP BY 1, 2 ORDER BY n DESC LIMIT ?', now - 86400000, PLACES).raw().toArray();
      this.placesAt = now;
    }
    return this.places;
  }

  send() {
    this.soon = null;
    const views = this.out, mes = this.outMe, ns = this.outN;
    this.out = []; this.outMe = []; this.outN = [];
    if (!views.length) return;
    const base = { type: 'views', now: Date.now(), ...this.today(Date.now()), flags: this.flags(), views }, msg = JSON.stringify(base);
    for (const w of this.ctx.getWebSockets()) {
      // (a globe whose own viewer is among these is told which, and only that globe)
      const me = w.deserializeAttachment()?.me, mine = me ? mes.flatMap((h, i) => (h === me ? [i] : [])) : [];
      try { w.send(mine.length ? JSON.stringify({ ...base, mine, mineN: mine.map((i) => ns[i]) }) : msg); } catch { /* gone */ }
    }
  }

  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch { /* closed */ } }
  webSocketError() {}
}

// (a time zone the clock can use)
function validZone(z) { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } }

// midnight in your time zone, as a time (looked up once a minute)
let dayCache = [0, 0];
function dayStart(now, zone) {
  if (now - dayCache[0] < 60000 && now >= dayCache[1]) return dayCache[1];
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(now).map((x) => [x.type, x.value]));
  const start = Math.floor(now / 1000) * 1000 - ((+p.hour * 60 + +p.minute) * 60 + +p.second) * 1000;
  dayCache = [now, start];
  return start;
}
