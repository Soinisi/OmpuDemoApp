# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Safe link syntax `[Label](https://example.com)` in admin-managed public text: http/https URLs and single-leading-slash same-site paths like `/drinks` render as clickable links opening in a new tab (`target="_blank" rel="noopener noreferrer"`), while unsafe schemes, protocol-relative `//host` or `/\host` URLs, malformed links and raw HTML stay escaped plain text. Applies to site texts, homepage content, drink, DJ, artist and artwork text, with link-syntax helper text in the admin forms. (#37)
- Admin-editable bilingual Art page description (`art_description` / `art_description_fi`) rendered on `/art` above Artists and Artworks, with EN/FI editing on `/admin/site` and seed defaults. (#37)
- Full bilingual EN/FI public copy staged in the dev seed data: English hero tagline `Drinks. Music. Art.` and Finnish `Juomaa, Musiikkia, Taidetta.`, translated homepage content, subtitles and drink descriptions, and production-derived drinks, DJs and artworks. (#37)

### Changed
- Gallery contact info (Joonika and the gallery's Facebook `OmPuGalleria` / Instagram `@ompugalleria` links) moves from pseudo-artist cards into the Art page description; the dev seed no longer carries fictional demo artists. (#37)

### Fixed
- Admin-managed public text no longer renders raw HTML — all site, drink, DJ, artist and artwork text is escaped on public pages and in admin list rows. (#37)
- Multiline admin text values (homepage content, art description, opening hours) no longer accumulate layout indentation on every save: textarea content and hidden language inputs now round-trip verbatim. (#37)
- Finnish public-copy typos and broken whitespace fixed (`Hanassa on Olvia…`, drink description spelling slips, homepage indentation debris). (#37)
- Multiline hero opening hours wrap on narrow screens instead of clipping. (#37)

## [1.2.0] - 2026-12-25

### Added
- Finnish public-site language option with an EN/FI cookie switcher; admin stays in English and stored content values render as entered. (#23)
- Netlify build ignore rule skips deploys when only non-runtime files change, while runtime changes still build and deploy. (#23)
- Bilingual EN/FI editing for all admin-editable site texts and drink, DJ, artist, and artwork text fields through per-field EN/FI toggles editing one box; a blank language inherits the other, both blank renders empty for optional fields, and names are required in at least one language. (#33)
- Editable site default texts now live in `data/site.json` for both languages instead of hardcoded fallback literals in code, with legacy shared values still rendering in both languages until edited. (#33)
- GitHub Actions workflow emails release notes via Gmail SMTP on published releases and manual dispatches. (#31)

### Changed
- DJ add/edit forms and bulk import require only DJ name and date; genre, time, and bio are optional. Bulk import deduplicates against a DJ's displayed name in either language. (#33)
- Clarified and visually styled admin help callouts and EN/FI inheritance notes across site settings, record forms, bulk DJ import, and backups so instructions stand out from regular labels. (#33)
- Admin input fields now have clearer outlines, backgrounds, and orange focus rings so text boxes stand out from the dark admin background. (#33)

### Fixed
- Public navigation separates page links from the EN/FI language switcher with a divider, groups them on the right on mobile with matching font sizes, and keeps controls touch-friendly. (#23)
- Mobile `/drinks` tab strip now wraps instead of causing horizontal overflow, keeping all tabs visible and tappable. (#26)
- Public DJ lineup keeps today's DJ in Upcoming for the whole current local day instead of moving it to Past Sets when the day begins. (#29)
- Uploaded images no longer served corrupted on Netlify — `serverless-http` now handles image responses as binary. (#20)
- Saving one admin site section now updates only that section with an inline Saved confirmation and preserves unsaved edits elsewhere; hero image actions swap only the hero image section. (#33)

## [1.1.0] - 2026-08-22

### Added
- Bulk DJ import on `/admin/djs` — paste the lineup as text, one DJ per line (`name | date | time | genre | bio`), with on-page format instructions. (#17, PR #16)

### Fixed
- DJ date validation now rejects impossible calendar dates (e.g. `31/02/2027`). (#18)

### Changed
- Deduplicated id-generation, sort, and nav-link logic in `server.js`. (#19)
- Admin passwords (`ADMIN/DJ/ART_PASSWORD`) trimmed at startup. (#19)

## [1.0.0] - 2026-07-01

Initial release: public pages (home, drinks, DJs, art), admin panel with role-based auth (master/dj/art), and Netlify blob persistence with backups.
