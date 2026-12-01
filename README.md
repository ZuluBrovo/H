# VRMG Weather Analysis – GitHub package

Everything for the GitHub page in one folder. The page updates itself every hour.

| File | What it does |
|---|---|
| `index.html` | The page itself (the same file also works as the laptop copy) |
| `data.json` | The stored METAR record (starting copy; the hourly job keeps it current) |
| `update.mjs` | The hourly updater: fetches new METARs and the TAF, rebuilds the record |
| `.github/workflows/update.yml` | Runs the updater every hour and publishes the page |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Offline copy and the home-screen app icon |

## Set up (phone or laptop)

1. **Create a repository** on github.com, for example `vrmg-weather`. Make it **Public** (free GitHub Pages needs that).
2. **Upload the files:** in the new repo tap **Add file → Upload files** and choose every file in this folder: `index.html`, `data.json`, `update.mjs`, `sw.js`, `manifest.webmanifest`, `icon-180.png`, `icon-192.png`, `icon-512.png`, `README.md`. Tap **Commit changes**.
3. **Add the hourly job:** tap **Add file → Create new file**. Name it exactly `.github/workflows/update.yml` (typing the slashes makes the folders), paste the text from the box below, and tap **Commit changes**.
   On a laptop you can instead drag the whole folder, including `.github`, onto the upload page.
4. **Turn on the page:** **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. **First run:** **Actions → Update VRMG weather → Run workflow**. After about a minute the page is live at
   `https://YOUR-USERNAME.github.io/vrmg-weather/` (your username and repo name).
6. On your phone, open it and use **Share → Add to Home Screen**.

```yaml
name: Update VRMG weather

on:
  schedule:
    - cron: '7 * * * *'      # every hour, 7 minutes past (UTC)
  workflow_dispatch:          # the "Run workflow" button
  push:
    branches: [main]          # also after you upload new files

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  update:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - id: pages
        uses: actions/configure-pages@v5
      - name: Fetch METARs and TAF, rebuild the record
        run: node update.mjs
        env:
          SITE_URL: ${{ steps.pages.outputs.base_url }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site
      - id: deployment
        uses: actions/deploy-pages@v4
```

## Good to know

- **Checking it works:** on the page, *Current & outlook → Right now* shows "GitHub update: hh:mm local" with ✓ or ✗ for each source (AWC = aviationweather.gov, OGIMET, IEM, TAF).
- **The first time the page opens** on a device it downloads about four years of model wind and haze history to learn from the record. That takes a few seconds and then refreshes weekly.
- **GitHub pauses hourly jobs** in a repository with no activity for 60 days. If the page stops updating, open **Actions** and turn the workflow back on.
- **Custom domain:** add a file named `CNAME` containing the domain, and the job publishes it too.
- **Laptop copy:** open `index.html` from your computer. For live METARs, paste your GitHub page address into the box under *Right now* and tap **Connect**.
- **Updating later:** upload a new `index.html` over the old one; the job republishes within a couple of minutes.
