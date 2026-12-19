# Letterboxd Stats Studio

A dark-mode, client-side Letterboxd analytics dashboard and mobile-first **Year in Review** inspired by `savo-lbxd-stats.html` and `savo-cinema-year-in-review.html`.

Everything runs **100% locally in your browser** — no backend server, no login, and no data leaves your device (except optional TMDB API lookups if you provide your own API key).

## Pages Included
- **`index.html`** — Full desktop dashboard with collapsible left sidebar, right-hand venue/tag legend, and 9 tabs:
  - `Stats`, `Cinema`, `Stream`, `Technical`, `Tracking`, `Queue`, `Lifetime Diary`, `Cinema History`, and `Mobile Summary`.
- **`year-in-review.html`** — Compact mobile-first summary with **Year** and **Mode** (`🎬 All Films` / `🍿 Cinema`) selectors, URL hash syncing (e.g. `#2026-cinema`), highlights strip, calendar heatmap, marathons, interactive `in numbers` popovers, and venue donut charts.

## How to Use with Your Own Letterboxd Data
1. Log in to Letterboxd and go to **Settings → Data → Export Your Data** to download your `.zip` archive.
2. Open `index.html` in a modern browser (or serve this folder locally with any static server).
3. Click **Import ZIP / CSV** and drop the exported `.zip` file (or individual CSVs: `diary.csv`, `watched.csv`, `ratings.csv`, `watchlist.csv`, `reviews.csv`, `likes/films.csv`).
4. Your data is stored in your browser's `IndexedDB`, so both `index.html` and `year-in-review.html` load your real stats automatically on reload.

## Customizing Venues & Optional TMDB Enrichment
Click **Settings & TMDB** in the left sidebar to:
- Set your display name.
- Customize which diary tags map to **🍿 Cinema**, **💳 Stream**, and **🌐 Plex / Local**.
- Paste a free **TMDB API v3 key** (from `themoviedb.org/settings/api`) and click **Enrich Films with TMDB** to fetch real posters, runtimes, directors, cast, genres, countries, languages, and TMDB crowd ratings.
- Reset back to the built-in Demo dataset anytime.

## Hosting on GitHub Pages
Upload this folder (`index.html`, `year-in-review.html`, and `assets/`) to a GitHub repository and enable **Settings → Pages → Deploy from branch**.
