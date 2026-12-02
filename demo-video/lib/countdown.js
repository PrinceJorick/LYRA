// The alert countdown uses the app's configured duration (src/data/mockCaregivers.ts: countdownSeconds 7).
// Film time is compressed (time-lapse): progress p in [0,1] maps to real elapsed seconds p * DURATION, and the
// shown integer is derived from that same value, so the ring and the number can never disagree.
LYRA.COUNTDOWN_S = 7;
LYRA.countdownAt = function (p) {
  const elapsed = Math.min(1, Math.max(0, p)) * LYRA.COUNTDOWN_S;
  const remaining = LYRA.COUNTDOWN_S - elapsed;
  return { remaining, shown: Math.ceil(remaining - 1e-9), fraction: remaining / LYRA.COUNTDOWN_S };
};
