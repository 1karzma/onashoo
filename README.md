# Onashoo

Mobile-first streaming guide and episode tracker for **Bongo Movies** and **Simulizi**, styled with the **1K Theme** (minimalist, monochrome, tactile, low-glare dark charcoal with matte steel blue active highlights).

## Features

- **Home (Tracker)**: Full-width `All` / `Bongo Movies` / `Simulizi` filter bar, **Up Next** cards with progress bars, quick-play direct links, and one-tap mark-watched buttons, plus a clean poster-only tracked grid.
- **Discover**: Live search and full-width `Trending` / `Bongo Movies` / `Simulizi` tabs with a 3-column poster grid.
- **Title Detail Sheets**:
  - **Direct Play Links**: Jump straight to playing a Bongo Movie or the next unwatched Simulizi episode (plus individual episode play buttons).
  - **One-Tap Catch Up**: Checking a later episode in a Simulizi offers an inline catch-up bar (`Also mark E01–E14 as watched?`) and a one-tap full-season check.
  - **Bongo Movie Details**: Compact sheet with **Creator** and **Audio** details.
- **Profile**: Single spaceless `@username`, live `Tracked` / `Watched` stats, **Preferences** toggles (`Episode Reminders`, `Auto-Track Watched`), Swahili / English language toggle, **Edit Profile** modal, and **Manage Account** modal (read-only Gmail, Connected Devices, Sign Out).

## Deployment

- **GitHub Pages**: Static files (`index.html`, `styles.css`, `app.js`, `data.js`, `manifest.json`) served directly from `main`.
- **Cloudflare Pages** (when ready with custom domain): Connect this GitHub repository or run `npx wrangler pages deploy . --project-name onashoo`.
