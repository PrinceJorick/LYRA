"""Export real SeizeIT2 segments and out-of-fold model scores for the web demo.

Writes web-app/assets/seizeit2-demo.js (`window.SEIZEIT2_DEMO = {...}`), which replaces the web page's
synthetic scenario generators. Train/CV participants only: the held-out test set is never read.

- Signals are the ones the model's features use: the simulated MyoWare ENV (raw deltoid EMG -> causal
  20.8 Hz high-pass -> |x| -> 3.6 Hz low-pass -> 50 Hz, uV) and the calibrated 6-axis IMU (g, deg/s,
  25 Hz) of the SeizeIT2 wearable. Values are rounded, never synthesised or rescaled.
- Window scores come from the cross-validation fold model that did not train on that participant,
  with the deployed configuration (multimodal model, unimodal fallback; same calls as the Stage 4 CV
  re-run that reproduced 27/30 detected). Unusable windows export as null, never as a guessed score.
- Heart rate (bpm, 1 Hz) comes from the hospital chest ECG of the same recording, with the R-peak rules
  of export_signal_excerpt.heart_rate; null where the ECG is unreadable. It is not a pod signal, and the
  model never sees it. Needs the run's *_ecg.edf in mlm/data/seizeit2/<sub>/ses-01/ecg/.

Segments (rules, so they are not hand-picked by eye):
  FBTCS     sub-017 run-01 seizure, from 20 s before the CV alert to 40 s after the annotated end.
  FOCAL     sub-038 run-07 focal clonic seizure (sz_foc_ia_m_clonic, 90 s), 10 s before to 20 s after.
  RESTING   sub-017 run-01, the 120 s stretch with the least motion, >= 10 min from any annotation,
            every window usable, top score < 0.45.
  MOVEMENT  sub-017 run-01, the 120 s stretch with the most motion under the same rules, top score
            below the 0.97 entry threshold. Real false alarms exist (0.38 per day in CV); this
            segment shows ordinary movement, not the worst case.

Usage (dataset and processed windows present, see README):
  PYTHONPATH=mlm/src python3 mlm/scripts/export_web_demo.py
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import train_stage4 as t4  # noqa: E402
from export_signal_excerpt import heart_rate  # noqa: E402
from lyra_mlm.confirmation import ConfirmationConfig  # noqa: E402
from lyra_mlm.preprocess import raw_to_simulated_env  # noqa: E402
from lyra_mlm.seizeit2 import SeizeIT2Adapter  # noqa: E402
from lyra_mlm.training import (SUPPRESSED, TRACKS, confirm, fallback_status, seizure_spans,  # noqa: E402
                               track_status)

FBTCS_RID = "sub-017_ses-01_task-szMonitoring_run-01"
FOCAL_RID, FOCAL_ONSET = "sub-038_ses-01_task-szMonitoring_run-07", 86416.0
ENTRY, REST_MAX, SEG_S, CLEAR_S = 0.97, 0.45, 120.0, 600.0
ENV_HZ, IMU_HZ, HR_HZ, STEP_S = 50, 25, 1, 2.0
OUT = t4.ROOT.parent / "web-app" / "assets" / "seizeit2-demo.js"


def oof_scores(rids: list[str]) -> dict[str, dict[str, np.ndarray]]:
    """Per-window deployed-config scores from the CV fold model that held each participant out."""
    winners = json.loads((t4.MODELS / "cv_report.json").read_text())["winners"]
    recs = t4.train_cv_recordings()
    for rid in rids:
        if rid not in recs.get(rid.split("_")[0], []):
            raise SystemExit(f"{rid} is not a Train/CV recording")
    pool, neg_total, _, labelled = t4.build_pool(recs)
    out = {}
    for val in t4.folds(labelled, 5):
        need = [r for r in rids if r.split("_")[0] in val]
        if not need:
            continue
        train = [p for p in recs if p not in val]
        models = {t: t4.fit_track(pool, neg_total, t, train, 50, "rf", winners[t])[0] for t in TRACKS}
        for rid in need:
            z, runs = t4.load(rid), {}
            for track, tr in TRACKS.items():
                st = track_status(z, tr)
                sc = np.full(st.size, np.nan)
                ok = st != SUPPRESSED
                if ok.any():
                    sc[ok] = models[track].predict_proba(z["primary"][ok][:, tr.columns])[:, 1]
                runs[track] = (st, sc)
            (s_mm, c_mm), (_, c_sim), s_fb = runs["multimodal"], runs["simenv"], fallback_status(z)
            use = (s_mm == SUPPRESSED) & (s_fb != SUPPRESSED)
            st, sc = np.where(s_mm != SUPPRESSED, s_mm, s_fb), np.where(use, c_sim, c_mm)
            out[rid] = {"end_s": z["end_s"], "score": np.where(st == SUPPRESSED, np.nan, sc), "status": st,
                        "alerts": confirm(z["end_s"], sc, st, ConfirmationConfig(entry_threshold=ENTRY))}
        print(f"scored {', '.join(need)}", flush=True)
    return out


def on_grid(ts: np.ndarray, vals: np.ndarray, t0: float, n: int, hz: float) -> np.ndarray:
    """Samples on t0 + k/hz. Refuses a segment with a data gap instead of bridging it."""
    grid = t0 + np.arange(n) / hz
    sel = (ts >= t0 - 1) & (ts < grid[-1] + 1)
    ts, vals = ts[sel], vals[sel]
    if ts.size < 2 or np.max(np.diff(ts)) > 1.5 / hz or ts[0] > grid[0] + 1 / hz or ts[-1] < grid[-1] - 1 / hz:
        raise SystemExit(f"data gap near t={t0:.0f} s: choose another segment")
    return np.column_stack([np.interp(grid, ts, vals[:, c]) for c in range(vals.shape[1])])


def stretch(sc: dict, motion: np.ndarray, anns, pick: str, top: float) -> float:
    """Start of the 120 s stretch with the least ('min') or most ('max') motion that keeps every
    window usable, stays >= 10 min from any annotation and never scores >= `top`."""
    end, score = sc["end_s"], sc["score"]
    k = int(SEG_S / STEP_S)
    best, best_v = None, None
    for i in range(0, end.size - k):
        t0, w = end[i] - STEP_S, slice(i, i + k)  # windows i .. i+k-1 end inside (t0, t0 + 120]
        if np.isnan(score[w]).any() or score[w].max() >= top:
            continue
        if any(a.onset_s - CLEAR_S < t0 + SEG_S and a.onset_s + a.duration_s + CLEAR_S > t0 for a in anns):
            continue
        v = motion[w].mean()
        if best is None or (v < best_v if pick == "min" else v > best_v):
            best, best_v = float(t0), v
    if best is None:
        raise SystemExit(f"no {pick}-motion stretch meets the rules")
    return best


def main() -> None:
    adapter = SeizeIT2Adapter(t4.DATA / "seizeit2")
    sc = oof_scores([FBTCS_RID, FOCAL_RID])
    anns = adapter.annotations(FBTCS_RID)
    (sz_on, sz_off), = seizure_spans(anns)[0]  # exactly one FBTCS in this run
    alert = float(next(a for a in sc[FBTCS_RID]["alerts"] if sz_on - 10 <= a <= sz_off + 10))  # the CV detection

    rec = adapter.load_recording(FBTCS_RID)
    imu_t, imu_v = rec.imu.timestamps, np.asarray(rec.imu.values, float)
    acc = np.linalg.norm(imu_v[:, :3], axis=1)
    end = sc[FBTCS_RID]["end_s"]  # motion per window: std of |acc| in [end - 4, end)
    idx = np.searchsorted(imu_t, end)
    motion = np.array([acc[max(0, j - 4 * IMU_HZ):j].std() if j >= 4 * IMU_HZ else np.nan for j in idx])

    plan = {
        "RESTING": dict(rid=FBTCS_RID, t0=stretch(sc[FBTCS_RID], motion, anns, "min", REST_MAX), dur=SEG_S,
                        label="Resting", kind="interictal",
                        note="Real recording, same participant as the FBTCS segment, hours away from any seizure."),
        "ARM_MOTION": dict(rid=FBTCS_RID, t0=stretch(sc[FBTCS_RID], motion, anns, "max", ENTRY), dur=SEG_S,
                           label="Everyday movement", kind="interictal",
                           note="The most active stretch of this recording that the model kept below the alert "
                                "threshold. Real false alarms exist: 0.38 per day in cross-validation."),
        "FOCAL": dict(rid=FOCAL_RID, t0=FOCAL_ONSET - 10, dur=120.0, label="Focal seizure", kind="focal",
                      note="Annotated focal clonic seizure (impaired awareness), not convulsive across the body."),
        "FBTCS": dict(rid=FBTCS_RID, t0=alert - 20, dur=sz_off + 40 - (alert - 20),
                      label="FBTCS", kind="fbtcs",
                      note=f"Annotated focal-to-bilateral tonic-clonic seizure. Starts {alert - 20 - sz_on:.0f} s "
                           f"after the annotated onset; in cross-validation the model alerted {alert - sz_on:.0f} s "
                           f"after onset."),
    }
    segments, recs = {}, {FBTCS_RID: rec}
    for key, p in plan.items():
        r = recs.get(p["rid"]) or recs.setdefault(p["rid"], adapter.load_recording(p["rid"]))
        env = raw_to_simulated_env(r.emg)
        n_env, n_imu = int(p["dur"] * ENV_HZ), int(p["dur"] * IMU_HZ)
        e = on_grid(env.timestamps, np.asarray(env.values, float).reshape(-1, 1), p["t0"], n_env, ENV_HZ)[:, 0]
        m = on_grid(r.imu.timestamps, np.asarray(r.imu.values, float), p["t0"], n_imu, IMU_HZ)
        ecg = t4.DATA / "seizeit2" / p["rid"].split("_")[0] / "ses-01" / "ecg" / f"{p['rid']}_ecg.edf"
        hr = heart_rate(ecg, p["t0"] + np.arange(int(p["dur"] * HR_HZ)) / HR_HZ)
        s = sc[p["rid"]]
        w = (s["end_s"] > p["t0"]) & (s["end_s"] <= p["t0"] + p["dur"])
        alerted = bool(((s["alerts"] > p["t0"]) & (s["alerts"] <= p["t0"] + p["dur"])).any())
        segments[key] = {
            "label": p["label"], "kind": p["kind"], "note": p["note"],
            "recording": p["rid"].replace("_ses-01_task-szMonitoring_", " "), "startS": round(p["t0"], 2),
            "durS": p["dur"], "alertedInCv": alerted,
            "env": np.round(e, 1).tolist(),
            "imu": [np.round(m[:, c], 3 if c < 3 else 1).tolist() for c in range(6)],
            "hr": hr,
            "scoreFirstEndS": round(float(s["end_s"][w][0] - p["t0"]), 2),
            "scores": [None if np.isnan(v) else round(float(v), 3) for v in s["score"][w]],
        }
        print(f"{key}: {p['rid']} t0={p['t0']:.0f} dur={p['dur']:.0f}s windows={int(w.sum())} "
              f"top={np.nanmax(s['score'][w]):.3f} alerted={alerted} hr={sum(v is not None for v in hr)}/{len(hr)}")

    all_env = np.concatenate([g["env"] for g in segments.values()])
    payload = {
        "source": "SeizeIT2 (OpenNeuro ds005873), Train/CV participants only",
        "generated": date.today().isoformat(),
        "envUnit": "uV", "accUnit": "g", "gyrUnit": "deg/s", "envHz": ENV_HZ, "imuHz": IMU_HZ, "scoreStepS": STEP_S,
        "hrHz": HR_HZ,
        "hrNote": "Heart rate from the hospital chest ECG of the same recording, not from the pod (a pulse sensor "
                  "is planned). Gaps: the ECG was unreadable, often during shaking.",
        "envDisplayMax": float(np.ceil(np.percentile(all_env, 99.5) / 100) * 100),  # top of the ENV plot lane
        "scoreNote": "Out-of-fold scores of the deployed configuration (multimodal RF with unimodal fallback), "
                     "computed offline by the cross-validation model that never trained on this participant.",
        "segments": segments,
    }
    OUT.write_text("/* Generated by mlm/scripts/export_web_demo.py. Real SeizeIT2 data; do not edit. */\n"
                   f"window.SEIZEIT2_DEMO = {json.dumps(payload, separators=(',', ':'))};\n")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
