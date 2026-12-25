# Releasing

Each release batch is prepared on a fresh `release/vX.Y.Z` branch from updated `main`.

1. Create `release/vX.Y.Z` from `main` for the release batch.
2. Have task PRs target the release branch, not `main`, so ordinary merges do not trigger a production deploy.
3. Before releasing, package the release on the release branch: bump `package.json` and `package-lock.json` version, update `CHANGELOG.md` with the dated `vX.Y.Z` section, and make sure tests pass.
4. Open one release PR from `release/vX.Y.Z` to `main` and merge it for a single Netlify production deploy.
5. Tag the merged commit `vX.Y.Z`, publish the GitHub release, and delete the release branch.
6. Start the next release batch from the updated `main`.
