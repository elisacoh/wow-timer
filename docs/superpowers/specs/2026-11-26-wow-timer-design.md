# WoW Timer — Design Spec (V1)

**Date:** 2026-11-26  
**Status:** Approved for implementation planning  
**Product:** PWA to track time spent on World of Warcraft, doodle visual style

---

## 1. Goal & scope

### In scope (V1)

- Installable PWA (Vite + React + TypeScript)
- Timer (play/pause) with live chrono
- Weekly doodle grid (Sun→Sat, hour cells, proportional fill)
- Session CRUD for Player (edit / delete / add forgotten sessions)
- Insights tab as placeholder
- Global mini play/pause on every view
- Supabase as global source of truth + IndexedDB for local/offline
- Magic Link auth; Player + Viewer (read-only) via `tracker_members`
- Realtime live chrono for Player (multi-device) and Viewer
- Best-effort 3h continuous-play notification (no Web Push)
- Timezone: display/boundaries in `Asia/Jerusalem`; storage UTC; week starts Sunday

### Out of scope (V1)

- Web Push / guaranteed notifications when PWA is closed
- Month view (selector reserved for later)
- Insights calculations / charts
- CRDTs or a dedicated sync backend
- Password auth, anonymous accounts

---

## 2. Stack

| Layer | Choice |
|-------|--------|
| App | Vite + React + TypeScript |
| PWA | `vite-plugin-pwa` |
| Local store | IndexedDB (optimistic UI + offline) |
| Cloud | Supabase (Auth, Postgres, RPC, Realtime) |
| Mutations | Client UUID + mutation queue → Supabase RPC |
| Styling | Doodle aesthetic (irregular strokes, paper-like feel, handwritten display type) |

---

## 3. Roles & auth

### Auth

- Email **Magic Link** only (Supabase Auth)
- No passwords, no anonymous users

### Roles

| Role | Capabilities |
|------|----------------|
| **Player** | Own tracker; play/pause; create/edit/delete sessions; invite Viewers |
| **Viewer** | Read-only: live timer state, weekly grid, Insights placeholder; **no** timer control, **no** session edits |

### Membership

- Table `tracker_members` links a Player’s tracker to a Viewer user
- Magic Link authenticates the Viewer but **does not** grant tracker access by itself
- Access requires a row in `tracker_members` (invitation accepted / granted by Player)

### Invitation flow (V1)

1. Player enters Viewer email → insert `tracker_members` with `status: 'pending'`, `memberUserId: null`
2. Viewer receives Magic Link (sign-in email) and authenticates
3. On first authenticated session, bind pending invite(s) for that email → set `memberUserId`, `status: 'active'`
4. Player can later set `status: 'revoked'` to remove access

---

## 4. Data model

### Session

Each uninterrupted play period is one session.  
`Play → Pause → Play → Pause` ⇒ **two** sessions.

```ts
interface Session {
  id: string;          // client-generated UUID (idempotent)
  userId: string;      // Player owner
  startedAt: string;   // ISO UTC
  endedAt: string | null;
  createdAt: string;   // ISO UTC
  updatedAt: string;   // ISO UTC
  deletedAt: string | null; // soft delete for sync
  version: number;     // server-incremented for concurrency detection
}
```

### Membership

```ts
interface TrackerMember {
  id: string;
  trackerOwnerId: string; // Player user id
  memberUserId: string | null; // set once Viewer accepts / signs up
  invitedEmail: string;
  role: 'viewer';
  status: 'pending' | 'active' | 'revoked';
  createdAt: string;
  updatedAt: string;
}
```

Access rule: Viewer may read a Player’s sessions only when `status === 'active'` and `memberUserId` matches the authenticated user. Pending invites are matched by email at first Magic Link sign-in, then `memberUserId` is bound and status becomes `active`.

### Active session constraint

```sql
CREATE UNIQUE INDEX unique_active_session
ON sessions (user_id)
WHERE ended_at IS NULL
AND deleted_at IS NULL;
```

At most one non-deleted active session per Player.

---

## 5. Sync architecture

### Source of truth

- **Supabase / PostgreSQL** — global canonical state
- **IndexedDB** — local source for immediate UI and offline use

### Mutation cycle

```
User action (Play · Pause · Edit · Delete · Add)
  → IndexedDB + Mutation Queue
  → Optimistic UI update
  → Supabase RPC (validation · conflict resolution · idempotency)
  → PostgreSQL canonical state
  → Supabase Realtime propagates confirmed state
  → Player PC · Player Mobile · Viewer
```

Sensitive mutations go through **PostgreSQL RPC** for atomicity.

### Offline queue

- Preserve **real action timestamps** (when the user pressed play/pause), not only sync time
- Client-generated UUIDs make mutations **idempotent**
- Explicit conflict handling (see below); `updatedAt` alone is insufficient
- Server `version` field complements `updatedAt` for concurrent modification detection

### Realtime & reconciliation

Realtime is **not** guaranteed delivery. Reconcile (pull canonical state) on:

- App launch
- Network reconnection
- Realtime channel reconnection
- App returning to foreground

### Multi-device play

- If a second device starts the timer while a session is active → **join** the existing active session (do not create a second one)
- Unique partial index enforces this at the DB layer

### Sync status UI (doodle, discrete)

| State | Meaning |
|-------|---------|
| All synced | À jour |
| Syncing… | Synchronisation en cours |
| Offline · Saved locally | Hors ligne, file locale |
| Session needs review | Conflit détecté — Player must resolve |

Viewer also sees an indicator when data may be stale (e.g. Realtime dropped): chrono may keep ticking locally while Player already stopped.

---

## 6. Conflicts, overlaps & stats

### Ambiguous conflicts

- Do **not** arbitrarily close a session
- Keep original data and flag **Session needs review** for the Player to confirm a fix

### Overlapping intervals

- Stats and totals must use the **union** of intervals, not a naive sum of durations
- Example: two offline devices record overlapping ranges → counted once for shared time

### Soft deletes

- `deletedAt` propagates across devices so deletes sync cleanly

---

## 7. Screens

### 7.1 Timer

- Large central chrono `HH:MM:SS` (doodle type)
- One large control: **Play** (idle) / **Pause** (running)
- Status label (“en jeu” / “à l’arrêt”) + start time when running
- Under chrono: **total today** + **total this week** (live, includes active session; union-based)
- Bottom nav: Timer · Semaine · Insights + global mini play/pause
- Tick is 100% client-side from `startedAt` (Player and Viewer)
- Viewer: same layout, control disabled/hidden
- ~3h continuous play → best-effort local Notification API (V1 limitation: not reliable if PWA fully closed)

### 7.2 Weekly grid (doodle)

- Columns: **Sunday → Saturday**
- Rows: **00:00–23:59** (24 hours), vertical scroll
- Default scroll: first play session of the week, or **08:00** if none
- Cell fill **proportional to minutes** played (e.g. 20:15–20:45 fills half of the 20:00 cell)
- Hand-drawn / irregular fill (not perfect rectangles)
- Active session fills live
- Week title + prev/next week navigation + **This week** jump-back
- Week total updates live (includes active session)
- Tap day column → **bottom sheet** (mobile) / **popover** (desktop) with day detail
- Player can **edit / delete / add** sessions from day detail (and equivalent flows)
- Viewer: read-only
- Month/Week selector: deferred; not blocking V1

### 7.3 Insights (placeholder)

- Tab present with doodle empty state (“Bientôt — stats, streaks…”)
- No charts or aggregates in V1
- Global mini play/pause + nav still available

---

## 8. Session editing (Player only)

Required in V1 because forgotten running timers would corrupt stats.

Player can:

- Edit `startedAt` / `endedAt`
- Soft-delete a session
- Add a forgotten session manually

Viewer: none of the above.

Validations (RPC):

- `endedAt >= startedAt` when ended
- Respect unique active session constraint
- Prefer surfacing overlap/review rather than silent destructive merges

---

## 9. Time & duration rules

- Store timestamps in **UTC**
- Day/week boundaries and labels use **`Asia/Jerusalem`** (handle DST)
- Week starts **Sunday**
- Displayed durations computed to the **minute** (no rounding by hour cell for totals)
- Sessions crossing midnight split across the two calendar days for the grid; totals still from real intervals (union)
- Weekly total includes the active session and updates live

---

## 10. Notifications (V1)

- Reminder after **3 hours** of continuous play
- Local Notification API only — **accepted limitation**: not guaranteed when app is closed
- Web Push / server-triggered push deferred

---

## 11. Error & connectivity UX

- Discrete doodle banners for the four sync states above
- Magic Link / invite failures: clear message + retry
- Optimistic UI always; reconcile when confirmed state arrives

---

## 12. Non-goals for sync complexity

Supabase + IndexedDB + a well-implemented mutation queue are sufficient.  
No CRDTs, no custom sync service, no extra backend beyond Supabase RPC/Realtime.

---

## 13. Success criteria (V1)

1. Player can start/stop WoW time and see it on the weekly doodle grid the same day
2. Totals today/week match union of sessions in `Asia/Jerusalem`
3. Second device joins active session instead of creating a duplicate
4. Offline play/pause queues and syncs idempotently when back online
5. Viewer sees live chrono without per-second server polling
6. Player can fix a forgotten overnight session via edit/delete
7. App installable as PWA with offline-capable shell + local queue
