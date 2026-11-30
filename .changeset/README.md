# Package changes

Use `pnpm changeset` to describe release-relevant changes to the packages. Changesets
tracks package versions; the private Expo example is not published. See
[contributor guidance](../CONTRIBUTING.md#ci-and-versions) for the release setup.
Run `pnpm changeset:status` to inspect the pending release plan. GitHub Actions
opens a version PR and publishes checked package tarballs after that PR is merged
and npm trusted publishing is configured.
