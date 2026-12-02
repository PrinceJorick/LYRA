# Caregiver alerts (no paid SMS service)

Replaces the earlier Twilio SMS server (removed in 0.3.0). LYRA uses no SMS gateway.

## Flow for a live pod alert

```
pod POSSIBLE_EVENT → phone alert screen + countdown (7–10 s; cancel = nothing is sent)
countdown ends → event recorded on the phone (always) → queued for LYRA Cloud
  ├─ uploaded within 20 s → caregivers' dashboards show it live (if open); no SMS
  │                          status on the phone: "Sent to your care team" → "Seen by your care team" when acknowledged
  └─ not uploaded within 20 s (offline, signed out, server down)
        ├─ Android, Offline SMS fallback on → SMS from this phone's SIM to every contact with Alert SMS on
        └─ otherwise (iOS, fallback off, no SIM) → local notification "Caregivers not notified" +
                                                    "Text <primary> yourself" opens the SMS composer
     the event stays queued and uploads when the connection returns (marked as recorded offline)
```

Demo-pod alerts never send anything.

## On the wearer's phone

The countdown vibrates so it is felt on silent or in a pocket: three strong 500 ms pulses, a short pulse each second, a
double pulse in the last 3 seconds, a 700 ms buzz when it ends; cancelling stops it. In the background the alert
notification vibrates with the same 3-pulse pattern. Off: Care → Alert settings → *Vibrate during alerts*.

## What each state means

| Shown | Meaning | Not |
|---|---|---|
| Recorded / saved on this phone | Stored locally | Not seen by anyone |
| Sent to your care team (uploaded) | Stored in LYRA Cloud; dashboards that are open show it now | Not proof anyone saw it |
| Acknowledged by *name* | That person pressed Acknowledge | — |
| SMS sent | The phone's radio handed it to the carrier | Not delivered |
| SMS delivered | The carrier's delivery report said delivered (many carriers never send one) | Not read |
| Caregivers not notified | Nothing reached anyone automatically | — |

**If the phone and the caregiver's dashboard are both offline, no remote delivery is possible.** LYRA never shows
local recording as notification.

## Android SIM SMS fallback

- Care → Alert settings → **Offline SMS fallback**. Turning it on shows a consent text (carrier charges and plan limits
  apply, may fail or arrive late, false alarms possible, LYRA never calls emergency services), then asks for
  `SEND_SMS` and `READ_PHONE_STATE`.
- Dual SIM: choose the SIM (or the default SMS SIM) under the toggle.
- Sent by `SmsManager` (multipart if long) through `modules/lyra-native`. Errors are reported, not retried
  automatically: no permission, no SIM, no service, airplane mode, carrier refusal (`generic_failure`: often no credit
  or no SMS plan), no radio report within 60 s → *Outcome unknown*.
- Alerts older than 15 minutes are never sent.
- Each contact gets at most one SMS per event (key `alert:<event>:<contact>`).
- Results are uploaded to `event_activity` later, so the dashboard shows that an offline SMS went out.
- Test: contact form → **Send test SMS** (tap twice). Text is marked `LYRA TEST MESSAGE`. Only send to people who
  agreed.
- **Google Play:** `SEND_SMS` is a restricted permission; Play only allows it for default SMS apps or approved
  exceptions. Sideloaded APKs (this project's releases) are not affected. A Play release would need a policy
  declaration or this feature removed.

Message (no name, location, diagnosis or sensor data):

```
LYRA ALERT

A possible event has been recorded for your designated contact.

Please check on them when safe to do so.

Time: December 2, 2026 · 4:00 PM

This is an automated notification and is not a medical diagnosis.
```

## iOS

iOS has no public API that lets an app send an SMS without the person pressing Send. LYRA therefore does not try.
Offline, iOS shows a local notification and the alert screen offers **Text <name> yourself**, which opens Messages with
the alert filled in. The app cannot know whether it was sent. The event is queued and uploads later.

## Contacts

Care → Emergency contacts. Numbers in international form (`+63 917 123 4567`). Stored on the phone only; never
uploaded. *Alert SMS* on/off per contact; one *Primary contact* (used for the composer button).

## Not implemented

Web Push and native push notifications (would let a closed dashboard or a caregiver's phone be notified). See
[`SUPABASE.md`](SUPABASE.md#background-notifications).
