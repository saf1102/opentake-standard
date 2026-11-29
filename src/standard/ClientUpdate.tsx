import {IS_MAC} from '../general/platform';
import {WindowsAboutUpdate,WindowsClientUpdate} from './WindowsUpdate';
import {RELEASES_PAGE,mb} from './update-shared';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import pkg from '../../package.json';
import { saveCurrentWorkspace } from '../workspace/navigation-guard';
import { UpdateProgress, ProgressPill, type Progress, type Release } from './UpdateProgress';
import { measure } from './update-progress.mjs';
import './client-update.css';
type View = {
  currentVersion: string;
  release: Release | null;
  available: boolean;
  notify: boolean;
  offline?: boolean;
};
type Bridge = {
  updateStatus: () => Promise<Progress>;
  updateStart: (r: Release) => Promise<void>;
  updateCancel: () => Promise<void>;
  updateRestart: (theme: string) => Promise<void>;
  updateLog: () => Promise<void>;
  updateAck: () => Promise<boolean>;
};
const bridge = () => (window as unknown as { standardDesktop?: Bridge }).standardDesktop;
async function api(route: string, body?: unknown) {
  const r = await fetch(
    '/api/upgrade/' + route,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : undefined,
  );
  if (!r.ok) throw Error('检查更新暂时不可用');
  return r.json();
}
const show = () => window.dispatchEvent(new Event('standard-update-open'));

let anchor: HTMLSpanElement | null = null;
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
function setAnchor(el: HTMLSpanElement | null) {
  anchor = el;
  for (const cb of listeners) cb();
}
function WindowsReminder(){const[v,setV]=useState<View>();useEffect(()=>{const cb=(e:Event)=>setV((e as CustomEvent<View>).detail);window.addEventListener('standard-update-state',cb);return()=>window.removeEventListener('standard-update-state',cb)},[]);return v?.notify&&v.release?<button className="standard-update-remind" onClick={show}>● 有新版本 {v.release.version}</button>:null}

export function UpdateReminder(){return IS_MAC?<MacReminder/>:<WindowsReminder/>}
function MacReminder() {
  return <span ref={setAnchor} id="standard-update-anchor" />;
}
export function AboutUpdate(){return IS_MAC?<MacAboutUpdate/>:<WindowsAboutUpdate/>}
export function ClientUpdate(){return IS_MAC?<MacClientUpdate/>:<WindowsClientUpdate/>}

function MacAboutUpdate() {
  const [daily, setDaily] = useState(true),
    [message, setMessage] = useState('');
  useEffect(() => {
    void api('preferences')
      .then((v) => setDaily(v.daily))
      .catch(() => {});
  }, []);
  return (
    <section className="standard-update-about">
      <h2>关于与更新</h2>
      <p>OpenTake Standard 是开源免费的，源码在 GitHub。</p>
      <div className="srow">
        <div>
          <b>当前版本</b>
          <small>{pkg.version}</small>
        </div>
        <span />
        <button
          onClick={() => {
            setMessage('正在检查…');
            void api('state')
              .then((v) => {
                const state = v.clientUpdate as View;
                window.dispatchEvent(new CustomEvent('standard-update-state', { detail: state }));
                setMessage(
                  state.offline ? '暂时无法检查，请稍后重试' : state.available ? '发现新版本' : '已是最新',
                );
                if (state.available) show();
              })
              .catch((e) => setMessage(e.message));
          }}
        >
          检查更新
        </button>
      </div>
      <p role="status">{message}</p>
      <div className="srow">
        <label>
          <b>自动检查更新</b>
          <small>每天一次；只报版本号和随机安装编号，不上传个人信息。</small>
          <input
            type="checkbox"
            checked={daily}
            onChange={(e) => {
              const next = e.target.checked;
              void fetch('/api/upgrade/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ daily: next }),
              })
                .then((r) => {
                  if (!r.ok) throw Error('保存失败');
                  setDaily(next);if(!next)window.dispatchEvent(new CustomEvent('opentake-upgrade-notice',{detail:''}));
                })
                .catch((e) => setMessage(e.message));
            }}
          />
        </label>
      </div>
      <div className="srow">
        <b>更新说明</b>
        <span />
        <button onClick={show}>查看 ›</button>
      </div>
    </section>
  );
}

const query = new URLSearchParams(globalThis.location?.search);
const mode =
  import.meta.env?.DEV &&
  ['download', 'compile', 'collapsed', 'ready', 'install', 'failed', 'done'].includes(
    query.get('update-preview') || '',
  )
    ? query.get('update-preview')
    : null;
const previewTime = Date.now();
function preview(): Progress {
  const step = mode === 'download' ? 0 : mode === 'ready' || mode === 'done' ? 4 : 3;
  const release = { version: '1.2.0', notes: '更新进度窗', url: '', sha256: '' };
  return {
    status:
      mode === 'done'
        ? 'completed'
        : mode === 'failed'
          ? 'failed'
          : mode === 'ready'
            ? 'prepared'
            : 'running',
    step,
    toVersion: release.version,
    release,
    fromVersion: '1.1.0',
    elapsedMs: mode === 'ready' ? 425000 : 292000,
    downloadedBytes: 68000000,
    totalBytes: 113000000,
    stepStartedAt: previewTime - (step === 3 ? 129000 : 9000),
    observedAt: previewTime,
    error: mode === 'failed' ? '构建命令未成功完成，请查看本次更新日志。' : undefined,
  };
}
function MacClientUpdate() {
  const slot = useSyncExternalStore(subscribe, () => anchor);
  const [view, setView] = useState<View>(),
    [open, setOpen] = useState(false),
    [p, setP] = useState<Progress>(() => (mode ? preview() : { step: 0, status: 'idle' }));
  const [collapsed, setCollapsed] = useState(mode === 'collapsed'),
    [hidden, setHidden] = useState(false),
    [error, setError] = useState('');
  const [copied, setCopied] = useState(false),
    [working, setWorking] = useState(false),
    [notesOnly, setNotesOnly] = useState(false);
  const [toast, setToast] = useState<Progress | null>(null);
  const previousModel = useRef<ReturnType<typeof measure>>(undefined);
  const progressRef = useRef(p);
  progressRef.current = p;
  const lock = useRef(false),
    seen = useRef(''),
    last = useRef(''),
    eta = useRef({ key: '', value: 0 });
  useEffect(() => {
    let disposed = false,
      timer: ReturnType<typeof setTimeout>;
    const receive = (e: Event) => setView((e as CustomEvent<View>).detail);
    const display = () => {
      if (['running', 'prepared'].includes(progressRef.current.status)) {
        setHidden(false);
        setCollapsed(false);
        return;
      }
      setOpen(true);
      setNotesOnly(false);
      setError('');
    };
    window.addEventListener('standard-update-state', receive);
    window.addEventListener('standard-update-open', display);
    if (mode) {
      document.documentElement.dataset.uiTheme = query.get('theme') === 'warm' ? 'warm' : 'original';
    } else {
      void api('client')
        .then((v) => {
          if (!disposed) setView(v);
        })
        .catch(() => {});
      async function poll() {
        try {
          const value = await bridge()?.updateStatus();
          if (value && !disposed) setP(value);
        } catch {
          /* A poll can overlap shutdown. Keep the last known state. */
        }
        if (!disposed && bridge()) timer = setTimeout(poll, 750);
      }
      void poll();
    }
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener('standard-update-state', receive);
      window.removeEventListener('standard-update-open', display);
    };
  }, []);
  useEffect(() => {
    const transition = [p.jobId, p.pid, p.status].join('/');
    if (last.current !== transition) {
      last.current = transition;
      if (['prepared', 'failed', 'cancelled'].includes(p.status)) {
        setCollapsed(false);
        setHidden(false);
        setError('');
      }
      if (p.status === 'running' || p.status === 'prepared') setOpen(false);
    }
    if (p.status === 'cancelled') {
      const t = setTimeout(() => setHidden(true), 3000);
      return () => clearTimeout(t);
    }
  }, [p.jobId, p.pid, p.status]);
  useEffect(() => {
    if (p.status !== 'completed' || p.acknowledged || !p.toVersion || (!mode && p.toVersion !== pkg.version))
      return;
    if (seen.current === p.toVersion) return;
    seen.current = p.toVersion;
    setToast(p);
  }, [p]);
  useEffect(() => {
    if (!toast) return;
    if (!mode)
      void bridge()
        ?.updateAck()
        .catch(() => {
          seen.current = '';
        });
    const t = setTimeout(() => setToast(null), 12000);
    return () => clearTimeout(t);
  }, [toast]);
  const supported = p.supported,
    reason = p.reason || '请交给智能体更新';
  const [noteRelease, setNoteRelease] = useState<Release>();
  const r = notesOnly ? noteRelease : view?.release;
  const version = p.toVersion || r?.version || '新版',
    current = p.fromVersion || pkg.version;
  const busy = ['running', 'prepared'].includes(p.status);
  const active = busy || p.status === 'failed' || p.status === 'cancelled';
  const showCard =
    active && !hidden && !collapsed && !(p.status === 'running' && p.step === 4) && mode !== 'install';
  const now = mode ? previewTime : Date.now(),
    model = measure(p, now, previousModel.current);
  previousModel.current = model;
  const etaKey = [p.jobId, p.step, Math.floor(now / 5000)].join('/');
  if (eta.current.key !== etaKey) eta.current = { key: etaKey, value: model.remaining };
  function action(fn: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setWorking(true);
    setError('');
    void fn()
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        lock.current = false;
        setWorking(false);
      });
  }
  async function start(release?: Release | null) {
    if (mode) return;
    if (!release || !bridge()) throw Error('请重新检查更新');
    await bridge()!.updateStart(release);
    setHidden(false);
    setCollapsed(false);
    setOpen(false);
    setCopied(false);
    setP(await bridge()!.updateStatus());
  }
  async function restart() {
    if (mode) return;
    await saveCurrentWorkspace();
    const activity = await api('activity');
    if (activity.writes) throw Error('正在保存，请等写入结束后重启。');
    if (
      activity.jobs.length &&
      !window.confirm(activity.jobs.join('、') + '还没结束，重启会中断它。继续重启？')
    )
      return;
    await bridge()?.updateRestart(document.documentElement.dataset.uiTheme || 'original');
  }
  async function dismiss(action: string) {
    if (!mode) {
      const v = await api('dismiss', { action });
      window.dispatchEvent(new CustomEvent('standard-update-state', { detail: v }));
    }
    setOpen(false);
  }
  const expand = () => {
    setCollapsed(false);
    setHidden(false);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.up-card header button')?.focus());
  };
  return (
    <>
      {slot &&
        createPortal(
          busy && collapsed ? (
            <ProgressPill p={p} model={model} expand={expand} />
          ) : !busy && view?.notify && view.release ? (
            <button className="standard-update-remind" onClick={show}>
              ● 有新版本 {view.release.version}
            </button>
          ) : null,
          slot,
        )}
      {showCard && (
        <UpdateProgress
          p={p}
          model={model}
          remaining={eta.current.value}
          version={version}
          current={current}
          working={working}
          error={error}
          copied={copied}
          collapse={() => setCollapsed(true)}
          close={() => setHidden(true)}
          cancel={() =>
            action(async () => {
              if (!mode) await bridge()?.updateCancel();
            })
          }
          retry={() => action(() => start(p.release ?? view?.release))}
          restart={() => action(restart)}
          log={() =>
            action(async () => {
              if (!mode) await bridge()?.updateLog();
            })
          }
          agent={() =>
            action(async () => {
              await navigator.clipboard.writeText('按 AGENTS.md 把 OpenTake Standard 更新到 ' + version);
              setCopied(true);
            })
          }
        />
      )}
      {mode === 'install' && (
        <iframe
          title="独立安装进度窗预览"
          className="up-install-preview"
          src="/desktop/update-progress.html"
          onLoad={(e) => {
            const frame = e.currentTarget.contentWindow as
              | (Window & { paintInstallation?: (m: unknown) => void })
              | null;
            frame?.paintInstallation?.({
              theme: query.get('theme') === 'warm' ? 'warm' : 'original',
              version,
              phase: 'health',
              elapsed: '0:38',
              weights: model.weights,
              fraction: 0.7,
            });
          }}
        />
      )}
      {toast && (
        <div className="up-toast" role="status">
          已更新到 {toast.toVersion} ·{' '}
          <button
            onClick={() => {
              setNoteRelease(toast.release ?? view?.release ?? undefined);
              setToast(null);
              setNotesOnly(true);
              setOpen(true);
            }}
          >
            查看更新内容
          </button>
        </div>
      )}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="pro-flow-overlay" />
          <Dialog.Content className="standard-update-dialog" aria-describedby={undefined}>
            <header>
              <img src="/opentake-icon-512.png" alt="" />
              <div>
                <Dialog.Title>OpenTake Standard {r?.version ?? pkg.version}</Dialog.Title>
                <small>你现在用的是 {pkg.version}</small>
              </div>
            </header>
            <div className="update-notes">
              <h4>这次更新了什么</h4>
              <ul>
                {(r?.notes || '尚无更新说明')
                  .split('\n')
                  .filter(Boolean)
                  .map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
              </ul>
            </div>
            {!notesOnly && (
              <>
                <div className="update-ways">
                  {supported && view?.available && r && (
                    <div className="recommended">
                      <b>一键更新</b>
                      <p>{r.version} · {r.arch==='x64'?'Intel':'Apple 芯片'} · {mb(r.size)} MB。下载官方安装包并核对校验码。旧版本保留，启动失败自动换回。</p>
                      {p.modified&&<p className="update-modified">这个 App 的代码被改过，更新会换成官方版本。改动请先自己保存。</p>}
                      <button className="primary" disabled={working} onClick={() => action(() => start(r))}>
                        现在更新
                      </button>
                    </div>
                  )}
                  <div>
                    <a href={RELEASES_PAGE} target="_blank" rel="noreferrer">到 GitHub 下载安装包 ↗</a>
                    <b>交给智能体</b>
                    <p>{supported ? '复制下面这句话发给你的智能体。' : reason}</p>
                    <code>按 AGENTS.md 把 OpenTake Standard 更新到 {r?.version ?? '最新版'}</code>
                    <button
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(`按 AGENTS.md 把 OpenTake Standard 更新到 ${r?.version ?? '最新版'}`)
                          .then(() => setCopied(true))
                          .catch(() => setError('复制失败，请手动选中复制'))
                      }
                    >
                      {copied ? '已复制' : '复制'}
                    </button>
                  </div>
                </div>
                <footer>
                  <small>每天检查一次，可在设置里关闭</small>
                  <button onClick={() => action(() => dismiss('later'))}>稍后提醒</button>
                  <button disabled={!r} onClick={() => action(() => dismiss('skip'))}>
                    跳过这个版本
                  </button>
                </footer>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <Dialog.Close className="update-close" aria-label="关闭更新窗口">
              ×
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
