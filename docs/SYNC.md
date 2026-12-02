# Offline-first sync and conflict resolution

Code: [`src/services/cloud/index.ts`](../src/services/cloud/index.ts). Self-check: `bun src/services/cloud/cloud.check.ts`.

## What syncs

| Record | Key | Direction | Conflict rule |
|---|---|---|---|
| Alert-flow events (live pod; demo alerts only if "Upload demo alerts" is on) | `events.id` = UUID v4 made on the phone at recording | phone → cloud; status back | Detection fields fixed at first upload. `review`/`outcome`: newest phone change wins (`client_updated_at`). `status` is server-owned and only moves forward |
| Observations (the wearer's, from the phone) | `observations.id` = the event's UUID | phone → cloud | Last write wins by `client_updated_at`; only the author can change it. Caregiver observations are separate rows |
| Daily check-ins | `(patient_id, day)` | phone → cloud | Last write wins by `client_updated_at` |
| Pod status | `(patient_id, hardware_id)` | phone → cloud | Latest report |
| Offline-alert history | `event_activity.id` (UUID v5 of the fact, or v4) | phone → cloud | Insert once (`ignoreDuplicates`) |
| Acknowledgment / resolution | `events.status` | cloud → phone (Realtime + fetch) | Forward only; a repeat is a no-op |
| Notes | `notes.id` | web → cloud | Append-only: nothing to merge |

Never synced: bundled sample data (Nov 26 – Dec 3, 2026), raw sensor signals, contacts, the action plan.

## The outbox

1. Every change is saved on the phone (AsyncStorage) first, then queued as one op per record (`event:<uuid>`,
   `observation:<uuid>`, …). A newer change to the same record replaces the queued op in place, so order is kept.
2. The queue (`lyra.outbox.v1`) is persisted; it survives app restarts.
3. It uploads in order when signed in to a patient account. Network failure / timeout / 5xx: stop, retry after
   2 s, 5 s, 15 s, 30 s, 60 s (then every 60 s), and when the app returns to the foreground or Realtime reconnects.
4. A record LYRA Cloud refuses (SQL/RLS/validation error) is **kept**, marked refused, and shown in Settings →
   LYRA Cloud with a Retry button. It is never dropped and never retried in a tight loop.
5. Uploads are idempotent: a retry after a lost reply hits the same id and changes nothing.

Each event shows its state on the phone (event screen → LYRA Cloud): *Waiting to upload (saved on this phone)*,
*Uploaded*, *Refused (kept on this phone)*, and *Not acknowledged yet* / *Acknowledged by …* / *Resolved*.

## Downstream

The phone joins its own private topic `patient:<id>`. On `events:update` it refetches that event's status (and the
acknowledging person's display name). On every (re)subscribe and every return to the foreground it refetches all
statuses, because Realtime does not replay messages missed while disconnected.

## Duplicate prevention

- Events: client UUID + `on conflict (id)`.
- Dashboard alert: one row per event; the banner shows until someone acknowledges. A late upload shows "Recorded while
  the phone was offline; reached LYRA Cloud …" instead of looking new.
- SMS: one key per event and contact (`alert:<eventId>:<contactId>`); a second trigger is ignored while sending, and the
  online path never sends SMS, so a later successful upload cannot cause a second message.

## Accounts on one phone

One patient account per phone. Signing out keeps queued records; they upload after the next patient sign-in on this
phone. Sign out shows how many records are still queued.

## Testing

Automated (no network):
- `npm run test:db` — RLS, RPCs, Realtime authorization (25 tests).
- `bun src/services/cloud/cloud.check.ts` — offline queue, retry, idempotency, refused records kept, ordering,
  demo/sample filtering, `waitForSync` timeout.

Hosted checklist (record results in `PROGRESS.md`):
1. Phone: sign up as a patient; Settings → LYRA Cloud shows *Up to date* and *Live updates: Live*.
2. Web: sign up as a caregiver; phone invites that email; web → Invitations → Accept; the patient appears.
3. Phone: Cloud → Upload demo alerts on; Home → Simulate alert; let the countdown end. Web shows a *Demo alert*
   banner within seconds without reloading.
4. Web: Acknowledge with a note. Phone event screen shows *Acknowledged by <name>*.
5. Phone offline (airplane mode): simulate again. Event shows *Waiting to upload*. Back online: it uploads once; the web
   banner says it was recorded offline.
6. Phone: remove the caregiver. Web refetch fails / patient disappears.
