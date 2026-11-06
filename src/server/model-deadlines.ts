// Total response completion budget, not a header or idle timeout.
// Recovered #32 generation + provider latency was 241.640 s; allow bounded headroom.
export const MODEL_REQUEST_TIMEOUT_MS = 300_000;
export const PAID_STEP_TIMEOUT_SECONDS = MODEL_REQUEST_TIMEOUT_MS / 1_000 + 30;
// Worst-case decomposed phase: ~19 base calls (1 request parse + 8 case drafts
// + 1 synthesis draft + 8 case reviews + 1 synthesis review; the brief fits
// inside the same bound), each with one bounded retry re-dispatch, plus a
// repair draft, a fresh review and headroom.
// This is a give-up bound for the exposed runner, not a latency target.
export const EXPOSED_PHASE_TIMEOUT_MS = (50 * PAID_STEP_TIMEOUT_SECONDS + 30) * 1_000;
