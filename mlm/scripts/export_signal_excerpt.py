"""Export a replay excerpt for the app's Signal Preview from one SeizeIT2 run.

Reads the EMG (EMG SD, 256 Hz) and MOV (ECGEMG SD ACC X/Y/Z, 25 Hz) EDF files and the events.tsv of
the same run, then writes src/data/seizeitExcerpt.json at 4 Hz:
  env    = sEMG envelope: |EMG| moving average over 0.25 s, scaled 0..1000 uV -> 0..1 a.u.
  motion = accelerometer magnitude standard deviation over 1 s, scaled 0..0.25 g -> 0..1 a.u.
  hr     = optional, heart rate in bpm from the chest ECG (ECG SD, 256 Hz) of the same run: median of the
           beat-to-beat rate over the last 5 s; null where the ECG is unreadable (never filled in).
Times are relative to the annotated onset. Nothing is synthesised; values are only rescaled.

Usage (dataset is downloaded separately, see README):
  PYTHONPATH=mlm/src python3 mlm/scripts/export_signal_excerpt.py EMG.edf MOV.edf EVENTS.tsv SUBJECT RUN [ECG.edf]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import percentile_filter
from scipy.signal import butter, find_peaks, sosfiltfilt

from lyra_mlm.edf import read_edf

PAD_S = 30.0
STEP_S = 0.25  # 4 Hz output
ENV_FULL_SCALE_UV = 1000.0
MOTION_FULL_SCALE_G = 0.25
ACC = ("ECGEMG SD ACC X", "ECGEMG SD ACC Y", "ECGEMG SD ACC Z")


def first_focal_event(tsv: Path) -> tuple[float, float]:
    rows = [line.split("\t") for line in tsv.read_text().splitlines()[1:] if line.strip()]
    for r in rows:
        if r[2] == "sz_foc_f2b":
            return float(r[0]), float(r[1])
    raise SystemExit("no sz_foc_f2b event in events file")


HR_WINDOW_S = 5.0


def heart_rate(ecg_path: Path, grid: np.ndarray) -> list[float | None]:
    """Heart rate (bpm) at each grid time: median beat-to-beat rate in the last 5 s.

    R peaks: 5-15 Hz band-pass, squared slope, 150 ms integration, then peaks above 30% of the local
    (4 s) 90th percentile. A local threshold, because convulsive artefact would otherwise set one
    threshold too high for the quiet minutes. RR intervals outside 0.27-2.0 s or >30% off their local
    median are dropped as artefact, never repaired.
    """
    _, sig = read_edf(ecg_path, ("ECG SD",))
    t, x = sig["ECG SD"]
    sel = (t >= grid[0] - 30) & (t < grid[-1] + 1)
    t, x = t[sel], x[sel]
    fs = 1 / np.median(np.diff(t[:1000]))
    y = sosfiltfilt(butter(3, [5, 15], "bandpass", fs=fs, output="sos"), x)
    k = int(0.15 * fs)
    e = np.convolve(np.gradient(y) ** 2, np.ones(k) / k, "same")
    dec = 16  # the local reference is computed at fs/16, then held
    ref = np.repeat(percentile_filter(e[::dec], 90, size=int(4 * fs / dec)), dec)[:e.size]
    pk, _ = find_peaks(e, distance=int(0.27 * fs), height=0.3 * ref)
    beats = t[pk]
    rr = np.diff(beats)
    ok = (rr > 0.27) & (rr < 2.0)
    rr_ok = np.where(ok, rr, np.nan)
    with np.errstate(all="ignore"):
        local = np.array([np.nanmedian(rr_ok[max(0, i - 8):i + 9]) if ok[max(0, i - 8):i + 9].any() else np.nan
                          for i in range(rr.size)])
    ok &= np.abs(rr - local) < 0.3 * local
    bt, bpm = beats[1:][ok], 60 / rr[ok]
    out: list[float | None] = []
    for g in grid:
        s = (bt > g - HR_WINDOW_S) & (bt <= g)
        covered = np.sum(60 / bpm[s]) / HR_WINDOW_S if s.any() else 0.0
        if s.sum() < 3 or covered < 0.5:
            out.append(None)
            continue
        rr_w = 60 / bpm[s]
        med = float(np.median(bpm[s]))
        # Clonic jerks at 2-4 Hz pass the band-pass and read as 120-240 "bpm": reject irregular windows
        # and rates outside 40-190 bpm rather than show muscle as heart rate.
        out.append(round(med) if 40 <= med <= 190 and np.std(rr_w) / np.mean(rr_w) < 0.2 else None)
    return out


def main(emg_path: Path, mov_path: Path, events_path: Path, subject: str, run: str, out: Path,
         ecg_path: Path | None = None) -> None:
    onset, dur = first_focal_event(events_path)
    a0, a1 = onset - PAD_S, onset + dur + PAD_S
    grid = np.arange(a0, a1, STEP_S)

    _, emg = read_edf(emg_path, ("EMG SD",))
    te, xe = emg["EMG SD"]
    sel = (te >= a0) & (te < a1)
    k = int(0.25 * 256)
    env_uv = np.convolve(np.abs(xe[sel]), np.ones(k) / k, mode="same")
    env = np.interp(grid, te[sel], env_uv) / ENV_FULL_SCALE_UV

    _, mov = read_edf(mov_path, ACC)
    tm = mov[ACC[0]][0]
    mag = np.sqrt(sum(mov[c][1] ** 2 for c in ACC))
    ms = (tm >= a0) & (tm < a1)
    mu = np.convolve(mag[ms], np.ones(25) / 25, mode="same")
    sd = np.sqrt(np.maximum(np.convolve((mag[ms] - mu) ** 2, np.ones(25) / 25, mode="same"), 0))
    motion = np.interp(grid, tm[ms], sd) / MOTION_FULL_SCALE_G

    payload = {
        "source": f"SeizeIT2 (OpenNeuro ds005873) {subject} {run}, focal-to-bilateral event annotation",
        "note": "Real recording excerpt, rescaled for display. Not a diagnosis; not LYRA hardware.",
        "stepSeconds": STEP_S,
        "onsetSeconds": PAD_S,  # onset position inside the excerpt
        "eventSeconds": dur,
        "env": np.round(np.clip(env, 0, 1), 4).tolist(),
        "motion": np.round(np.clip(motion, 0, 1), 4).tolist(),
    }
    if ecg_path is not None:
        payload["hr"] = heart_rate(ecg_path, grid)
        payload["hrNote"] = "Heart rate from the hospital chest ECG of the same run. Not from the pod."
    out.write_text(json.dumps(payload, separators=(",", ":")))
    print(f"wrote {out} ({len(grid)} samples, onset at {PAD_S}s, event {dur}s)")


if __name__ == "__main__":
    if len(sys.argv) not in (6, 7):
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], sys.argv[5],
         Path("src/data/seizeitExcerpt.json"), Path(sys.argv[6]) if len(sys.argv) == 7 else None)
