const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createReporter, read, recordTimings, findJob, acknowledge } = require('./update-state.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'update-progress-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const work = path.join(root, crypto.randomUUID());
  fs.mkdirSync(work);
  return { work, state: path.join(root, 'state.json'), release: { version: '1.2.0' }, fromVersion: '1.1.4' };
}
test('local median, missing/history defaults, combined weights, unknown length and old clock', async () => {
  const { measure, defaults, estimates, minutes } = await import('../src/standard/update-progress.mjs');
  assert.deepEqual(estimates(null), defaults);
  const history = [20, 40, 30].map((n) => [{ step: 3, durationMs: n * 1000 }]);
  const legacy = {
    status: 'running',
    step: 1,
    elapsedMs: 20_000,
    timings: [{ step: 0, durationMs: 12_000 }],
    history,
    observedAt: 100_000,
  };
  const m = measure(legacy, 105_000);
  assert.deepEqual(m.weights, [15000, 50000, 150000, 60000]);
  assert.equal(m.actual, 13_000);
  assert.equal(m.remaining, 247_000);
  assert.equal(minutes(59_999), '不到 1 分钟');
  assert.equal(measure({ step: 0, downloadedBytes: 100 }).percent, null);
  assert.equal(measure({ step: 0, downloadedBytes: 40, totalBytes: 80 }).percent, 50);
});
test('estimated progress is monotonic through overrun and npm-to-build transition', async () => {
  const { measure } = await import('../src/standard/update-progress.mjs');
  const get = (step, age) => measure({ status: 'running', step, stepStartedAt: 1 }, age + 1);
  let previous = 0;
  for (const step of [2, 3])
    for (const age of [0, 10_000, 200_000, 400_000, 900_000]) {
      const m = get(step, age);
      assert(m.fraction >= previous && m.fraction <= 0.95);
      previous = m.fraction;
    }
  assert(get(3, 2_400_000).fraction > get(3, 1_200_000).fraction);
  assert.equal(get(3, 360_001).overdue, true);
  assert.equal(get(3, 360_000).overdue, false);
  assert(get(1, 500_000).fraction > get(1, 200_000).fraction);
  assert.equal(measure({ step: 4, status: 'prepared' }).fraction, 0);
  assert.equal(measure({ step: 4, status: 'completed' }).fraction, 1);
});
test('success history retains three installs and excludes waiting for restart', (t) => {
  const job = fixture(t),
    root = path.dirname(job.state);
  let now = 1000;
  for (let i = 0; i < 3; i++) recordTimings(root, [{ step: 0, durationMs: i + 1 }]);
  const report = createReporter(job, () => now);
  for (let step = 0; step < 4; step++) {
    report(step);
    now += 500;
  }
  report(4, 'prepared');
  now += 86_400_000;
  report(4, 'running', null, { installPhase: 'backup' });
  now += 900;
  report(4, 'completed');
  const runs = read(path.join(root, 'timings-history.json'));
  assert.equal(runs.length, 3);
  assert.equal(runs[0][0].durationMs, 2);
  assert.equal(runs.at(-1).at(-1).durationMs, 900);
  assert.equal(read(job.state).elapsedMs, 86_402_900);
});
test('legacy result pid resolves only its job, completion acknowledged once for the installed version', (t) => {
  const job = fixture(t),
    updates = path.dirname(job.state),
    state = { step: 4, status: 'completed', pid: 123 };
  fs.writeFileSync(job.state, JSON.stringify(state));
  fs.writeFileSync(path.join(job.work, 'job.json'), JSON.stringify(job));
  assert.equal(acknowledge(job.state, '1.2.0'), false);
  fs.writeFileSync(path.join(job.work, 'result.json'), JSON.stringify(state));
  assert.equal(findJob(updates, state).release.version, '1.2.0');
  assert.equal(acknowledge(job.state, '1.1.4'), false);
  assert.equal(acknowledge(job.state, '1.2.0'), true);
  assert.equal(acknowledge(job.state, '1.2.0'), false);
  assert.deepEqual(read(job.state), { ...state, acknowledged: true });
});
for (const failure of ['checksum', 'health'])
  test('worker persists failed state and ' + failure + ' outcome', {skip:process.platform==='win32'}, (t) => {
    const job = fixture(t),
      root = path.dirname(job.state),
      old = path.join(root, 'OpenTake Standard.app');
    const bytes = Buffer.from('source archive fixture');
    // Exercise the packaged DMG route. Fake only the download and OS utilities.
    job.release.url = 'https://example.test/OpenTake-Standard-1.2.0-mac-arm64.dmg';
    job.release.size = bytes.length;
    job.release.sha256 = failure === 'checksum' ? '0'.repeat(64) : crypto.createHash('sha256').update(bytes).digest('hex');
    Object.assign(job,{platform:'darwin',pid:2147483647,profile:root,target:old,backups:path.join(root,'backups'),cancel:path.join(root,'cancel'),bundleId:'fixture.standard'});
    const mount=path.join(root,'mount');
    const candidate=path.join(mount,'OpenTake Standard.app/Contents/MacOS');
    fs.mkdirSync(candidate,{recursive:true});
    fs.writeFileSync(path.join(candidate,'OpenTake Standard'),'#!/bin/sh\nexit 1\n',{mode:0o755});
    const bin = path.join(old, 'Contents/MacOS');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'OpenTake Standard'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const stub = path.join(root, 'transport.cjs');
    fs.writeFileSync(
      stub,
      `global.fetch=async()=>new Response('source archive fixture');
       const cp=require('node:child_process'),real=cp.spawn;
       cp.spawn=(cmd,args,opts)=>{
        const run=source=>real(process.execPath,['-e',source],opts);
        if(cmd==='/usr/bin/hdiutil')return run(args[0]==='attach'?'console.log('+JSON.stringify('<key>mount-point</key><string>'+${JSON.stringify(mount)}+'</string>')+')':'');
        if(cmd==='/usr/bin/ditto')return run('require("fs").cpSync('+JSON.stringify(args[0])+','+JSON.stringify(args[1])+',{recursive:true})');
        if(cmd==='/usr/bin/plutil')return run('console.log('+JSON.stringify(args[1]==='CFBundleIdentifier'?'fixture.standard':'1.2.0')+')');
        if(cmd==='/usr/bin/codesign'||cmd==='/usr/bin/xattr')return run('');
        return real(cmd,args,opts);
       }`,
    );
    const config = path.join(job.work, 'job.json');
    fs.writeFileSync(config, JSON.stringify(job));
    const child = spawnSync(
      process.execPath,
      ['--require', stub, path.join(__dirname, 'update-worker.cjs'), config],
      { encoding: 'utf8', timeout: 20_000 },
    );
    assert.equal(child.status, 0, child.stderr);
    const state = read(job.state);
    assert.equal(state.status, 'failed');
    assert.equal(state.rolledBack, failure === 'health');
    assert.equal(state.step, failure === 'health' ? 4 : 1);
    assert.equal(state.downloadedBytes, bytes.length);
    assert.equal(state.totalBytes, bytes.length);
    assert(state.stepStartedAt > 0);
    assert.equal(state.fromVersion, '1.1.4');
    assert.equal(state.toVersion, '1.2.0');
    assert(state.error);
    assert.deepEqual(state, read(path.join(job.work, 'result.json')));
    assert.equal(read(path.join(root, 'timings-history.json')), null);
    if (failure === 'health') {
      assert.equal(state.installPhase, 'restore');
      assert(state.rollbackPid > 0);
      assert.match(state.error, /自检/);
    }
  });
test('trusted operations take no renderer path; cancellation stops at installation', async (t) => {
  const { installUpdateIPC } = require('./client-update.cjs');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'update-ipc-'));
  t.after(() => fs.rmSync(profile, { recursive: true, force: true }));
  const handlers = new Map(),
    event = {};
  installUpdateIPC({
    app: { getPath: () => profile, getVersion: () => '1.1.4', isPackaged: false },
    root: profile,
    trusted: (e) => e === event,
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
  });
  for (const fn of handlers.values()) await assert.rejects(async () => fn({}), /无效窗口/);
  const state = path.join(profile, 'updates/state.json'),
    cancel = path.join(profile, 'updates/cancel');
  fs.writeFileSync(state, JSON.stringify({ status: 'running', step: 4 }));
  handlers.get('standard:update-cancel')(event);
  assert(!fs.existsSync(cancel));
  fs.writeFileSync(state, JSON.stringify({ status: 'running', step: 2 }));
  handlers.get('standard:update-cancel')(event);
  assert(fs.existsSync(cancel));
  assert.throws(() => handlers.get('standard:update-log')(event, '/arbitrary'), /没有找到/);
  fs.writeFileSync(state, JSON.stringify({ status: 'completed', step: 4, toVersion: '1.1.4' }));
  assert.equal(handlers.get('standard:update-ack')(event), true);
  assert.equal(handlers.get('standard:update-ack')(event), false);
});
test('packaged receipt binds bundled runtime and ordinary source bytes', (t) => {
  const { receiptMatches } = require('./client-update.cjs');
  const { hashes, destination } = require('./builtin-payload.cjs');
  const job = fixture(t),
    root = job.work,
    dir = path.join(root, destination);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'agent.mjs'), 'bundled from verified inputs');
  fs.writeFileSync(path.join(dir, 'THIRD-PARTY-NOTICES.txt'), 'notices');
  const other = path.join(root, 'desktop/main.cjs');
  fs.writeFileSync(other, 'main');
  const inputHash = crypto.createHash('sha1').update('blob 4\0main').digest('hex');
  const inputs = path.join(root, 'desktop/builtin-agent-inputs');
  fs.mkdirSync(inputs);
  fs.writeFileSync(path.join(inputs, 'agent.mjs'), 'source');
  const sourceHash = crypto.createHash('sha1').update('blob 6\0source').digest('hex');
  const receipt = {
    version: '1.1.4',
    repository: 'saf1102/opentake-standard',
    localCandidate: true, builtinInputs: true,
    files: { 'desktop/builtin-agent/agent.mjs': sourceHash, 'desktop/main.cjs': inputHash },
  };
  const file = path.join(root, 'release-source.json'),
    origin = 'http://127.0.0.1:1234';
  fs.writeFileSync(file, JSON.stringify(receipt));
  assert.equal(receiptMatches(root, '1.1.4', origin), false);
  receipt.builtinRuntime = hashes(dir);
  fs.writeFileSync(file, JSON.stringify(receipt));
  assert.equal(receiptMatches(root, '1.1.4', origin), true);
  assert.equal(receiptMatches(root, '1.1.4'), false);
  fs.writeFileSync(path.join(inputs, 'agent.mjs'), 'edited');
  assert.equal(receiptMatches(root, '1.1.4', origin), false);
  fs.writeFileSync(path.join(inputs, 'agent.mjs'), 'source');
  fs.writeFileSync(other, 'changed');
  assert.equal(receiptMatches(root, '1.1.4', origin), false);
  fs.writeFileSync(other, 'main');
  fs.appendFileSync(path.join(dir, 'agent.mjs'), 'changed');
  assert.equal(receiptMatches(root, '1.1.4', origin), false);
});
test('a clock adjustment keeps displayed progress; a retry starts fresh', async () => {
  const { measure } = await import('../src/standard/update-progress.mjs');
  const p = { status: 'running', jobId: 'first', step: 3, stepStartedAt: 1 };
  const m = measure(p, 90_001);
  assert.equal(measure(p, 40_001, m).percent, m.percent);
  assert(measure({ ...p, jobId: 'second' }, 40_001, m).percent < m.percent);
});
