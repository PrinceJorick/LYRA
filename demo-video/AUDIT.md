# LYRA film: repository audit

Written before building the film (2026-12-03). The repository is the source of truth; every on-screen fact below is
traced to a file. Status: **verified** = present in the repo as shown; **proposed** = a design decision or prototype,
shown with a prototype/simulated label; **simulated** = generated for the film.

`context.md` tags only dataset and literature facts as `[VERIFIED]` (SeizeIT2, CHB-MIT, published studies). None of
those appear in the film. Hardware is a design decision (context.md §5.8, decisions D9–D18), not `[VERIFIED]`, so the
hardware scene carries a "Prototype design" tag. No `[UNRESOLVED]` item appears.

## Facts and assets used

| Item | Value used in film | Source | Status |
|---|---|---|---|
| Logo | Side-profile head mark (PNG) and "Lyra" wordmark | `assets/lyra-mark.png`; `src/components/graphics.tsx` (`LyraLogo`) | verified |
| Brand colours | primary `#6E56CF`, deep `#4A2F9E`, tint `#F3F1FC`, canvas `#F7F7F8`, text `#18181B`, muted `#63636D`, sEMG `#0B7C75`, motion `#C2415C`, success `#2E8B6A`, warning `#D9622B` | `src/theme/colors.ts` (`LIGHT`) | verified |
| Typeface | Plus Jakarta Sans (self-hosted) | apps use the system font stack (`dashboard/src/styles.css`); brief fallback | brief fallback |
| Wearable look and form | Rounded white pod on an adhesive skin patch, lavender side clips | `web-app/index.html` 3D viewer (`window.__pod3d`), `LYRA_HQ_STILLS/*.png` | proposed (prototype design) |
| Exploded assembly | Real part offsets from the 3D demo, rendered frame by frame | `web-app/index.html` `addPart(… explode …)`, `scripts/capture-wearable.mjs` | proposed |
| Components labelled | ESP32-S3; MyoWare 2.0 (sEMG); Bosch BMI270 (IMU); 3.7 V LiPo + BQ24074 · TPS63031 · MAX17048; adhesive skin patch with surface electrodes | `web-app/index.html` parts list (names at `name:` entries ~L2641–L2864), hardware table L885–L888 | proposed |
| App tabs | Home, History, Insights, Reports, Care | `src/app/(tabs)/_layout.tsx:27–31` | verified |
| Check-in fields | Sleep (< 5 h / 5–7 h / 7+ h), Medication (Taken / Delayed / Missed), Stress or illness (Low / Moderate / High); "Choose all three to save." → "Saved for today." | `src/app/(tabs)/insights.tsx:17–31, 77–86` | verified |
| Insight copy | "2 of 4 recorded events occurred on days with missed medication." (Observed Patterns & Context) | `src/services/insights/index.ts` `patterns()` on the bundled sample data | verified (sample data) |
| Signal Preview | "Live preview"; "ENV · sEMG envelope" (teal), "MOTION · accelerometer" (rose) | `src/components/signal/SignalLines.tsx:136–137`; `src/app/(tabs)/index.tsx` | verified |
| Waveforms | Seeded synthetic traces, ordinary → rhythmic higher amplitude; tagged "Illustrative signal · simulated" | `lib/wave.js` | simulated |
| Alert screen | "Possible event detected"; "Are you okay? Cancel if this was a mistake."; "Cancel alert"; footnote "Live pod event. If not cancelled, it goes to your care team on LYRA Cloud." | `src/components/alert/PossibleEventAlertModal.tsx:32–45`; `src/app/alert.tsx` | verified |
| Countdown duration | **7 s** (default; user range 7–10 s) | `src/data/mockCaregivers.ts:8` (`countdownSeconds: 7`); clamp in `src/state/AppState.tsx` | verified |
| After the countdown | "Sent to your care team"; "The event is saved on this phone." | `src/app/alert.tsx` (title/subtitle for `route: 'cloud'`) | verified |
| Detection location | The detector runs **on the phone** (`src/services/detector`), but holds until the pod streams MyoWare ENV, which firmware 0.2 does not; no live detection today | `docs/DETECTOR.md`, `src/services/detector/index.ts` | verified (limitation) |
| Alert transport | Phone uploads to LYRA Cloud (Supabase); dashboards get it through a private **Realtime** broadcast. Offline fallback: SMS from the phone's SIM (Android). The film shows the online path: chip "LYRA Cloud · Realtime" | `src/services/cloud/index.ts`, `supabase/migrations/20261202000000_lyra_core.sql` (`broadcast_patient_change`), `docs/CAREGIVER_ALERTS.md` | verified |
| Caregiver portal | URL `lyra-care.vercel.app`; rail Home / Alerts / Invites / Safety; alert card "Possible event recorded by the pod", "The wearer did not cancel it.", "Check on the person when it is safe to do so. In an emergency, call your local emergency number.", Acknowledge / Details; "Live"; "Pod: Connected" | `dashboard/src/views/Patient.tsx` (`OpenAlert`), `dashboard/src/components/Nav.tsx`, `dashboard/src/views/Home.tsx` | verified |
| History / actions | History list; "Add observations"; "Export summary" | `src/app/event/[id].tsx`, `src/app/summary/[id].tsx` | verified |
| Record sections | "Automated sensor data" and "Witness or patient notes", kept apart | `src/app/event/[id].tsx` section titles | verified |
| Event values | Dec 2, 2:18 AM; 34 s; pattern Tonic; witness-reported; recovery about 30 minutes | `src/data/sampleData.ts` (`EVT-20261202-001`, `OBS_1202`) | simulated (bundled sample data) |
| Patient name | "Demo Patient" | demo account display name (`supabase/seed/demo.ts`) | fictional |
| Disclaimer | "Experimental research prototype · Simulated demo data · Not a clinically validated medical device." | brief; consistent with `src/services/safety` `SAFETY_LONG` | verified wording intent |

## Brief items that do not exist (and what the film shows instead)

| Brief asks for | In the repo | Film |
|---|---|---|
| Logo drawn as an SVG stroke | Logo is a PNG; no vector source | Bottom-up mask reveal of the real PNG (reads as a draw-on) |
| "Neural nodes illuminating" | Nodes are part of the PNG | Omitted (no fake overlay) |
| Hero rotation from a Blender sequence | No `.blend` source in the repo; only stills | Frames rendered from the 3D demo itself (`window.__pod3d`): slow orbit, explode, reassemble |
| Countdown ring with 10 s | Configured default is 7 s | Real 7 s, time-lapsed and tagged |
| On-device detection headline | Detection code runs on the phone but is not live (no ENV stream) | Headline: "Detect possible events. Alert caregivers." |
| Body placement shot | Exists in renders (`render-onbody.webp`) but different art style | Omitted to keep one look |

## Brief vs repo conflicts and resolutions

| Conflict | Resolution |
|---|---|
| Brief palette (`#7138D9`, `#0284C7` blue for IMU, sEMG purple) vs app tokens (`#6E56CF`; sEMG teal `#0B7C75`, motion rose `#C2415C`) | Repo wins: app tokens. Hardware labels reuse the sEMG/motion colours so the parts match the traces later |
| Brief expects ~10 s countdown | Repo: 7 s. The film starts at 7 and time-lapses to 0 |
| 3D demo copy says "Detection: On the pod, ESP32-S3, every 2 s" (`web-app/index.html:737`) | Outdated vs `docs/DETECTOR.md` (detector moved to the phone). Not shown |
| Brief "Add Observation / Export Clinician Summary" | Real labels: "Add observations", "Export summary" |
| Brief Scene 5 "Automated sensor observations / Witness / patient observations" | Real section titles: "Automated sensor data", "Witness or patient notes" |
| Brief "transport chip if SMS" | Online transport is Supabase Realtime, so the chip reads "LYRA Cloud · Realtime" (SMS is offline-only) |
