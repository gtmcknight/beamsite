# Every visit

Every visit to your site, live: a beam out to each visitor's city, on a globe on the Las Vegas Sphere. Each visitor sees their own beam land, which of the day's visits they were, and a picture of it to share.

It runs on Cloudflare's free plan, and your site needs one line.

![Every visit, with sample visits](docs/screenshot.jpg)

See it live on [taylor.fyi/live](https://taylor.fyi/live).

## How to use it

1. **Paste this into your AI** (Claude Code, Cursor or Codex), in your site's folder:

   ```
   Put github.com/gtmcknight/every-visit on my Cloudflare account for my site, example.com, and add its script tag to every page.
   ```

   Change `example.com` to your site.

2. **Say yes to Cloudflare** when it asks you to sign in. It's free.

3. **Open your globe** at the address it gives you. Then open your site in another tab, and watch your beam land.

## By hand

1. Click the button. It copies this repo to your GitHub and puts it on your Cloudflare account.

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gtmcknight/every-visit)

2. On the setup page, fill in your site:

   | Setting | What it is | Example |
   |---|---|---|
   | `SITE_NAME` | Your site's name, as the globe shows it | `example.com` |
   | `SITE_URL` | Your site's address, for the link under the globe | `https://example.com` |
   | `ALLOWED_ORIGINS` | The sites allowed to report visits (several: spaces between) | `https://example.com` |
   | `HOME_LAT`, `HOME_LON` | Where every beam starts | `40.68`, `-73.94` (Brooklyn) |
   | `TIME_ZONE` | When "today" starts | `America/New_York` |

3. Add this to every page of your site, with your Worker's address:

   ```html
   <script async src="https://every-visit.YOUR-NAME.workers.dev/hit.js"></script>
   ```

To change a setting later: Cloudflare dashboard, Workers, `every-visit`, Settings, Variables. Or edit `wrangler.jsonc` and run `npm run deploy`.

## What's on it

- A beam from your home to each visitor's city, as they open a page, with the city's name.
- A light where each visit of the last 24 hours came from, so the globe reads as a night map of your visitors.
- The day's count, the countries with the most visits, and the latest visits with the page each opened.
- Your own visit says **You**, on your screen only, with which of the day's visits you were and a **Share** button. It makes a picture of the globe with your beam on it, right in the browser.
- Every hundredth visit takes over the whole dome.
- The photos change with the sun in Las Vegas: day photos by day, night photos by night.
- `?stream` gives a clean 1920×1080 view to put in OBS and stream.

On your own computer, `npm run dev` and open `http://localhost:8787/?demo` to see it with made-up visits.

## What it keeps

- **Each visit:** the city and country Cloudflare places the visitor in, a point to a tenth of a degree (about 10 km), and the first part of the page's path. It keeps these for a day.
- **Each visitor's address:** it's used to count a reload as one visit, to cap how many visits one address can report, and, as a salted hash held for two minutes, to tell a visitor which beam is theirs. The address and the hash stay in memory and are never written down.
- **No cookies,** and nothing is sent anywhere else.

## What it costs

Nothing, on Cloudflare's free plan, for most sites. Each visit is one Worker request and one Durable Object request, and the free plan gives 100,000 of each a day, so a site with tens of thousands of visits a day fits. Past that, the Workers Paid plan is $5 a month.

## How it works

- `public/hit.js`: the line on your site. It sends the page's path to the Worker.
- `src/index.js`: the Worker. It accepts visits only from `ALLOWED_ORIGINS` and reads where the visitor is from Cloudflare (`request.cf`, which every plan has, so it needs no address database). Everything else it serves from `public/`.
- `src/room.js`: one Durable Object with a small SQLite database. It keeps the day's visits and sends each one to every open globe within half a second.
- `public/app.js`: the globe (three.js). It's drawn onto the photo, under whatever stands in front of the dome, with the glow and grain a camera would add.

## Credits and licence

The code is MIT (see `LICENSE`). The photos, flags and coastlines keep their own licences, listed in [`CREDITS.md`](CREDITS.md). If you share a picture from it, keep the photo's credit on it; the Share button does.

Made by [Taylor McKnight](https://taylor.fyi) for [taylor.fyi/live](https://taylor.fyi/live).
