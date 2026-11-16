# ShareBite — buy together at your coworking space

Split everyday purchases (a loaf of bread, a crate of oat milk, a mega-pack of sticky notes) with the people at the next desk. Create a request in seconds, coworkers get notified, they claim their portion, and the cost is split automatically.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # share math + backend rules (incl. concurrent-join race)
npm run build
```

With no environment variables the app runs in **demo mode**: a full in-browser backend with realistic sample data (stored in `localStorage`).

**Try the multi-member flow:** open the app in two tabs and use the avatar menu → *act as another member* in one of them. Each tab is a different member; requests, joins, chat messages and notifications sync between tabs in real time.

## Features

| Area | What works |
| --- | --- |
| Dashboard | Hero with quick-start templates, savings stats, "Ending soon", your active shares, joinable requests |
| Explore | Search + filters (category, status, deadline window, min. available share, max price, sort), synced to the URL |
| Create request | % or quantity splits, photo upload, deadline shortcuts, live preview of the notification coworkers get |
| Join | Slider/presets, live cost / savings / "after you join" bar, can't exceed what's left, change or leave your share |
| Lifecycle | Open → Fully matched (automatic) → Purchasing ("I'll buy it") → Completed (enter receipt total; shares are re-split to the cent) · Cancel (creator) · Expired (deadline passes while open) |
| Payments | Estimated amounts only; buyer/members tick "Paid" for manual settlement |
| Chat | Per-request group chat, participants only, with quick prompts |
| Notifications | New requests, joins/leaves, fully matched, purchasing, purchase confirmed, cancelled, expired, deadline in < 1h, chat messages · in-app center + toasts · optional desktop notifications · per-type preferences |
| My activity | Created / joined / pending / completed / history, total saved, spent, people shared with |
| Profile | Name, role, bio, avatar colour, notification preferences, space members |

## Architecture

```
src/
  api/types.ts            DataApi contract — the only thing the UI talks to
  api/mock/demoApi.ts     Demo backend (localStorage + Web Locks + BroadcastChannel)
  api/supabase/           Supabase backend (RLS reads, RPC writes, Realtime)
  hooks/queries.ts        TanStack Query hooks + mutations
  hooks/useRealtimeSync   Realtime → cache invalidation, toasts, desktop push, maintenance tick
  lib/share-math.ts       Cost splitting (largest-remainder, never loses a cent)
  lib/push.ts             PushChannel abstraction (browser now, Web Push later)
  components/ui/          shadcn/ui-style components on Radix
  components/requests/    Request card, join dialog, chat, lifecycle, actions
  pages/                  Dashboard, Explore, Create, Details, Activity, Notifications, Profile
supabase/migrations/0001_init.sql
```

### Server-side authorization & concurrency

* **Supabase:** Row Level Security limits every read to members of the request's coworking space (chat to participants only). Requests, participants and purchases have **no write policies**: every change goes through `SECURITY DEFINER` functions (`join_request`, `start_purchase`, …) that check membership/role and `SELECT … FOR UPDATE` the request row, so two members can never claim the same remaining share. Notifications are created inside those functions/triggers and honour each user's preferences.
* **Demo backend:** mirrors the same rules — each mutation runs inside an exclusive cross-tab Web Lock, re-reads state inside the lock and validates before writing.

## Connecting Supabase

1. Create a project and run `supabase/migrations/0001_init.sql` (SQL editor or `supabase db push`).
2. Schedule maintenance (expiry + deadline reminders): `select cron.schedule('sharebite-maintenance', '* * * * *', 'select run_maintenance()');`
3. Create a coworking space and add members to `coworking_memberships` (profiles are created automatically on sign-up).
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`. The app then shows a magic-link sign-in and uses the Supabase backend.

> The Supabase adapter and SQL are written against the documented APIs but have **not** been run against a live project yet — expect to iterate on them when you first connect one. The demo backend is what's been exercised end to end.

### Push notifications later

`lib/push.ts` defines a `PushChannel` interface. To add real Web Push: register a service worker, store VAPID subscriptions in a `push_subscriptions` table, and send from an Edge Function triggered by inserts into `notifications`.
