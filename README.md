# Beamsite

Every visit to your site, live: a beam out to each visitor's city, on a globe on the Las Vegas Sphere. Each visitor sees their own beam land, which of the day's visits they were, and a picture of it to share.

It's free, and your site needs one line added. **The easiest way in: [taylor.fyi/beamsite](https://taylor.fyi/beamsite)**, where you can copy one sentence to your AI, or follow the steps by hand.

![Beamsite, here with made-up sample visits](docs/screenshot.jpg)

See it live on [taylor.fyi/live](https://taylor.fyi/live). (The picture above shows made-up sample visits.)

## What you need

- A free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a free [GitHub](https://github.com/signup) account. Neither asks for a card.
- A site you can add a line of code to. It can be hosted anywhere: Squarespace, Webflow, WordPress, Framer or your own. It doesn't need to be on Cloudflare.

## How to use it

1. **Click this button,** sign in to Cloudflare, and pick your account:

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gtmcknight/beamsite)

2. **Fill in the setup page:**

   - **Git account:** click **New GitHub connection** and allow it. Cloudflare keeps your own copy of Beamsite there.
   - **Project name:** leave it as `beamsite` (if you already have something called beamsite, pick another name). It becomes your globe's address.
   - **SITE_URL:** your site's address, like `https://yoursite.com`. Only its pages are counted.

   Click **Deploy** and wait a minute or two.

3. **Open your globe** from the page Cloudflare shows next, like `beamsite.yourname.workers.dev`. Wherever you open it from first becomes home: beams start there, and "today" starts at midnight there. To find the address again later, go to the [Cloudflare dashboard](https://dash.cloudflare.com), then Workers & Pages, then beamsite.

4. **Add one line to every page of your site,** with your globe's address in it:

   ```html
   <script async src="https://beamsite.yourname.workers.dev/hit.js"></script>
   ```

   - **Squarespace:** Settings, then Advanced, then Code Injection, then Footer.
   - **Webflow:** Site settings, then Custom code, then Footer code.
   - **WordPress:** a plugin such as WPCode, set to the footer.
   - **Framer:** Site settings, then General, then Custom code, at the end of the body.

   Some site builders only allow added code on paid plans.

Now open your site in one tab and your globe in another, and watch your beam land.

**With an AI instead** (Claude Code, Cursor or Codex), paste this, with your site:

```
Read and follow taylor.fyi/beamsite/skill.md to put Beamsite on my site, yoursite.com.
```

It follows [`skill.md`](skill.md): it signs in to Cloudflare (or asks you to, once), deploys your copy, and adds the line to your site or tells you where to paste it.

## If the globe stays empty

- **It says "Not set up yet":** SITE_URL is still `example.com`. Change it in `wrangler.jsonc` the way [Optional settings](#optional-settings) says, then wait a couple of minutes.
- **SITE_URL doesn't match your site:** use the address your browser shows for your site. With or without `www.` both work.
- **The line isn't on the page:** open your site, view the page source, and look for `hit.js`.
- **You're blocking it:** some ad blockers block scripts like this one. Try another browser.

## Optional settings

To change any of these: on GitHub, open your copy of Beamsite, open the file `wrangler.jsonc`, click the pencil, add the line under `vars`, and click **Commit changes**. Cloudflare puts the change online within a couple of minutes.

- `"SITE_NAME": "My site"`: the name the globe shows. Without it, it shows your site's address, like yoursite.com.
- `"HOME_LAT": "51.5", "HOME_LON": "-0.13"`: where every beam starts. Without them, it's wherever your globe was first opened. To find a place's numbers in Google Maps, right-click it and click the numbers at the top of the menu.
- `"TIME_ZONE": "Europe/London"`: when "today" starts. Without it, it's the time zone of wherever your globe was first opened.
- `"ALLOWED_ORIGINS": "https://one.com https://two.com"`: more sites that should count.

## What's on it

- A beam from your home to each visitor's city as they open a page, with the city's name.
- A light where each visit of the last 24 hours came from, so the globe becomes a night map of your visitors.
- The day's count, the countries with the most visits, and the latest visits with the page each opened.
- Only people count. Crawlers, link previews and visits from cloud data centers (Google Cloud, AWS, Azure and the like) are left out.
- Your own visit says **You**, on your screen only, with which of the day's visits you were and a **Share** button. It makes a picture of the globe with your beam on it, right in your browser.
- Every hundredth visit takes over the whole dome.
- The photos change with the sun in Las Vegas: day photos by day, night photos by night.
- To stream it, add `?stream` to your globe's address for a clean 1920×1080 view to put in OBS.

## What it keeps

- **Each visit:** the city and country Cloudflare places the visitor in, a point accurate to about 10 km, and the first part of the page's address (`/blog`, not `/blog/my-post`). These are kept for a day.
- **The visitor's internet address:** it's used to count a reload as one visit, to stop one address reporting more than 30 visits a minute, and to tell a visitor which beam is theirs. It's held in memory only, briefly, and never saved.
- **No cookies,** and nothing is sent anywhere else.

## What it costs

Nothing, on Cloudflare's free plan, for a site with up to roughly 20,000 visits a day.

- **Each visit:** one request to your globe's Worker, one to its database, and about five rows written to that database.
- **The free plan's limits:** 100,000 requests a day and 100,000 rows written a day, reset at midnight UTC.
- **If you go over:** counting stops until the reset. The free plan never bills you.
- **Bigger sites:** Cloudflare's Workers Paid plan is $5 a month.

## How it works

- `public/hit.js` is the line on your site. It sends the page's address to the Worker.
- `src/index.js` is the Worker: a small program on Cloudflare.
  - It accepts visits only from your site's pages. A browser always says which page is asking. A script can pretend to be your site, so the cap of 30 visits a minute per address limits the damage.
  - It gets where the visitor is from Cloudflare (`request.cf`), on every plan, with no database of addresses.
  - Everything else it serves from `public/`.
- `src/room.js` is one Durable Object (a small program with its own SQLite database). It keeps the day's visits and sends each one to every open globe within half a second.
- `public/app.js` is the globe, drawn with three.js onto the photo, under whatever stands in front of the dome, with the glow and grain a camera would add.

To run it on your own computer: `npm install`, then `npm run dev`, then open `http://localhost:8787/?demo` for made-up visits.

## Credits and licence

The code is MIT (see `LICENSE`). The photos, flags and coastlines keep their own licences, listed in [`CREDITS.md`](CREDITS.md). If you share a picture from it, keep the photo's credit on it. The Share button does this for you.

Made by [Taylor McKnight](https://taylor.fyi) for [taylor.fyi/live](https://taylor.fyi/live). Inspired by Shopify's live [Black Friday Cyber Monday globe](https://bfcm.shopify.com), which they put on the real Sphere for Black Friday. Beamsite shares no code, art or data with it.
