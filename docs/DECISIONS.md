# Decisions

How ShareBite moved from a single-coworking app to a multi-Space platform, and why each technology was kept, added or replaced. Prefer stable releases; replace only when there is a concrete benefit.

## Technology audit

| Area              | Decision                                   | Why                                                                                                                                                                                                                                                                                          |
| ----------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React             | **Upgraded** 18 → 19                       | Stable; `ref` as a prop removes `forwardRef` boilerplate in the UI kit. No breaking behaviour in our code.                                                                                                                                                                                   |
| TypeScript        | **Upgraded** to 7, strict                  | Native compiler, much faster `tsc -b`; strict mode was already on. `baseUrl` removed (path aliases use `paths` only).                                                                                                                                                                        |
| Vite              | **Upgraded** to 8                          | Rolldown bundler, sub-second builds. `import.meta.dirname` replaces `__dirname`.                                                                                                                                                                                                             |
| Routing           | **Replaced** React Router 6 → TanStack Router | The Spaces model made routing central: nested `/spaces/:spaceId/...` layouts, auth guards (`beforeLoad`), data loaders that prefetch through the Query cache, and URL state for filters. TanStack Router types params **and search params** end to end (Zod `validateSearch`), generates the route tree from files and code-splits each route automatically. `react-router-dom` was removed. |
| Data fetching     | **Kept** TanStack Query 5                  | Already in place; now exposed as `queryOptions` so route loaders (`ensureQueryData`) and components share one cache and key scheme.                                                                                                                                                         |
| Validation        | **Added** Zod 4                            | One schema per input (Space, invite, request, preferences) used by forms, the demo backend and as route search schemas. Error messages are i18n keys.                                                                                                                                        |
| Forms             | **Not adopted:** TanStack Form             | Forms are small and already structured as "state + Zod `safeParse` + translated field errors". A form library would add a dependency without removing meaningful code. Revisit if forms grow (multi-step, arrays).                                                                            |
| Lint/format       | **Replaced** ESLint + Prettier → Biome 2   | One fast tool for lint, format and import sorting with a single config; recommended rules including accessibility (a11y). CI runs `biome ci`. Markdown and generated files are excluded.                                                                                                       |
| UI primitives     | **Kept** shadcn/ui pattern, moved to unified `radix-ui` | Same components; one package instead of a dozen `@radix-ui/*` packages. `Direction.Provider` carries RTL to all primitives.                                                                                                                                                   |
| Styling           | **Kept** Tailwind CSS 4                    | Logical properties (`ms-*`, `start-*`) make RTL work without duplicate styles.                                                                                                                                                                                                              |
| Icons             | **Kept** Lucide                            | Tree-shakeable, consistent; directional icons are mirrored with `rtl:-scale-x-100`.                                                                                                                                                                                                         |
| Dates & numbers   | **Kept** `Intl` (no date library)          | `Intl.DateTimeFormat`, `RelativeTimeFormat`, `NumberFormat` (currency and `unit` style for g/kg/ml/L) cover all needs in en/fa/de, including Persian digits, with zero bundle cost.                                                                                                           |
| i18n              | **Kept** i18next / react-i18next           | Mature plural and interpolation support; added a `bidi` formatter (Unicode isolates) for names inside Persian sentences.                                                                                                                                                                     |
| Backend           | **Kept** Supabase                          | Postgres + RLS + RPC is a good fit for strict per-Space isolation; Realtime powers live updates.                                                                                                                                                                                            |
| Client state      | **No new library**                         | Server state lives in TanStack Query, navigation state in the URL, the few per-device values (language, last Space, theme) in `localStorage`. A global store would duplicate state.                                                                                                         |
| PWA               | **Added** vite-plugin-pwa                  | Installable app with an offline shell; registration is skipped under automation so tests stay deterministic.                                                                                                                                                                                |
| Testing           | **Kept, upgraded** Vitest 5, RTL, MSW 3, Playwright | Component tests render the real router with a memory history; E2E runs the production build in demo mode.                                                                                                                                                                        |
| Package manager   | **Kept** npm                               | Lockfile and CI already use it; switching to pnpm/bun brings no benefit for a single package.                                                                                                                                                                                              |
| CI                | **Kept** GitHub Actions, Node 24           | Biome → typecheck → unit/component tests with coverage → build, then Playwright (desktop + mobile).                                                                                                                                                                                        |

## Domain model

- A **Space** is the unit of privacy. Every request, participant, message, invite and join request belongs to exactly one Space; a request's currency is fixed by its Space.
- **Memberships** carry a role: `owner` (exactly one), `admin`, `member`. The permission matrix lives in `src/lib/permissions.ts` and is mirrored by `role_can()` in SQL:

| Permission                        | Owner | Admin | Member |
| --------------------------------- | :---: | :---: | :----: |
| View, create/join requests, chat  |   ✓   |   ✓   |   ✓    |
| Leave the Space                   |  –¹   |   ✓   |   ✓    |
| Edit Space details                |   ✓   |   ✓   |   –    |
| Manage invites, approve joins     |   ✓   |   ✓   |   –    |
| Remove members                    |   ✓   | members only | –  |
| Change roles                      |   ✓   |   –   |   –    |
| Moderate (cancel) any request     |   ✓   |   ✓   |   –    |
| Archive, delete, transfer ownership |  ✓   |   –   |   –    |

¹ The owner transfers ownership first.

- **Edge cases.** Leaving or being removed releases the member's shares in _open_ requests (others are notified) but keeps their part of purchases already in progress, so everyone can settle up; they are shown as "former member". Archived Spaces are read-only for everyone until the owner restores them. Deleting a Space requires typing its name and is owner-only.

## Sharing modes

All modes store integer base units so splits stay exact: percent (100), pieces, weight in grams, volume in millilitres, equal portions. Costs are split with the largest-remainder method, so the parts always add up to the total in cents. The receipt total replaces the estimate once purchased.

## Notifications

`decideDelivery()` (`src/lib/notification-policy.ts`) is a pure function used by both backends:

1. Per-topic switch and followed categories (new requests only).
2. Priority: _critical_ (your purchase/share changed), _membership_, _discovery_ (new requests in the Space).
3. Space level: `all`, `important` (critical + membership), `muted` (critical only). Global "important only" behaves like `important` everywhere.
4. Frequency `digest` queues discovery notifications for one daily summary per Space.
5. Quiet hours deliver silently (inbox, no toast/push).
6. A `dedupe_key` prevents duplicates (e.g. repeated deadline reminders).

Delivery channels are pluggable (`src/lib/push.ts`): the browser channel exists today; Web Push and email would read the same notification rows and `digest_queue`.

## Security

- **Isolation:** RLS policies allow reads only to members of the row's Space (`is_space_member`). Non-members can't distinguish "doesn't exist" from "not allowed".
- **Writes:** no client write policies on core tables. RPCs are `SECURITY DEFINER`, set `search_path`, check `auth.uid()` and the role, and lock rows (`FOR UPDATE`) so joins, last-portion claims, approvals and ownership transfers are atomic.
- **Invites:** 8 random symbols from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` via rejection sampling (`crypto.getRandomValues`), prefixed with the Space name for readability. Failed lookups are logged in `invite_attempts`, and more than 8 per user per 15 minutes are refused. The lookup function returns `null` instead of raising so the attempt is committed.
- **Validation:** Zod schemas on the client and in the demo backend; CHECK constraints and RPC checks in Postgres.
- **Secrets:** only the anon key is used in the browser. `.env*` files are git-ignored; no service-role key is referenced anywhere in the frontend.

## Data migration (0003_spaces.sql)

The migration is additive and in place, so existing coworking data is preserved:

1. `coworking_spaces` → `spaces` and `coworking_memberships` → `space_memberships` (renamed, new columns with safe defaults: type `coworking`, private, open joining).
2. One owner per Space is promoted (earliest admin, else earliest member), enforced by a partial unique index.
3. Requests get `currency` from their Space; notifications get `space_id`, `priority`, `silent`, `dedupe_key`.
4. New tables: `space_invites`, `space_join_requests`, `invite_attempts`, `space_notification_prefs`, `digest_queue`, `favorite_items`.
5. RPCs are recreated with Space checks, and RLS policies are replaced.

The migration has been reviewed and exercised through the MSW-mocked adapter tests, but **not yet applied to a live Supabase project**; run it on a staging copy first.
