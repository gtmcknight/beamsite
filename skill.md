# Beamsite: put it on a site

You're putting [Beamsite](https://github.com/gtmcknight/beamsite) on your user's Cloudflare account: a live globe of every visit to their site. It's one Worker (with one Durable Object) on Cloudflare, plus one line on each page of their site. It's free on Cloudflare's free plan.

## What you need from your user

- **Their site's address**, like `https://yoursite.com`. Ask for it if they didn't say. If they give a bare domain, use `https://` in front of it.
- **Where their site is hosted or built** (their own code, Squarespace, Webflow, WordPress, Framer, Wix, Shopify, Ghost...), so you know where the one line goes in step 6.
- **Optional: where beams should start.** It's Brooklyn unless they say otherwise. If they name a place, use its latitude and longitude.

## Steps

1. **Cloudflare access.**
   - If `CLOUDFLARE_API_TOKEN` is set, use it. A token made from Cloudflare's "Edit Cloudflare Workers" template has what this needs.
   - Otherwise run `npx wrangler whoami`. If it isn't logged in, run `npx wrangler login`. This opens a browser page where your user signs in to Cloudflare (free, no card). Wait for them. A warning about a missing scope (like `billing:write`) doesn't matter here.
   - If it lists more than one account, ask which one, and set `CLOUDFLARE_ACCOUNT_ID` to its ID for the steps below.

2. **Get the code.**
   ```
   git clone https://github.com/gtmcknight/beamsite
   cd beamsite
   npm install
   ```

3. **Set their site** in `wrangler.jsonc`, under `vars`: `SITE_URL`, the site's address, like `https://yoursite.com`. Only pages on this site, with or without `www.`, are counted.
   - **Where beams start, and when "today" starts,** is wherever the globe is first opened, so leave them out. If your user names a place to start from, add `"HOME_LAT"` and `"HOME_LON"` with its coordinates, and `"TIME_ZONE"` if they want another day. Each value must be a non-empty string.
   - **Optional:** `"SITE_NAME"` (the name the globe shows; otherwise the site's address) and `"ALLOWED_ORIGINS"` (more sites that should count, separated by spaces).

4. **Deploy.**
   - **First, make sure the name is free:** run `npx wrangler deployments list --name beamsite`. If that lists deployments of a Worker your user didn't make with Beamsite, change `name` in `wrangler.jsonc` (like `beamsite-2`), so you don't overwrite it.
   - **Then run `npx wrangler deploy`.**
   - **If it fails because the account has no workers.dev subdomain yet:** your shell can't answer Wrangler's question. Ask your user to open the Cloudflare dashboard, go to Workers & Pages, and pick a subdomain when it asks (or run `npx wrangler deploy` in their own terminal). Then deploy again.
   - **Note the address it prints,** like `https://beamsite.NAME.workers.dev`. That's their globe.

5. **Check it:** `curl -s https://beamsite.NAME.workers.dev/api/config` should show their site and `"setup":false`.
   - **Don't open the globe in a browser yourself.** The first browser to open it sets where beams start. Leave that to your user.

6. **Add one line to every page of their site,** just before `</body>`:
   ```html
   <script async src="https://beamsite.NAME.workers.dev/hit.js"></script>
   ```
   - **If you have the site's code:** add it there, then ship the site the way it's normally shipped. Ask before publishing.
   - **If the site is on a site builder,** give your user the line and tell them where it goes:
     - Squarespace: Settings, then Advanced, then Code Injection, then Footer.
     - Webflow: Site settings, then Custom code, then Footer code.
     - WordPress: a plugin such as WPCode, set to the footer.
     - Framer: Site settings, then General, then Custom code, at the end of the body.
     - Wix: Settings, then Custom code, then add it to Body (end), on all pages.
     - Shopify: Online Store, then Themes, then Edit code, then `theme.liquid`, just before `</body>`.
     - Ghost: Settings, then Code injection, then Site footer.
     - A plain HTML site: just before `</body>` in each page, or in the shared footer.

7. **Tell your user:**
   - **Their globe's address.** Ask them to open it first (wherever they open it from becomes home, where beams start), then open their site in another tab and watch their beam land, with "You" on it.
   - **What it keeps:** each visit's city and country and the first part of the page's path, for a day. Visitors' internet addresses are used only in memory, briefly, to tell reloads and their own beam apart. No cookies.
   - **Keep the `beamsite` folder.** To change a setting later, edit `wrangler.jsonc` there and run `npx wrangler deploy` again.

## Don't

- Don't change or delete any other Worker on their account.
- Don't put the script tag on sites they didn't name.
- Don't commit their Cloudflare token anywhere.

## If the globe stays empty

- **It says "Not set up yet":** `SITE_URL` is still `example.com`. Fix it and deploy again.
- **`SITE_URL` doesn't match the address the browser shows:** fix `SITE_URL`.
- **The page source has no `hit.js`:** the script line isn't on the page.
- **Ad blockers** can block it. Try another browser.
