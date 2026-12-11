# Contributing to ShareBite

Thanks for your interest in contributing! This guide covers everything you
need to get started, whether you are fixing a typo or designing a new feature.

## Running locally

Prerequisites: Node.js 24 (or a recent LTS) and npm.

```bash
git clone https://github.com/SepinoudKarimi/cowork-share.git
cd cowork-share
npm install
npm run dev
```

The dev server starts a local Vite instance. Open the printed URL to use the
app.

### Demo mode

ShareBite ships with two API backends behind a single interface:

- **Demo mode** (default): when `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY` are unset or empty, the app runs against an
  in-browser mock API backed by `localStorage`. It simulates latency, signed-in
  users, Spaces, requests and matching so you can develop and test the full
  product surface without any infrastructure.
- **Supabase mode**: set both environment variables to real project values and
  the app talks to Supabase instead.

Most contributions, including all unit and end-to-end tests, are expected to
work in demo mode alone. If your change only makes sense against Supabase, say
so in the pull request and describe how you verified it.

## Branch naming and commits

Create a branch from `main` named after the change:

- `feat/space-invites`
- `fix/join-dialog-validation`
- `chore/upgrade-vite`
- `docs/deploy-workflow`

This project follows the [Conventional Commits](https://www.conventionalcommits.org/)
specification: `<type>(<optional scope>): <short description>`.

Common types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `build`,
`ci`, `perf`, `style`. Keep the subject line in the imperative mood and under
72 characters ("add invite expiry", not "added invite expiry"). Add a body when
the reasoning behind the change is not obvious from the diff.

## Pull request process

1. Fork or branch, then make your change with tests.
2. Make sure the whole verification pipeline passes locally:
   ```bash
   npm run verify
   ```
3. Push your branch and open a pull request against `main` using the PR
   template. Fill in the description, the type of change and the testing you
   did.
4. Keep pull requests focused: one logical change per PR is reviewed far faster
   than a batch.
5. Address review feedback with additional commits; avoid force-pushing once
   review has started.

CI runs Biome, type checking, unit tests with coverage thresholds, a
production build and Playwright end-to-end tests on every pull request. It must
be green before merge.

## Running tests

```bash
npm test               # unit and component tests (Vitest), watch-free run
npm run test:watch     # same suite in watch mode
npm run test:coverage  # unit tests with coverage thresholds enforced
npm run test:e2e       # Playwright end-to-end suite (demo backend)
npm run test:e2e:ui    # Playwright interactive UI for debugging specs
```

End-to-end specs run against a demo-mode build, so no Supabase credentials are
needed. When fixing a bug, add a regression test alongside the fix wherever
practical.

## Code style

Formatting and linting are handled by [Biome](https://biomejs.dev/):

```bash
npm run format   # write formatted files
npm run lint     # check lint rules
npm run biome:ci # CI-equivalent check (format, lint, imports)
```

Editor integration is optional; the CLI commands above are the source of truth.
Type checking (`npm run typecheck`) must pass with no new errors.

## Reporting bugs and requesting features

- **Bugs**: open an issue with the bug report template. Include reproduction
  steps, expected versus actual behaviour, and your browser and OS. Console
  output and screenshots help enormously.
- **Features**: open an issue with the feature request template describing the
  problem first and the proposed solution second. Alternatives you considered
  matter too.
- **Security issues**: do not open a public issue; contact the maintainers
  directly through the repository's private reporting channel.

Thank you for helping make ShareBite better!
