// Beamsite: a Worker that counts your site's page views (from one script tag on it) and serves a live globe of them.
//
//   POST /api/hit    a page view, from hit.js on your site (only from SITE_URL's site, and any in ALLOWED_ORIGINS)
//   GET  /api/live   the globe's socket: the room's views as they come
//   GET  /api/config your site's name and address, and where the beams start and "today" begins (the Worker's variables,
//                    or else the room's: wherever the globe was first opened)
//   everything else  the globe itself (public/)
//
// Where a visitor is comes from Cloudflare (request.cf: their city, country and its coordinates), on every plan, with
// no database of addresses and nothing sent anywhere else.
import { isBot } from './bots.js';
import { Room } from './room.js';

export { Room };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), room = () => env.ROOM.get(env.ROOM.idFromName('room'));
    // (the room is told where each globe is opened from: the first one sets home, if nothing else has)
    if (url.pathname === '/api/live') { const r = new Request(req); r.headers.set('x-geo', JSON.stringify(geo(req))); return room().fetch(r); }
    if (url.pathname === '/api/hit') return hit(req, env, room);
    if (url.pathname === '/api/config') {
      const pinned = [env.HOME_LAT, env.HOME_LON].map((x) => (x === undefined || x === '' ? NaN : Number(x)));
      // (no home yet, and a browser asking: the globe's first viewer, so it's theirs. Not a script's: curl doesn't say Sec-Fetch)
      if (!pinned.every(Number.isFinite) && req.headers.get('sec-fetch-site')) await room().claim(geo(req));
      const kept = await room().homeOf();
      const home = pinned.every(Number.isFinite) ? pinned : kept ? [kept.lat, kept.lon] : null, name = env.SITE_NAME || hostOf(env.SITE_URL);
      return Response.json({ site: name, url: env.SITE_URL || '', home, zone: env.TIME_ZONE || kept?.zone || 'UTC', setup: !site(env) }, { headers: { 'cache-control': 'no-store' } });
    }
    return env.ASSETS.fetch(req);
  },
};

// your site's name, unless SITE_NAME says: its address, without https:// or www.
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// where a request comes from, as Cloudflare places it (to a tenth of a degree), and that place's time zone
function geo(req) {
  const cf = req.cf || {}, lat = Number(cf.latitude), lon = Number(cf.longitude), tenth = (n) => Math.round(n * 10) / 10;
  const placed = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon);
  return { lat: placed ? tenth(lat) : null, lon: placed ? tenth(lon) : null, city: String(cf.city || '').slice(0, 40), cc: String(cf.country || '').slice(0, 2), zone: String(cf.timezone || '') };
}

// whether SITE_URL has been set to a real site (until it is, the globe says how)
const site = (env) => { try { const u = new URL(env.SITE_URL); return u.hostname !== 'example.com' && u.origin; } catch { return false; } };

// a page view from hit.js: allowed only from your site's own pages (the browser says which, in Origin)
async function hit(req, env, room) {
  // (your site, from SITE_URL, and any more in ALLOWED_ORIGINS. A browser always says which page is asking; a script can
  // claim to be your site, so the room also caps what one address can report: 30 views a minute)
  // (with www. and without, either way round, so the address needn't be typed exactly as the browser shows it)
  const both = (o) => { try { const u = new URL(o); const w = new URL(u.origin); w.hostname = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`; return [u.origin, w.origin]; } catch { return []; } };
  const origin = req.headers.get('origin') || '', allowed = [env.SITE_URL, ...String(env.ALLOWED_ORIGINS || '').split(/[\s,]+/)].filter(Boolean).flatMap(both);
  const ok = allowed.includes('*') || allowed.includes(origin);
  const cors = { 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400' } });
  if (req.method !== 'POST' || !ok) return new Response(null, { status: 403, headers: cors });
  let path = '/';
  try { path = String(JSON.parse(await req.text()).path || '/'); } catch { /* none said */ }
  // (the first part of the path only, and only plain characters: nothing anyone types into an address reaches the globe)
  const page = (path.split('/').filter(Boolean)[0] || 'home').replace(/[^\w.-]/g, '').slice(0, 40) || 'home';
  if (isBot(req)) return new Response(null, { status: 204, headers: cors }); // (crawlers, link previews, data centers: src/bots.js)
  const g = geo(req);
  await room().view({ page, cc: g.cc, city: g.city, lat: g.lat, lon: g.lon, zone: g.zone, who: req.headers.get('cf-connecting-ip') || '' });
  return new Response(null, { status: 204, headers: cors });
}
