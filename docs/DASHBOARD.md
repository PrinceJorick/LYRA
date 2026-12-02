# LYRA Care Dashboard (web)

`dashboard/` — Vite + React 19 + supabase-js. For caregivers, clinicians and administrators (a patient can sign in
too and manage their care team).

## Run, build, deploy

```bash
cd dashboard
cp .env.example .env      # VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (same project as the app)
npm install
npm run dev               # http://localhost:5173
npm run build             # typecheck + static build in dashboard/dist
```

Deploy `dashboard/dist` to any static host. It is a single page with hash routes, so no rewrite rules are needed.
The live deployment is on Vercel (static, built locally with `dashboard/.env`):

```bash
cd dashboard && npm run build && npx vercel deploy dist --prod
```

Set the Supabase Auth Site URL to the deployed address so confirmation emails link there.

## Design

The dashboard copies the phone app instead of inventing its own look:

- **Tokens:** colours, radii and spacing come from `src/theme/colors.ts` (CSS variables in `dashboard/src/theme.tsx`);
  the type scale is the app's `Txt` variants.
- **Components:** the app's 20 px cards, pill buttons, 44 px round icon buttons, segmented control with a sliding thumb,
  dot badges, notices, and the LYRA logo (`assets/lyra-mark.png`, tinted white in dark mode, "Lyra" wordmark).
- **Navigation:** phones (< 768 px) get the app's floating frosted tab bar (Home, Alerts, Invites, Safety, Settings;
  Admin for administrators) with the sliding capsule. Tablets get a left icon rail; desktops (≥ 1100 px) the same rail
  with labels beside the icons. Content is one centred column (max 960 px).
- **Theme:** System (default), Light or Dark (Settings, or the sun/moon button). Switching grows the new theme in a
  circle from the button, as in the app (View Transitions where supported).
- **Motion:** the app's launch loader (mark settles, halo breathes, a recorded SeizeIT2 trace draws), staggered
  fade-up of sections, press-scale on buttons and cards, sliding segmented thumb and tab capsule, icon "rise" on the
  active tab, arriving alert cards, skeleton loading, confirmation toasts. All of it is turned off by
  `prefers-reduced-motion`.

## Screens

| Screen | What it shows |
|---|---|
| Sign in | One layout everywhere: the violet LYRA panel (mark and recorded trace centred) beside the form on wide screens, above it on phones. Icon fields, show-password button, *Forgot password?* (email link → *Set a new password*) |
| Home | Greeting, live-update status, "Needs attention" (unacknowledged events across everyone), people you support with open alerts, pod status and last event |
| Alerts | Every event across patients, filter Open / Acknowledged / Resolved / All |
| Patient → Overview | Counts (events 30 days, acknowledged, observations, check-ins, missed medication days), latest event, pod, latest note |
| Patient → Timeline | Events with every synced field (occurred, recorded on phone, reached LYRA Cloud, outcome, sensor pattern and note, duration, review, ids), acknowledge / resolve, observations, notes, alert history |
| Patient → Calendar, Check-ins | Month grid; table of every daily check-in (sleep, medication, stress, illness; "Not recorded" when missing) |
| Patient → Observations | Every observation (all reporters, drafts marked), all answered ILAE-informed questions |
| Patient → Trends, Notes, Pod, Alert history, Summary | Weekly counts and time of day (descriptive only); append-only notes; every pod reported; acknowledgments and offline fallbacks; rule-based summary labelled *Simulated* |
| Patient → Care team | Patient: invite / remove. Member: their own access |
| Invites | Invitations addressed to your email |
| Safety | Emergency call notice, seizure first aid (shared text with the app), how LYRA words events (ILAE-informed), references |
| Settings | Appearance (System/Light/Dark), display name, role, **Browser notifications on/off switch** (asks the browser for permission when turned on; off = LYRA stops showing them; *Blocked* when denied in site settings), privacy, Demo reset (demo accounts only), Sign out, **Delete account** (dialog, type DELETE) |
| Administration | Verify clinicians, roles, organisations. No patient data |

## Live updates

On load the dashboard fetches everything through RLS, then subscribes to each patient's private topic. The header pill
shows *Live updates on*, *Connecting*, *Reconnecting…* or *Offline: showing saved data*. On every (re)subscribe it
refetches, so nothing missed while disconnected is lost. A closed dashboard receives nothing (no Web Push yet); events
are there when it is opened.

## Design

Colours, radii and spacing come from the app's tokens (`src/theme/colors.ts` → CSS variables in `dashboard/src/theme.ts`),
light and dark follow the system. Desktop layout: sidebar, wide timeline + detail columns; below 760 px it stacks.
Keyboard focus rings on every control, status text always next to colour, `prefers-reduced-motion` respected.
