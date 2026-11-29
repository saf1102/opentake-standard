const fs = require('node:fs');
const path = require('node:path');
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
function write(file, value) {
  require('./file-ops.cjs').atomicJsonSync(file,value,{mode:0o600});
}
function recordTimings(updates, timings) {
  const file = path.join(updates, 'timings-history.json');
  const previous = read(file);
  write(file, [...(Array.isArray(previous) ? previous : []).slice(-2), timings]);
}
function createReporter(config, now = Date.now) {
  const begun = now(),
    timings = [];
  const details = {
    jobId: path.basename(config.work),
    fromVersion: config.fromVersion,
    platform: config.platform,
    version: config.release.version,
    totalBytes: config.release.size,
    toVersion: config.release.version,
    downloadedBytes: 0,
    rolledBack: false,
  };
  let previous = -1,
    lastStatus,
    started = begun,
    written = -Infinity;
  return (step, status = 'running', error, extra = {}) => {
    const at = now();
    const transition = step !== previous || status !== lastStatus;
    if (step !== previous || (lastStatus === 'prepared' && status === 'running')) {
      if (previous >= 0 && previous !== step) timings.push({ step: previous, durationMs: at - started });
      started = at;
    }
    const phaseChanged = extra.installPhase && extra.installPhase !== details.installPhase;
    const totalChanged = extra.totalBytes && extra.totalBytes !== details.totalBytes;
    Object.assign(details, extra);
    if (!transition && !phaseChanged && !totalChanged && status === 'running' && at - written < 200) return;
    previous = step;
    lastStatus = status;
    written = at;
    if (status === 'completed') timings.push({ step, durationMs: at - started });
    const state = {
      ...details,
      step,
      status,
      pid: process.pid,
      elapsedMs: at - begun,
      stepStartedAt: started,
      timings,
      ...(error ? { error } : {}),
    };
    write(path.join(config.work, 'result.json'), state);
    write(config.state, state);
    if (status === 'completed') {
      // Optional history must never turn a successfully installed update into a failure.
      try {
        recordTimings(path.dirname(config.state), timings);
      } catch {}
    }
  };
}
// Old workers recorded their pid in result.json, but no job id in state.json.
function findJob(updates, state) {
  const ids = state.jobId ? [state.jobId] : fs.readdirSync(updates);
  let match;
  for (const id of ids) {
    if (!uuid.test(id)) continue;
    const work = path.join(updates, id);
    if (!state.jobId) {
      const result = read(path.join(work, 'result.json'));
      if (!state.pid || result?.pid !== state.pid) continue;
      if (
        state.status === 'completed' &&
        (result.status !== state.status || result.elapsedMs !== state.elapsedMs)
      )
        continue;
    }
    const job = read(path.join(work, 'job.json'));
    if (job?.work !== work) continue;
    if (match) return; // Ambiguous legacy PID; don't acknowledge another release.
    match = job;
  }
  return match;
}
function completedVersion(state, job) {
  return state.toVersion || job?.release?.version;
}
function acknowledge(file, currentVersion) {
  const state = read(file);
  if (state?.status !== 'completed' || state.acknowledged) return false;
  if (completedVersion(state, state.toVersion ? null : findJob(path.dirname(file), state)) !== currentVersion)
    return false;
  write(file, { ...state, acknowledged: true });
  return true;
}
module.exports = { read, write, createReporter, recordTimings, findJob, completedVersion, acknowledge };
