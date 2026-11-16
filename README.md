# cowork-share · ShareBite

[![CI](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml/badge.svg)](https://github.com/SepinoudKarimi/cowork-share/actions/workflows/ci.yml)

**ShareBite** helps members of a coworking space buy everyday things together. Need half a loaf of bread? Post a request in a few seconds, your coworkers get notified, they claim their portion, and the cost is split automatically, down to the cent.

Available in **English**, **Deutsch** and **فارسی** (Persian, with a full right-to-left layout).

## Features

| Area           | What works                                                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard      | Greeting, quick-start templates, savings stats, "ending soon", your active shares, joinable requests                                                                                                                                        |
| Explore        | Search plus filters (category, status, deadline window, minimum available share, max price, sort), kept in the URL                                                                                                                          |
| Create request | % or quantity splits, photo upload, deadline shortcuts, live preview of the notification coworkers receive, translated validation                                                                                                           |
| Join           | Slider and presets, live cost / savings / "after you join" bar, you can't claim more than what's left, change or leave your share                                                                                                           |
| Lifecycle      | Open → Fully matched (automatic) → Purchasing ("I'll buy it") → Completed (receipt total re-splits the shares). Cancel (creator/admin), Expired (deadline passes while open)                                                                |
| Payments       | Estimated amounts only (MVP); the buyer or member ticks **Paid** for manual settlement                                                                                                                                                      |
| Chat           | Per-request group chat, participants only, with quick prompts                                                                                                                                                                               |
| Notifications  | New requests, joins/leaves, fully matched, purchasing, purchase confirmed, cancelled, expired, deadline in < 1 h, chat messages. In-app center, toasts, optional desktop notifications, per-type preferences                                |
| My activity    | Created / joined / pending / completed / history, total saved, spent, people shared with                                                                                                                                                    |
| Profile        | Name, role, bio, avatar colour, **language**, notification preferences, space members                                                                                                                                                       |
| i18n           | `react-i18next` with en/fa/de, browser-language detection on first visit, language persisted on the device and on the member's profile, locale-aware money, numbers, dates and quantities, plurals, Persian RTL with CSS logical properties |

## Tech stack

React 18 · TypeScript (strict) · Vite · Tailwind CSS v4 · shadcn/ui-style components on Radix · Lucide · React Router · TanStack Query · i18next / react-i18next · Supabase (Postgres, RLS, Realtime) · Vitest · React Testing Library · MSW · Playwright · ESLint · Prettier · GitHub Actions

## Getting started

Requirements: Node.js 20+ and npm.

```bash
git clone https://github.com/SepinoudKarimi/cowork-share.git
cd cowork-share
npm install
npm run dev            # http://localhost:5173
```

Without environment variables the app runs in **demo mode**: a complete in-browser backend with realistic sample data, stored in IndexedDB. Sign in by picking a member. To try the multi-member flow, open a second tab, sign in as someone else, and watch requests, joins, chat and notifications sync live.

### Environment variables

Copy `.env.example` to `.env.local` (never commit real values):

| Variable                 | Purpose                                                     |
| ------------------------ | ----------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | Supabase project URL. Leave empty for demo mode.            |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous (public) key. Leave empty for demo mode. |

## Scripts

| Command                           | What it does                                       |
| --------------------------------- | -------------------------------------------------- |
| `npm run dev`                     | Start the dev server                               |
| `npm run build`                   | Typecheck and production build                     |
| `npm run preview`                 | Serve the production build                         |
| `npm run lint`                    | ESLint (fails on any warning)                      |
| `npm run format` / `format:check` | Prettier write / check                             |
| `npm run typecheck`               | `tsc -b` in strict mode                            |
| `npm test`                        | Unit + component tests (Vitest, jsdom)             |
| `npm run test:coverage`           | Same, with coverage thresholds (80%) on core logic |
| `npm run test:e2e`                | Playwright end-to-end tests (desktop + mobile)     |
| `npm run check`                   | Everything CI runs, except E2E                     |

## Testing

| Layer                   | Tools                 | Where                                                                        |
| ----------------------- | --------------------- | ---------------------------------------------------------------------------- |
| Unit                    | Vitest                | `src/lib/*.test.ts`, `src/i18n/i18n.test.ts`, `src/api/mock/demoApi.test.ts` |
| API adapter             | Vitest + MSW          | `src/api/supabase/supabaseApi.test.ts` (mocked Supabase REST/RPC)            |
| Component / integration | React Testing Library | `src/test/*.test.tsx` (the full app on the demo backend)                     |
| End-to-end              | Playwright            | `e2e/*.spec.ts`                                                              |

What's covered:

- **Cost math:** percentage and quantity splits, cent-exact rounding, receipt re-splits, zero/negative/fractional quantities, the remaining-share limit.
- **Business rules:** status transitions, over-allocation, simultaneous claims of the last portion, expiry and deadline reminders, cross-space isolation, creator and buyer permissions, notification fan-out and preferences.
- **Forms:** validation and locale-typed prices (`6,50`, `۶٫۵`).
- **i18n:** key parity across the three catalogs, interpolation variables, plurals, persistence, RTL/LTR switching, Persian digits.
- **E2E:** sign-in → create a bread request → another member discovers and joins it → recalculated portions → fully matched → notifications → purchase completed → activity history. Also language switching, Persian RTL on desktop and mobile, unauthorized access, expired requests, invalid quantities and a two-tab race for the last portion.

Running locally:

```bash
npm test
npm run test:coverage            # report in coverage/index.html
npx playwright install chromium  # first time only
npm run test:e2e                 # builds and serves the app in demo mode on :4173
```

If Playwright's browser download is blocked on your network, use an installed Chrome: `PW_CHANNEL=chrome npm run test:e2e`.

E2E tests always run against the production build in **demo mode** (Supabase variables are forced empty), with a fresh, isolated browser context per test. They never touch a real backend.

## Architecture

```
src/
  api/types.ts              DataApi contract: the only thing the UI talks to
  api/mock/demoApi.ts       Demo backend (authorization, notifications, realtime via BroadcastChannel)
  api/mock/store.ts         IndexedDB persistence: one serialized read-modify-write transaction per mutation
  api/supabase/             Supabase backend (RLS reads, RPC writes, Realtime)
  i18n/                     i18next setup, en/fa/de catalogs, locale-aware formatters
  hooks/                    TanStack Query hooks, realtime sync, timers
  lib/                      Cost math, validation, filters, stats, notification rendering
  components/ui/            shadcn/ui-style components on Radix (RTL-aware via DirectionProvider)
  components/requests/      Request card, join dialog, chat, lifecycle, actions
  pages/                    Dashboard, Explore, Create, Details, Activity, Notifications, Profile, Sign-in
supabase/migrations/        0001 schema + RLS + RPCs, 0002 i18n (profile locale, notification params)
e2e/                        Playwright specs
```

### Authorization and concurrency

- **Supabase:** Row Level Security limits every read to members of the request's coworking space, and chat to its participants. Requests, participants and purchases have **no write policies**. Every change goes through `SECURITY DEFINER` functions (`join_request`, `start_purchase`, …) that check membership and role and `SELECT … FOR UPDATE` the request row, so two members can never claim the same remaining share.
- **Demo backend:** follows the same rules. Every mutation is a single IndexedDB read-write transaction, and these are serialized across browser tabs, so a stale read can't let two tabs claim the same portion.

### Internationalization

- Catalogs live in `src/i18n/locales/{en,fa,de}.json`. A unit test enforces identical keys and interpolation variables across all three.
- Errors and notifications travel as **keys + params**, so each member reads them in their own language. Stored English text remains as a fallback.
- `<html lang dir>` follows the active language. Layout uses CSS logical properties (`ms-*`, `ps-*`, `start-*`, `text-start`), and Radix receives the direction through `DirectionProvider`. Direction-bearing icons are mirrored in RTL.
- Names and other user content inside Persian sentences are wrapped in Unicode isolates (`{{name, bidi}}`), and user-entered text uses `dir="auto"`.

## Connecting Supabase

1. Create a project and apply `supabase/migrations/*.sql` in order (SQL editor or `supabase db push`).
2. Schedule maintenance (expiry and deadline reminders): `select cron.schedule('sharebite-maintenance', '* * * * *', 'select run_maintenance()');`
3. Create a coworking space and add members to `coworking_memberships`. Profiles are created automatically on sign-up.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The app then shows a magic-link sign-in.

## Known limitations

- The Supabase adapter is tested against MSW mocks, and the SQL has **not yet been run against a live Supabase project**.
- Notifications created by SQL functions include translatable params only for chat messages so far. Other types fall back to the stored English text until the remaining functions pass `p_params`. Database error messages from Supabase are shown untranslated.
- Payments are coordinated manually. There is no payment processing.
- Real Web Push (service worker + VAPID) is not implemented yet. `src/lib/push.ts` defines the extension point.

## Contributing

Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `ci:` …). CI must pass before merging into `main`.
