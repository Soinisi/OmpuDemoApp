# Releasing

Each release batch is prepared on a fresh `release/vX.Y.Z` branch from updated `main`.

1. Create `release/vX.Y.Z` from `main` for the release batch.
2. Have task PRs target the release branch, not `main`, so ordinary merges do not trigger a production deploy.
3. Before releasing, package the release on the release branch: bump `package.json` and `package-lock.json` version, update `CHANGELOG.md` with the dated `vX.Y.Z` section, and make sure tests pass.
4. Open one release PR from `release/vX.Y.Z` to `main` and merge it for a single Netlify production deploy.
5. Tag the merged commit `vX.Y.Z`, publish the GitHub release, and delete the release branch.
6. Start the next release batch from the updated `main`.

## Release notes email

Publishing a GitHub release emails its release notes through Gmail SMTP. Add these three repository secrets (Settings → Secrets and variables → Actions):

- `GMAIL_USERNAME` — Gmail address used to send the email.
- `GMAIL_APP_PASSWORD` — Gmail app password for that account (not the regular password).
- `RELEASE_EMAIL_TO` — comma-separated recipient addresses.

`.github/workflows/release-email.yml` runs on `release: published` and takes the `CHANGELOG.md` section for the tag, falling back to the GitHub release body when no changelog section exists. It sends plain text via `smtp.gmail.com:587` with STARTTLS.

Trigger an existing release manually:

```bash
gh workflow run release-email.yml -f tag=v1.2.0
```

Add `-f dry_run=true` to print the resolved subject, recipients, and body without sending. For a local dry run:

```bash
RELEASE_EMAIL_TO=you@example.com python3 scripts/send-release-email.py --tag v1.2.0 --dry-run
```
