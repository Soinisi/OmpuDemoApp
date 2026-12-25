# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- GitHub Actions workflow emails release notes via Gmail SMTP on published releases and manual dispatches. (#31)

## [1.2.0] - 2026-12-25

### Added
- Finnish public-site language option with an EN/FI cookie switcher; admin stays in English and stored content values render as entered. (#23)
- Netlify build ignore rule skips deploys when only non-runtime files change, while runtime changes still build and deploy. (#23)

### Changed
- Finnish public info texts now use corrected Om'pu, Bingot and Yhteystiedot copy with accurate hours, address, contact and subtitle defaults from ompu.fi; English copy is unchanged. (#23)

### Fixed
- Public navigation separates page links from the EN/FI language switcher with a divider, groups them on the right on mobile with matching font sizes, and keeps controls touch-friendly. (#23)
- Mobile `/drinks` tab strip now wraps instead of causing horizontal overflow, keeping all tabs visible and tappable. (#26)
- Public DJ lineup keeps today's DJ in Upcoming for the whole current local day instead of moving it to Past Sets when the day begins. (#29)
- Uploaded images no longer served corrupted on Netlify — `serverless-http` now handles image responses as binary. (#20)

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
