// Baseline from the Nov 1 Standard rollout. Its six-minute build is split into
// two initial budgets until this Mac has actual measurements for each command.
export const defaults = [15_000, 50_000, 120_000, 240_000, 60_000];
export const labels = ['下载', '校验', '准备', '安装'];
export function estimates(history) {
  const runs = Array.isArray(history) ? history.slice(-3) : [];
  return defaults.map((fallback, step) => {
    const values = runs
      .map((run) => Array.isArray(run) && run.find((t) => t?.step === step)?.durationMs)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    if (!values.length) return fallback;
    const mid = Math.floor(values.length / 2);
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  });
}
export function clock(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function minutes(ms) {
  return ms < 60_000 ? '不到 1 分钟' : Math.round(ms / 60_000) + ' 分钟';
}
export function duration(ms) {
  return ms < 60_000 ? Math.max(1, Math.round(ms / 1000)) + ' 秒' : Math.round(ms / 60_000) + ' 分钟';
}
/** @param {any} state @param {number} now @param {{key:string,fraction:number|null}} [previous] */
export function measure(state, now = Date.now(), previous) {
  const expected = estimates(state.history);
  const weights = [expected[0], expected[1], expected[2] + expected[3], expected[4]];
  const step = [0, 1, 2, 3, 4].includes(state.step) ? state.step : 0;
  const segment = [0, 1, 2, 2, 3][step];
  const spent = (state.timings || []).filter((t) => t.step < step).reduce((sum, t) => sum + t.durationMs, 0);
  // Legacy state uses the file's last-write timestamp as its observation time.
  const age = state.status === 'running' ? Math.max(0, now - (state.observedAt ?? now)) : 0;
  const elapsed = (state.elapsedMs || 0) + age;
  const end = state.status === 'running' ? now : state.observedAt;
  const actual =
    state.status === 'completed' && state.timings?.some((t) => t.step === step)
      ? state.timings.find((t) => t.step === step).durationMs
      : state.stepStartedAt && end
        ? Math.max(0, end - state.stepStartedAt)
        : Math.max(0, elapsed - spent);
  const ratio = actual / expected[step];
  // Continue approaching 95% during overruns. A completed substep contributes
  // its weighted share of the time-based estimate when npm ci hands off to build:app.
  const estimated = ratio <= 1 ? ratio * 0.85 : 0.95 - 0.1 / ratio;
  const knownBytes = state.totalBytes > 0;
  let fraction =
    step === 0
      ? knownBytes
        ? Math.min(1, (state.downloadedBytes || 0) / state.totalBytes)
        : null
      : ((step === 3 ? expected[2] * 0.95 : 0) + expected[step] * estimated) / weights[segment];
  const key = [state.jobId ?? state.pid, state.toVersion, state.status, segment].join('/');
  if (state.status === 'running' && previous?.key === key && fraction !== null) {
    fraction = Math.max(fraction, previous.fraction ?? 0);
  }
  if (state.status === 'prepared') fraction = 0;
  if (state.status === 'completed') fraction = 1;
  const remaining =
    expected.slice(step + 1).reduce((sum, n) => sum + n, 0) +
    (step === 0 && knownBytes ? expected[0] * (1 - fraction) : Math.max(0, expected[step] - actual));
  return {
    key,
    weights,
    segment,
    fraction,
    percent: fraction === null ? null : Math.floor(fraction * 100),
    elapsed,
    actual,
    overdue:
      ratio > 1.5 ||
      (step === 3 && actual + (state.timings?.find((t) => t.step === 2)?.durationMs || 0) > 1.5 * weights[2]),
    remaining,
  };
}
