const { app, BrowserWindow, Menu, ipcMain, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, execFileSync } = require('node:child_process');
const { read, findJob, write } = require('./update-state.cjs');
const { userDataPath } = require('./policy.cjs');

function run(stateFile) {
  const profile = userDataPath(app.getPath('appData'));
  const updates = path.join(profile, 'updates');
  if (stateFile !== path.join(updates, 'state.json')) return app.quit();
  const initial = read(stateFile);
  const job = initial && findJob(updates, initial);
  if (!job || initial.status !== 'prepared') return app.quit();
  const sandboxProfile = path.join(updates, 'progress-ui');
  fs.mkdirSync(sandboxProfile, { recursive: true });
  app.commandLine.appendSwitch('disable-background-networking');
  app.setPath('userData', sandboxProfile);
  app.setPath('sessionData', sandboxProfile);
  const theme = process.argv.includes('--update-theme=warm') ? 'warm' : 'original';
  const page = path.join(__dirname, 'update-progress.html');
  let win, timer, failureAt, completedAt, openPid, oldAvailable;
  const alive = (pid) => {
    try {
      if (!Number.isSafeInteger(pid) || pid <= 0) return false;
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  function oldVersionAvailable() {
    try {
      const target = path.resolve(process.execPath, '../../..');
      return (
        path.basename(target) === 'OpenTake Standard.app' &&
        target === job.target &&
        execFileSync(
          '/usr/bin/plutil',
          ['-extract', 'CFBundleShortVersionString', 'raw', path.join(target, 'Contents/Info.plist')],
          { encoding: 'utf8' },
        ).trim() === initial.fromVersion
      );
    } catch {
      return false;
    }
  }
  app
    .whenReady()
    .then(async () => {
      const { measure, clock } = await import('../src/standard/update-progress.mjs');
      const history = read(path.join(updates, 'timings-history.json'));
      const allowed = new Set(
        [
          page,
          path.join(__dirname, 'update-progress-page.js'),
          path.resolve(__dirname, '../src/standard/update-progress.css'),
        ].map((p) => pathToFileURL(p).href),
      );
      Menu.setApplicationMenu(null);
      session.defaultSession.webRequest.onBeforeRequest((details, cb) =>
        cb({ cancel: !allowed.has(details.url) }),
      );
      session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
      session.defaultSession.setPermissionCheckHandler(() => false);
      win = new BrowserWindow({
        width: 360,
        height: 220,
        frame: false,
        resizable: false,
        closable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        center: true,
        alwaysOnTop: true,
        show: false,
        transparent: true,
        webPreferences: {
          preload: path.join(__dirname, 'update-progress-preload.cjs'),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          devTools: false,
          backgroundThrottling: false,
        },
      });
      const trusted = (e) =>
        e.sender === win.webContents &&
        e.senderFrame === win.webContents.mainFrame &&
        e.senderFrame.url === pathToFileURL(page).href;
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      let model = null,
        previous;
      ipcMain.handle('standard-progress:state', (e) => {
        if (!trusted(e)) throw Error('无效窗口');
        return model;
      });
      ipcMain.handle('standard-progress:open-old', (e) => {
        if (!trusted(e) || !model?.canOpen || !oldVersionAvailable()) throw Error('旧版尚未就绪');
        const child = spawn(process.execPath, [], {
          env: { ...process.env, OPENTAKE_UPDATE_READY: '' },
          detached: true,
          stdio: 'ignore',
        });
        child.on('error', () => {
          openPid = undefined;
        });
        openPid = child.pid;
        child.unref();
      });
      function tick() {
        const state = read(stateFile);
        if (!state) return;
        if (state.pid !== initial.pid || state.status === 'cancelled') return app.quit();
        if (state.status === 'completed') {
          completedAt ??= Date.now();
          if (Date.now() - completedAt >= 1000) return app.quit();
        }
        const failed = state.status === 'failed';
        let canOpen = false,
          showFailure = false;
        if (failed) {
          failureAt ??= Date.now();
          const startup = read(path.join(profile, 'startup.json'));
          if (startup && (startup.pid === state.rollbackPid || startup.pid === openPid) && alive(startup.pid))
            return app.quit();
          showFailure = Date.now() - failureAt >= 30_000;
          if (showFailure) oldAvailable ??= oldVersionAvailable();
          canOpen = showFailure && !alive(openPid) && oldAvailable;
        }
        const m = measure(
          { ...state, history, observedAt: fs.statSync(stateFile).mtimeMs },
          Date.now(),
          previous,
        );
        previous = m;
        model = {
          theme,
          version: state.toVersion || job.release.version,
          old: state.fromVersion,
          phase: state.installPhase,
          error: showFailure ? state.error : '',
          canOpen,
          weights: m.weights,
          fraction: m.fraction || 0,
          elapsed: clock(state.status === 'prepared' ? 0 : m.actual),
          overdue: m.overdue,
          restoring: failed && !showFailure,
        };
        if (!win.isVisible() && !alive(job.pid)) win.showInactive();
      }
      tick();
      await win.loadFile(page);
      // The renderer and all its assets are loaded before allowing the old app to quit.
      const deadline = Date.now() + 8000;
      while (!(await win.webContents.executeJavaScript('window.progressPageReady === true'))) {
        if (Date.now() > deadline) throw Error('进度窗未就绪');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      write(path.join(job.work, 'progress-ready.json'), { pid: process.pid });
      timer = setInterval(tick, 300);
    })
    .catch(() => app.quit());
  setTimeout(() => app.quit(), 15 * 60_000).unref();
  app.on('before-quit', () => {
    if (win && !win.isDestroyed()) win.destroy();
  });
  app.on('will-quit', () => clearInterval(timer));
}
module.exports = { run };
