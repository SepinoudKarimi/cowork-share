# 🍕 ShareBite

> Split everyday purchases with the people around you.

[![CI](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml/badge.svg)](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/demo-live-brightgreen)](https://sepinoudkarimi.github.io/cowork-share/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

---

ShareBite lets any group buy everyday things together. Create a **Space** for your flat, coworking desk, study group, or family. Post a request — half a loaf of bread, 2 kg from a 5 kg bag of rice, three portions of coffee — other members claim their share, and the cost splits automatically to the cent. Five split modes cover whatever unit makes sense: percent, pieces, weight, volume, or equal portions. No account needed to try it: clone the repo, `npm run dev`, pick a user, and you're live.

---

## Live Demo

**[https://sepinoudkarimi.github.io/cowork-share/](https://sepinoudkarimi.github.io/cowork-share/)**

The demo runs entirely in-browser with realistic sample data. No sign-up, no Supabase credentials needed.

| User | What you'll see |
| ---- | --------------- |
| **Jordan Lee** | Owner of _Berlin Apartment_, admin of _Uni Study Group_, member of _Juniper Works_ — good for exploring the full feature set |
| **Lena Fischer** | No Space yet — walks you through onboarding. Try joining with `BERLIN-H4KQ-7XMP` (open) or `RIVERSID-3NHU-6CYA` (needs approval by Hana Kim) |

**Sample invite codes:**

| Code | Type |
| ---- | ---- |
| `BERLIN-H4KQ-7XMP` | Open — joins immediately |
| `RIVERSID-3NHU-6CYA` | Approval-required |
| `BERLIN-EXPD-2345` | Expired |
| `BERLIN-RVKD-2345` | Revoked |

Open a second tab, sign in as a different user, and watch joins, chat, and notifications sync live.

---

## Features

| Area | What works |
| ---- | ---------- |
| **Spaces** | Create a Space with name, type, description, emoji/colour/cover, default language, currency, location, private or discoverable, open or approval-based joining. Be in many Spaces; switcher remembers the last one. |
| **Invitations** | Invite codes like `BERLIN-X7K9-M2QD` and shareable links; copy/share, regenerate, revoke, expiry and usage limits; preview before joining; clear errors for invalid/expired/revoked/used-up codes. |
| **Members & roles** | Owner / admin / member permission matrix; approve or decline join requests; promote, demote, remove, transfer ownership, leave; lightweight trust badge from completed shares. |
| **Global dashboard** | Everything across your Spaces: items needing attention (decide buyer, confirm purchase, pay back, ending soon, join requests), Space cards, deadlines, latest updates, onboarding for new users. |
| **Space dashboard** | Space header, prominent create + invite, quick-start chips, open requests, pending purchases, popular categories, members, activity feed. |
| **Requests** | Five split modes: percent, pieces, weight (g/kg), volume (ml/L), equal portions. Templates, favourites, "buy again", smart duplicate detection. Lifecycle: open → fully matched → purchasing → completed (receipt re-splits) or cancelled/expired. Per-request chat. |
| **Notifications** | Labelled by Space; filters by all/unread/important and per Space; global topics, followed categories, important-only, instant or daily digest, quiet hours, per-Space level (all/important/muted), de-duplication. |
| **My Activity** | Across all Spaces or one Space; savings and spending tracked per currency; "buy again" from history. |
| **i18n** | English, German, Persian (فارسی) with full RTL layout on every screen; locale-aware money, numbers, dates, and units; your language is independent of each Space's default. |
| **PWA** | Installable on desktop and mobile; service worker; app icons. |
| **Realtime** | Live sync via BroadcastChannel (demo) and Supabase Realtime — joins, chat, and notifications appear in every open tab instantly. |

---

## Tech Stack

| Technology | Why it's here |
| ---------- | ------------- |
| **React 19** | Concurrent rendering; used with strict mode throughout. |
| **TypeScript 7 (strict)** | Catches whole classes of bugs at compile time; all API types flow end-to-end. |
| **Vite 8** | Fast dev server; generates TanStack routes automatically; bundles the PWA service worker. |
| **TanStack Router** | File-based routing with typed path params and search params, loaders, and code splitting — no runtime surprises from untyped URLs. |
| **TanStack Query** | Server state, caching, and background refetch without manual loading flags. |
| **Tailwind CSS 4** | Utility-first; keeps styles co-located with components and avoids dead CSS. |
| **Radix UI** | Accessible headless primitives (dialog, dropdown, tabs, etc.) styled to match the design. |
| **Zod** | Runtime-validated schemas shared between the UI and both backends (demo and Supabase). |
| **i18next / react-i18next** | Mature i18n with plural rules, locale-aware formatters, and React Suspense integration. |
| **Supabase** | Postgres with Row Level Security, `SECURITY DEFINER` RPCs for transactional writes, and Realtime subscriptions. |
| **vite-plugin-pwa** | Service worker generation and Web App Manifest, precaching the production build. |
| **Vitest + RTL + MSW** | Fast unit and component tests in jsdom; MSW intercepts Supabase REST/RPC at the network layer. |
| **Playwright** | Full E2E suite covering multi-tab sync, RTL, mobile, and permission edge cases. |
| **Biome** | Single tool for lint, format, and import sorting; faster than ESLint + Prettier and consistent in CI. |

Full rationale for each choice is in [docs/DECISIONS.md](docs/DECISIONS.md).

---

## Getting Started

**Requirements:** Node.js 22+ (CI uses 24) and npm.

```bash
git clone https://github.com/SepinoudKarimi/cowork-share.git
cd cowork-share
npm install
npm run dev    # http://localhost:5173
```

Without environment variables the app starts in **demo mode**: a full in-browser backend with realistic sample data stored in IndexedDB. No Supabase account needed.

### Environment Variables

Copy `.env.example` to `.env.local` (never commit real values):

| Variable | Purpose |
| -------- | ------- |
| `VITE_SUPABASE_URL` | Supabase project URL. Leave empty for demo mode. |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous (public) key. Leave empty for demo mode. |

Only the public anon key ever reaches the browser. Never put the service-role key in a `VITE_*` variable.

<details>
<summary>Connecting a live Supabase project</summary>

1. Create a project and apply `supabase/migrations/*.sql` in order (`supabase db push` or the SQL editor). `0003_spaces.sql` migrates an existing coworking database in place: each coworking space becomes a Space of type _coworking_, members keep their requests, and the first admin becomes owner.
2. Schedule maintenance (expiry, reminders, digests):
   ```sql
   select cron.schedule(
     'sharebite-maintenance',
     '* * * * *',
     'select run_maintenance(); select send_digests();'
   );
   ```
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The app then shows a magic-link sign-in; profiles are created on sign-up.

</details>

---

## Scripts

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Dev server — routes generated on the fly |
| `npm run build` | Typecheck + production build (with service worker) |
| `npm run preview` | Serve the production build |
| `npm run lint` | Biome lint |
| `npm run format` | Biome format (write) |
| `npm run biome` | Biome lint + format + import sorting (write) |
| `npm run biome:ci` | Biome check, read-only, as in CI |
| `npm run typecheck` | `tsc -b` in strict mode |
| `npm test` | Unit + component tests (Vitest, jsdom) |
| `npm run test:coverage` | Same, with coverage thresholds on core logic |
| `npm run test:e2e` | Playwright end-to-end tests (desktop + mobile) |
| `npm run verify` | Everything CI runs, except E2E |

---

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

<details>
<summary>Security model</summary>

- Every read is limited by **Row Level Security** to members of the Space. Requests, participants, memberships, invites, and purchases have no client write policies — all changes go through `SECURITY DEFINER` RPCs that check the caller's role (`role_can`) and lock affected rows, so joins, claims, and role changes are transactional.
- Invite lookups are rate-limited per user (8 failed attempts / 15 min); failed attempts are recorded even when the lookup fails. Codes carry ~40 bits of randomness from a 31-symbol alphabet that excludes look-alike characters.
- Non-members receive the same "not found" for a Space whether it exists or not. Previews never include requests or member lists.
- Inputs are validated with the same Zod schemas on the client, in the demo backend, and with SQL checks in Postgres.

Full details: [docs/DECISIONS.md#security](docs/DECISIONS.md#security).

</details>

---

## Routes

| URL | Page |
| --- | ---- |
| `/` | Global dashboard (onboarding without Spaces) |
| `/new` | Quick create: pick a Space |
| `/spaces`, `/spaces/new` | My Spaces + discovery, create a Space |
| `/join`, `/join/:code` | Join by code or invite link |
| `/spaces/:spaceId/dashboard` | Space dashboard |
| `/spaces/:spaceId/requests` | Requests with typed search params |
| `/spaces/:spaceId/requests/new` | Create request (`?template=`, `?repeat=`) |
| `/spaces/:spaceId/requests/:requestId` | Request details and chat |
| `/spaces/:spaceId/members`, `/settings` | Members & invites, Space settings |
| `/activity`, `/notifications`, `/settings` | Cross-Space activity, inbox, account |

Old links (`/requests/:id`) redirect to the request inside its Space.

---

## Testing

```bash
npm test                             # unit + component tests
npm run test:coverage                # report at coverage/index.html
npx playwright install chromium      # first time only
npm run test:e2e                     # production build in demo mode on :4173
```

If Playwright's browser download is blocked, use an installed Chrome: `PW_CHANNEL=chrome npm run test:e2e`.

| Layer | Tools | Location |
| ----- | ----- | -------- |
| Unit | Vitest | `src/lib/*.test.ts`, `src/i18n/i18n.test.ts` |
| Backend rules | Vitest | `src/api/mock/demoApi.test.ts` |
| API adapter | Vitest + MSW | `src/api/supabase/supabaseApi.test.ts` |
| Component / integration | React Testing Library | `src/test/*.test.tsx` |
| End-to-end | Playwright | `e2e/*.spec.ts` |

<details>
<summary>What's covered</summary>

- **Permissions:** full role matrix; who may remove or promote whom; ownership transfer; archived Spaces being read-only.
- **Invites:** code format and alphabet; normalisation of typed/pasted codes and links; expiry, revocation, usage limits, brute-force rate limiting.
- **Cost allocation:** percent, pieces, weight, volume, and equal splits; cent-exact largest-remainder rounding; receipt re-splits; remaining-share limit; per-currency totals.
- **Notifications:** topic switches; followed categories; important-only; per-Space levels; quiet hours; digest batching; de-duplication.
- **Space logic:** isolation between Spaces; joins (open and approval); leaving and removal releasing open shares while keeping purchases in progress.
- **E2E:** create a Space → invite code → another user joins via link → sees the Space → creates and joins a weight-based request with correct costs → notifications → switching Spaces → isolation for outsiders → muting a Space → expired codes and rate limiting → unauthorized deep links → Persian RTL on every major screen → mobile quick-create flow. Plus the original bread journey and a two-tab race for the last portion.

</details>

---

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide. The short version: use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `build:`, `ci:`) and make sure CI passes before opening a PR. All PRs are welcome.

---

## License

MIT — see [LICENSE](LICENSE).

---

## Known Limitations

- The Supabase adapter is tested against MSW mocks; the SQL migrations have **not yet been run against a live Supabase project**.
- Payments are coordinated manually — there is no payment processing.
- Desktop notifications work while the app is open. Real Web Push (VAPID + server sender) and email delivery are designed for (`src/lib/push.ts`, `digest_queue`) but not yet implemented.
- Discovery lists opt-in Spaces without location-based search.

