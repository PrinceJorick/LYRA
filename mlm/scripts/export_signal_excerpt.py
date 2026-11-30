"""Export a replay excerpt for the app's Signal Preview from one SeizeIT2 run.

Reads the EMG (EMG SD, 256 Hz) and MOV (ECGEMG SD ACC X/Y/Z, 25 Hz) EDF files and the events.tsv of
the same run, then writes src/data/seizeitExcerpt.json at 4 Hz:
  env    = sEMG envelope: |EMG| moving average over 0.25 s, scaled 0..1000 uV -> 0..1 a.u.
  motion = accelerometer magnitude standard deviation over 1 s, scaled 0..0.25 g -> 0..1 a.u.
Times are relative to the annotated onset. Nothing is synthesised; values are only rescaled.

Usage (dataset is downloaded separately, see README):
  PYTHONPATH=mlm/src python3 mlm/scripts/export_signal_excerpt.py EMG.edf MOV.edf EVENTS.tsv SUBJECT RUN
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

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


def main(emg_path: Path, mov_path: Path, events_path: Path, subject: str, run: str, out: Path) -> None:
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
    out.write_text(json.dumps(payload, separators=(",", ":")))
    print(f"wrote {out} ({len(grid)} samples, onset at {PAD_S}s, event {dur}s)")


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], sys.argv[5],
         Path("src/data/seizeitExcerpt.json"))
