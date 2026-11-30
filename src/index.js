// Every visit: a Worker that counts your site's page views (from one script tag on it) and serves a live globe of them.
//
//   POST /api/hit    a page view, from hit.js on your site (only from SITE_URL's site, and any in ALLOWED_ORIGINS)
//   GET  /api/live   the globe's socket: the room's views as they come
//   GET  /api/config your site's name, address and where the beams start (from the Worker's variables)
//   everything else  the globe itself (public/)
//
// Where a visitor is comes from Cloudflare (request.cf: their city, country and its coordinates), on every plan, with
// no database of addresses and nothing sent anywhere else.
import { Room } from './room.js';

export { Room };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), room = () => env.ROOM.get(env.ROOM.idFromName('room'));
    if (url.pathname === '/api/live') return room().fetch(req);
    if (url.pathname === '/api/hit') return hit(req, env, room);
    if (url.pathname === '/api/config') {
      const home = [Number(env.HOME_LAT), Number(env.HOME_LON)];
      return Response.json({ site: env.SITE_NAME || '', url: env.SITE_URL || '', home: home.every(Number.isFinite) ? home : null, zone: env.TIME_ZONE || 'UTC', setup: !site(env) }, { headers: { 'cache-control': 'public, max-age=300' } });
    }
    return env.ASSETS.fetch(req);
  },
};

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
  const cf = req.cf || {}, lat = Number(cf.latitude), lon = Number(cf.longitude), tenth = (n) => Math.round(n * 10) / 10;
  const placed = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon);
  await room().view({
    page, cc: String(cf.country || '').slice(0, 2), city: String(cf.city || '').slice(0, 40),
    lat: placed ? tenth(lat) : null, lon: placed ? tenth(lon) : null, who: req.headers.get('cf-connecting-ip') || '',
  });
  return new Response(null, { status: 204, headers: cors });
}
