# Clinical and safety basis

LYRA is an **experimental monitoring and alerting aid**. It is not a medical device, does not diagnose, does not
classify seizures, does not predict seizures and does not replace professional medical evaluation. It never contacts
emergency services.

## Established guidance used

| Source | Used for |
|---|---|
| ILAE 2025 updated classification (Beniczky et al., *Epilepsia* 2025;66(6):1804–1823) | Observation wording: consciousness judged from **awareness** and **responsiveness**; events with or without observable manifestations; describing what happened in time order |
| ILAE 2017 operational classification (Fisher et al., *Epilepsia* 2017;58(4):522–530) | Plain-language feature options (stiffening, jerking, automatisms, behavioural arrest, …) |
| Seizure first aid (Epilepsy Foundation "Stay, Safe, Side"; CDC seizure first aid) | Care-tab safety notice: stay with the person, keep them safe, time it, call emergency services if it lasts more than 5 minutes, repeats, or they are injured, pregnant or have trouble breathing |
| Privacy principles (data minimisation, explicit consent, access control, audit) — e.g. HIPAA Security Rule, GDPR Art. 9, Philippine Data Privacy Act 2012 | What uploads, RLS, explicit invitations, audit log, no health data in Realtime payloads or SMS |

## How the products apply it

- **Wording:** "Possible event", never "seizure detected/confirmed" (`EVENT_LABEL`). Sensor patterns are shown as
  *automated estimates from an experimental detector*.
- **Observation vs diagnosis:** caregivers record what they saw; every question accepts *Unsure* and *Not observed*;
  blanks are left out, never read as "no". Only a clinician-entered classification is shown as a classification.
- **Unknowns stay visible:** missing check-in fields are "not recorded"; battery without a gauge reading is "no gauge
  reading"; a stale pod status says when it was last reported.
- **No prediction:** Insights, Trends and summaries describe past records and say so. No risk scores.
- **Escalation:** the alert banner and Care tab tell people to call their local emergency number in an emergency.
- **Honest delivery states:** recorded ≠ uploaded ≠ seen; SMS sent ≠ delivered (see
  [`CAREGIVER_ALERTS.md`](CAREGIVER_ALERTS.md)).

## Product assumptions (not clinical guidance)

- The 7–10 s countdown before alerting, the 20 s wait for LYRA Cloud before the SMS fallback, and the 15-minute SMS
  expiry are product choices, not evidence-based thresholds.
- The detector, its patterns (tonic, clonic, tonic-clonic, ADL) and the sensor-estimated duration are unvalidated.
- The 30-day summary window and the trend views are presentation choices.

## Regulatory note

Software that detects seizures and alerts caregivers is typically regulated as a medical device (e.g. FDA, EU MDR,
Philippine FDA). This prototype has no clearance and must not be used as a person's only safety measure.
