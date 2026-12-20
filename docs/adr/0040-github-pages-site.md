# ADR 0040: GitHub Pages site with landing page and playable build

- Status: accepted
- Date: 2026-12-20

## Context

Seraphfall is a public repository and development is meant to be watched. There was no public URL: people had to clone the repo to see the game or the title art.

## Decision

Publish a GitHub Pages site from a GitHub Actions workflow (`.github/workflows/pages.yml`), triggered on every push to `master` and by hand.

- `site/index.html` is a small static landing page: the title art "The Three" (`assets/title.webp`, copied next to it at deploy time), the motto, a short description, a **Play in your browser** button and a link back to the repository.
- The game is deployed unchanged under `/play/`. All its paths are relative, so it needs no changes to run in a sub-path.
- Nothing is built; the workflow only copies files into `_site/`. Tools, ADRs and raw sources are not published.

Pages must use "GitHub Actions" as its source (repository Settings → Pages); serving from a branch folder would also render the ADRs.

## Consequences

- Every merge to `master` updates the public build within a minute or two.
- The landing page lives apart from the game's own title screen; changes to the title art reach both automatically.
