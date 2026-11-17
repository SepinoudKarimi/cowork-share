# cowork-share · ShareBite

[![CI](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml/badge.svg)](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml)

**ShareBite** helps any group buy everyday things together: a flat, a coworking space, a university class, a family, a neighbourhood. Each group is a private **Space**. Need half a loaf of bread or 2 kg out of a 5 kg bag of rice? Post a request in a few seconds, the other members get notified, they claim their portion, and the cost is split automatically, down to the cent.

Available in **English**, **Deutsch** and **فارسی** (Persian, with a full right-to-left layout). Installable as a PWA.

## Features

| Area             | What works                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spaces           | Create a Space (name, type, description, emoji/colour/cover, default language, currency, location, private or discoverable, open or approval-based joining). Be in many Spaces; switcher remembers the last one |
| Invitations      | Secure codes like `BERLIN-X7K9-M2QD` and links (`/join/<code>`); copy/share, regenerate, revoke, expiry and usage limits; preview before joining; clear messages for invalid/expired/revoked/used-up codes      |
| Members & roles  | Owner / admin / member with a permission matrix; approve or decline join requests, promote/demote, remove, transfer ownership, leave; light-weight trust badge from completed shares                              |
| Global dashboard | Everything across your Spaces: "needs your attention" (decide buyer, confirm purchase, pay back, ending soon, join requests), Space cards, opportunities, deadlines, latest updates, onboarding for new users    |
| Space dashboard  | Space header, prominent create + invite, quick-start chips, open requests, pending purchases, popular categories, members, activity feed                                                                         |
| Create request   | Mobile-first: Space → item → split & price → publish. Five split modes (percent, pieces, weight in g/kg, volume in ml/L, equal portions), templates, favourites, "buy again", smart duplicate detection          |
| Requests         | Search and filters kept in typed URL search params, join dialog with presets, lifecycle open → fully matched → purchasing → completed (receipt total re-splits) / cancelled / expired, per-request chat          |
| Notifications    | Labelled by Space; filters all/unread/important and per Space; global topics, followed categories, important-only, instant or daily digest, quiet hours, per-Space level (all/important/muted), de-duplication   |
| My activity      | Across all Spaces or one Space; savings and spending kept **per currency**; "buy again" from history                                                                                                             |
| i18n             | en/fa/de for every screen, locale-aware money/numbers/dates/units, plurals, Persian RTL; your language is independent of each Space's default                                                                    |

## Tech stack

React 19 · TypeScript 7 (strict) · Vite 8 · Tailwind CSS 4 · shadcn/ui-style components on Radix (`radix-ui`) · Lucide · **TanStack Router** (file-based, typed params and search, loaders, code splitting) · TanStack Query · Zod · i18next / react-i18next · Supabase (Postgres, RLS, RPC, Realtime) · vite-plugin-pwa · Vitest · React Testing Library · MSW · Playwright · **Biome** · GitHub Actions

Why each piece was kept, added or replaced is documented in [docs/DECISIONS.md](docs/DECISIONS.md).

## Getting started

Requirements: Node.js 22+ (CI uses 24) and npm.

```bash
git clone https://github.com/SepinoudKarimi/cowork-share.git
cd cowork-share
npm install
npm run dev            # http://localhost:5173
```

Without environment variables the app runs in **demo mode**: a complete in-browser backend with realistic sample data in IndexedDB. Sign in by picking a member:

- **Jordan Lee** is in three Spaces (owner of _Berlin Apartment_, admin of _Uni Study Group_, member of _Juniper Works_).
- **Lena Fischer** has no Space yet and sees the onboarding flow. Try joining with `BERLIN-H4KQ-7XMP` (open) or `RIVERSID-3NHU-6CYA` (needs approval by Hana Kim).
- Expired/revoked samples: `BERLIN-EXPD-2345`, `BERLIN-RVKD-2345`.

Open a second tab, sign in as someone else, and watch joins, chat and notifications sync live.

### Environment variables

Copy `.env.example` to `.env.local` (never commit real values):

| Variable                 | Purpose                                                     |
| ------------------------ | ----------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | Supabase project URL. Leave empty for demo mode.            |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous (public) key. Leave empty for demo mode. |

Only the public anon key ever reaches the browser. The service-role key must never be set in a `VITE_*` variable.

## Scripts

| Command                 | What it does                                           |
| ----------------------- | ------------------------------------------------------ |
| `npm run dev`           | Dev server (routes are generated on the fly)           |
| `npm run build`         | Typecheck and production build (with service worker)   |
| `npm run preview`       | Serve the production build                             |
| `npm run lint`          | Biome lint                                             |
| `npm run format`        | Biome format (write)                                   |
| `npm run biome`         | Biome lint + format + import sorting (write)           |
| `npm run biome:ci`      | Biome check, read-only, as in CI                       |
| `npm run typecheck`     | `tsc -b` in strict mode                                |
| `npm test`              | Unit + component tests (Vitest, jsdom)                 |
| `npm run test:coverage` | Same, with coverage thresholds on core logic           |
| `npm run test:e2e`      | Playwright end-to-end tests (desktop + mobile)         |
| `npm run verify`        | Everything CI runs, except E2E                         |

## Routes

| URL                                     | Page                                         |
| --------------------------------------- | -------------------------------------------- |
| `/`                                     | Global dashboard (onboarding without Spaces) |
| `/new`                                  | Quick create: pick a Space                   |
| `/spaces`, `/spaces/new`                | My Spaces + discovery, create a Space        |
| `/join`, `/join/:code`                  | Join by code or invite link                  |
| `/spaces/:spaceId/dashboard`            | Space dashboard                              |
| `/spaces/:spaceId/requests`             | Requests with typed search params            |
| `/spaces/:spaceId/requests/new`         | Create request (`?template=`, `?repeat=`)    |
| `/spaces/:spaceId/requests/:requestId`  | Request details and chat                     |
| `/spaces/:spaceId/members`, `/settings` | Members & invites, Space settings            |
| `/activity`, `/notifications`, `/settings` | Cross-Space activity, inbox, account     |

Old links (`/requests/:id`) redirect to the request inside its Space.

## Testing

| Layer                   | Tools                 | Where                                                                       |
| ----------------------- | --------------------- | --------------------------------------------------------------------------- |
| Unit                    | Vitest                | `src/lib/*.test.ts`, `src/i18n/i18n.test.ts`                                |
| Backend rules           | Vitest                | `src/api/mock/demoApi.test.ts` (Spaces, invites, roles, isolation, notify) |
| API adapter             | Vitest + MSW          | `src/api/supabase/supabaseApi.test.ts` (mocked Supabase REST/RPC)           |
| Component / integration | React Testing Library | `src/test/*.test.tsx` (the full routed app on the demo backend)             |
| End-to-end              | Playwright            | `e2e/*.spec.ts`                                                             |

What's covered:

- **Permissions:** the full role matrix, who may remove or promote whom, ownership transfer, archived Spaces being read-only.
- **Invites:** code format and alphabet, normalisation of typed/pasted codes and links, expiry, revocation, usage limits, brute-force rate limiting.
- **Cost allocation:** percent, pieces, weight, volume and equal splits, cent-exact largest-remainder rounding, receipt re-splits, the remaining-share limit, per-currency totals.
- **Notifications:** topic switches, followed categories, important-only, per-Space levels, quiet hours, digest batching, de-duplication.
- **Space logic:** isolation between Spaces, joins (open and approval), leaving and removal releasing open shares while keeping purchases in progress.
- **E2E:** create a Space → invite code → another user joins via link → sees the Space → creates and joins a weight-based request with correct costs → notifications → switching Spaces → isolation for outsiders → muting a Space → expired codes and rate limiting → unauthorized deep links → Persian and RTL on every major screen → the mobile quick-create flow. Plus the original bread journey and a two-tab race for the last portion.

```bash
npm test
npm run test:coverage            # report in coverage/index.html
npx playwright install chromium  # first time only
npm run test:e2e                 # builds and serves the app in demo mode on :4173
```

If Playwright's browser download is blocked on your network, use an installed Chrome: `PW_CHANNEL=chrome npm run test:e2e`. E2E tests always run against the production build in demo mode (Supabase variables forced empty), with a fresh browser context per test.

## Architecture

```
src/
  routes/                   File-based TanStack routes (guards, loaders, typed search params)
  router.tsx                Router + QueryClient factory (also used by component tests)
  api/types.ts              DataApi contract: the only thing the UI talks to
  api/mock/                 Demo backend: authorization, notifications, realtime via BroadcastChannel, IndexedDB
  api/supabase/             Supabase backend (RLS reads, RPC writes, Realtime)
  lib/                      Permissions, invites, cost math, matching, notification policy, schemas (Zod), stats
  i18n/                     i18next setup, en/fa/de catalogs, locale-aware formatters
  hooks/                    TanStack Query options/hooks, realtime sync
  components/spaces/        Space switcher, avatar, form, invite dialog, confirmations
  components/requests/      Request card, join dialog, chat, lifecycle, actions
  pages/                    Screens rendered by the routes
supabase/migrations/        0001 schema + RLS + RPCs, 0002 i18n, 0003 Spaces (safe in-place migration)
docs/DECISIONS.md           Stack audit, security model, data model, migration notes
```

### Security model (summary)

- Every read is limited by **Row Level Security** to members of the Space; requests, participants, memberships, invites and purchases have **no client write policies**. All changes go through `SECURITY DEFINER` RPCs that check the caller's role (`role_can`) and lock the affected rows, so joins, claims and role changes are transactional.
- Invite lookups are rate-limited per user (8 failed attempts / 15 min); failed attempts are recorded even though the lookup fails. Codes carry about 40 bits of randomness (8 symbols) from a 31-symbol alphabet without look-alike characters.
- Non-members get the same "not found" for a Space whether it exists or not. Previews never include requests or member lists.
- Inputs are validated with the same Zod schemas on the client and in the demo backend, and with SQL checks in Postgres.

Details: [docs/DECISIONS.md](docs/DECISIONS.md#security).

## Connecting Supabase

1. Create a project and apply `supabase/migrations/*.sql` in order (`supabase db push` or the SQL editor). `0003_spaces.sql` migrates an existing coworking database in place: each coworking space becomes a Space of type _coworking_, members keep their requests, and the first admin becomes owner.
2. Schedule maintenance (expiry, reminders and digests): `select cron.schedule('sharebite-maintenance', '* * * * *', 'select run_maintenance(); select send_digests();');`
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The app then shows a magic-link sign-in; profiles are created on sign-up and users create or join Spaces themselves.

## Known limitations

- The Supabase adapter is tested against MSW mocks; the SQL migrations have **not yet been run against a live Supabase project**.
- Payments are coordinated manually; there is no payment processing.
- Desktop notifications work while the app is open. Real Web Push (VAPID subscription + server sender) and email delivery are designed for (`src/lib/push.ts`, `digest_queue`) but not implemented.
- Discovery lists opt-in Spaces without location-based search.

## Contributing

Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `build:`, `ci:` …). CI must pass before merging into `main`.
