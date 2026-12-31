# AGENTS.md - ompu bar website

## Behavioral
- State assumptions before coding. If multiple interpretations exist, present them.
- If something is unclear, stop and ask. Don't hide confusion.
- Push back on unnecessary complexity. The user explicitly wants minimal code.
- Minimum code to solve the problem. No speculative features, no abstractions for single-use code, no error handling for impossible scenarios.
- Don't "improve" adjacent code, comments, or formatting. Touch only what the user asked for.
- Match existing style even if you'd do it differently.
- For multi-step tasks, state a brief plan with verifiable checkpoints before coding.

## Stack
- **Backend:** Node.js + Express (single `server.js`)
- **Templates:** ES6 template literals in route handlers (no EJS, no Pug)
- **Frontend:** htmx (CDN) + vanilla CSS + minimal vanilla JS
- **Uploads:** multer → `public/images/`
- **Persistence:** `fs.writeFileSync` (local), `@netlify/blobs` `getStore`/`getDeployStore` (Netlify)
- **Netlify wrapper:** `serverless-http` in `netlify/functions/server.js`
- **No build step, no bundler, no TypeScript**

## Run
```bash
npm install
ADMIN_PASSWORD=yourpass node server.js
```
- Without `ADMIN_PASSWORD` (and not on Netlify), the admin password defaults to `admin` so local dev works out of the box.

## Data
- 5 JSON stores in `data/`: `drinks.json`, `djs.json`, `artworks.json`, `artists.json`, `site.json`
- Generic persistence: `loadData(name)` reads from blob or disk, seeds bundled JSON if blob empty
- `saveData(name, data)` writes to blob (`setJSON`) or `fs.writeFileSync`
- Wrappers: `loadDrinks()`, `saveDrinks(data)`, etc. — all route through `loadData`/`saveData`
- Bilingual texts: English is stored in the existing field, optional Finnish in `<field>_fi` (site texts and record text fields). Resolution: active language if non-blank, else the other language if non-blank, else empty. A legacy object without `<field>_fi` treats a non-blank shared field as both languages; if the legacy site field is blank, `siteText()` falls back to the bundled `data/site.json` seed values. Explicitly saving both languages blank renders empty. Editable site default texts live in `data/site.json`; `server.js` only keeps code-owned UI chrome strings in `STRINGS`.
- Images: `saveUploadedImage(file)` → returns filename; `removeImage(filename)` cleans up
- Multer switches `diskStorage` (local) vs `memoryStorage` (blobs) based on `USE_BLOBS`
- Seed data in `data/*.json` is used on first deploy if blob store is empty and never overwrites production data; bundled `data/site.json` also provides the language fallback texts for legacy site blobs missing blank fields

## Conventions
- **Mobile-first:** mobile display and correctness are top priorities, not just first-view order — treat a portrait phone viewport as the primary layout and verify it renders correctly (layout, no horizontal overflow, touch-friendly controls, responsive sizing) before adapting for larger screens
- htmx `hx-boost="true"` on `<body>` — all internal links swap content, no full reloads (language switcher links use `hx-boost="false"` so `<html lang>` updates)
- Routes return HTML fragments as template literals directly in `server.js`
- Admin forms submit via htmx for inline updates; each form targets its own row/card
- Admin edit forms use surgical row-level swaps (`hx-target="#id-N" hx-swap="outerHTML"`), not full-list `innerHTML`
- Colors: orange `#E85D04`, black `#0D0D0D`, card `#1A1A1A`, text `#F5F5F5`, muted `#A0A0A0`
- `public/` is static; `style.css`, `app.js`, and `admin.js` live there
- Images blend via CSS: grayscale, low opacity/brightness, organic border-radius — no hard edges
- **Price handling:** stored as float internally; input `type="text"` accepts `8.5` or `8,5` via `parsePrice()`; display via `formatPrice()` — comma separator, 2 decimal places (`€8,50`), whole numbers no trailing zeros (`€8`)
- **Date handling (DJs):** stored as `yyyy-mm-dd`; admin input `dd/mm/yyyy` text field via `parseEUDate()`/`formatEUDate()`; public display via `toLocaleDateString(lang === "fi" ? "fi-FI" : "en-GB", ...)`
- **Admin dropdowns:** `categoryDropdown(selected)` helper generates `<select>` options to avoid duplication
- **Homepage content:** `site.home_content` (EN) and `site.home_content_fi` (FI, optional) are mini-markdown — `## ` headings become `<section>` blocks, a `[label](url)` line becomes a link (rendered by `renderHomeContent()`)
- **Admin bilingual fields:** each editable text field renders an EN/FI toggle editing one shared box; hidden inputs submit `<field>` and `<field>_fi`; inline status shows inherited/shared state (`Shared: FI inherits EN`); toggle and validation behavior live in `public/admin.js`, styles in `public/style.css`; site sections swap only their own section with inline `Saved`

## Routes
| Path | Purpose |
|------|---------|
| `/`, `/drinks`, `/djs`, `/art` | Public pages |
| `/images/:filename` | Serve uploaded image (blob or `public/images/`) |
| `/admin` | Login page; `POST /admin/login` sets the signed role cookie + `snapshotBlobs()`, `POST /admin/logout` clears it |
| `/admin/drinks`, `/admin/djs`, `/admin/art` | CRUD — list, add (`POST`), edit (`GET /edit/:id`), cancel (`GET /cancel/:id`), delete (`DELETE /:id`) |
| `/admin/djs/bulk` | Bulk DJ import from a text list (`POST`) |
| `/admin/site` | Hero image, tagline, hours, homepage content, art page description, backups list (htmx sub-routes `/remove-hero`, `/texts`, `/texts/footer`, `/texts/art`, `/home`) |
| `/admin/backups` | List / `GET /:ts/download` / `POST /:ts/restore` data snapshots |
| `/admin/artists` | Artists CRUD sub-routes (`POST`, `/edit/:id`, `/cancel/:id`, `DELETE /:id`) — no standalone page, lives on `/admin/art` |

## Auth roles
- Three roles via separate passwords: `ADMIN_PASSWORD` → `master`, `DJ_PASSWORD` → `dj`, `ART_PASSWORD` → `art`
- Empty `DJ_PASSWORD`/`ART_PASSWORD` disables that role
- Cookie payload carries the role (`master`/`dj`/`art`); `getRole(req)` validates signature + role
- `requireRole(...allowed)` middleware replaces the old `requireAdmin`; redirects to `/admin` on denial
- Guard mapping: drinks+site+backups → `master`; djs → `master`,`dj`; art+artists → `master`,`art`
- `adminLayout(title, body, role)` renders role-aware nav via `adminNav(role, title)`
- Login redirects: dj → `/admin/djs`, art → `/admin/art`, master → `/admin/drinks`; `snapshotBlobs()` runs for all roles

## Netlify Deploy Architecture

### Store isolation
- **Production**: hostname has no `--` → `getStore()` — site-wide, persistent across deploys
- **Previews/Branches**: hostname contains `--` → `getDeployStore(name, { region })` — deploy-scoped, isolated
- Detection: `netlify/functions/server.js` wrapper reads `event.headers.host`, sets `process.env.IS_PRODUCTION`
- `getDataStore()`, `getImageStore()`, `getBackupStore()` helpers encapsulate the selection logic
- Null guard pattern: if store is `null` (deploy store unavailable), `loadData` falls back to bundled JSON, `saveData` skips writes silently

### Blob auth (function wrapper — must run in this order)
1. `process.env.IS_PRODUCTION` ← hostname contains `--`?
2. `process.env.BLOBS_REGION` ← `event.blobs` base64 JSON (try `data.region`) or `process.env.AWS_REGION`
3. `connectLambda(event)` ← sets up `deployID`, `siteID`, `token` for `@netlify/blobs`
4. `handler(event, context)` ← serverless-http → Express

### Backups
- `snapshotBlobs()` called on every admin login — reads all 5 stores, writes timestamped bundle to `ompu-backups`
- 50-backup cap: oldest deleted when exceeding limit
- List/download/restore routes behind `requireRole("master")`
- `sitePageBody()` shows backup list via `hx-get="/admin/backups"` on load
- Local mode skips backups; preview/branch deploys show "unavailable" message

## Learnings (Netlify gotchas)
- `process.env.NETLIFY` is build-time only — NOT available at runtime in functions
- `process.env.AWS_LAMBDA_FUNCTION_NAME` is the reliable runtime signal for "running on Netlify"
- `netlify.toml` `[context.*.environment]` variables never reach function runtime
- Hostname `--` pattern is the only reliable runtime signal for deploy context
- `getDeployStore` requires explicit `region` option in function context; extract from `event.blobs` base64
- `connectLambda()` only sets `deployID`/`siteID`/`token` — not `region`
- Deploy-specific blob stores (`getDeployStore`) are invisible in Netlify Blobs UI
- `consistency: "strong"` is not supported in Lambda-based function blobs (throws `BlobsConsistencyError`)
- Eventual consistency window: up to 60s. Post-save responses must use in-memory data, never re-read from blobs
- `app.listen()` guarded with `require.main === module` so the serverless wrapper doesn't bind a port
- Don't commit `site.json` changes — inline backup/restore in tests that modify it

## Tests
- Node built-in test runner: `npm test` — 107 tests across 17 suites
- `findRowId(html, prefix, name)` helper — finds an item's DOM id by scanning for the row id attribute before the name text
- Inline backup/restore pattern: read file before POST, `fs.writeFileSync` after assertions — prevents test artifacts
- Top-level `after` hook restores all data files as safety net
- Login → extract cookie → pass to subsequent admin requests
- htmx assertions: check for `Save`/`Cancel`/`Edit`/`Delete` buttons and `admin-row-edit` class on edit forms

## Quality gate (no-mistakes)
- Initialized with `no-mistakes init`: global daemon/config in `~/.no-mistakes`, plus a `no-mistakes` git remote pointing at a local bare repo. Nothing repo-local to commit; optional repo overrides go in `.no-mistakes.yaml` on `main` (trusted default-branch copy).
- Validate **committed** work on a feature branch — never `main`: commit, then `no-mistakes axi run --intent "<what the user set out to accomplish>"`. Intent is the goal, not a diff summary.
- While a run is active the pipeline owns fixes: at a `gate:` reply with `no-mistakes axi respond --action fix|approve`; never hand-edit findings, `abort`, or `rerun` mid-run. Relay `ask-user` findings to the user verbatim.
- Inspect with `no-mistakes axi`, `axi status`, `axi logs --step <name> --full`. Check the structured `branch_sync` before any follow-up commit and run the reported `axi sync` / `axi sync --recover` instead of resetting or hand-rebasing.
- `outcome: checks-passed` = PR green: hand it to the user to review and merge, don't poll for the merge. `passed-with-skips` means CI verification was unavailable.
- This repo has no CI workflows, so runs end `passed-with-skips` unless `main` carries `no_ci: true` in `.no-mistakes.yaml` (or CI is added via `no-mistakes ci-workflow`).

## Changelog & issues
- `CHANGELOG.md` follows Keep a Changelog + SemVer. Every **user-facing** change (feature, bug fix, behavior change) gets an entry under `## [Unreleased]` in the right category (`Added`/`Changed`/`Fixed`/`Removed`/`Security`). Skip internal-only commits (refactor, docs, chore, tests, formatting) and anything reverted before release.
- Every bug or feature is tracked as a GitHub issue (`gh issue create` with `bug`/`enhancement` label); reference it from the changelog entry as `(#NN)`.
- When work ships via a PR, put `Closes #NN` in the PR body so the issue auto-closes on merge.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `Soinisi/OmpuDemoApp` (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles map to same-named labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
