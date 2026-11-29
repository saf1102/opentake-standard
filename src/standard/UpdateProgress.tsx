import { useRef, type CSSProperties } from 'react';
import { clock, duration, labels, measure, minutes } from './update-progress.mjs';
import './update-progress.css';

export type Release = { version: string; notes: string; url: string; arch?: string; size?: number; sha256: string };
export type Progress = {
  step: number;
  status: string;
  error?: string;
  fromVersion?: string;
  toVersion?: string;
  release?: Release;
  totalBytes?: number;
  downloadedBytes?: number;
  elapsedMs?: number;
  stepStartedAt?: number;
  observedAt?: number;
  timings?: { step: number; durationMs: number }[];
  history?: { step: number; durationMs: number }[][];
  acknowledged?: boolean;
  rolledBack?: boolean;
  jobId?: string;
  pid?: number;
  supported?: boolean;
  modified?: boolean;
  reason?: string;
};
type Model = ReturnType<typeof measure>;
export function ProgressPill({ p, model, expand }: { p: Progress; model: Model; expand: () => void }) {
  const ready = p.status === 'prepared';
  return (
    <button className="up-pill" onClick={expand} aria-expanded={false}>
      <span
        aria-hidden="true"
        className="up-ring"
        style={{ '--ring': (ready ? 100 : (model.percent ?? 0)) + '%' } as CSSProperties}
      />
      {ready
        ? '新版已准备好'
        : '更新中 · ' + labels[model.segment] + (model.percent === null ? '' : ' ' + model.percent + '%')}
    </button>
  );
}
function Segments({ model }: { model: Model }) {
  const bars = { gridTemplateColumns: model.weights.map((w) => w + 'fr').join(' ') };
  const grid = { gridTemplateColumns: model.weights.map((w) => 'minmax(29px,' + w + 'fr)').join(' ') };
  return (
    <>
      <div className="up-bars" style={bars} aria-hidden="true">
        {labels.map((name, i) => {
          const active = i === model.segment;
          return (
            <div
              key={name}
              className={
                'up-track' + (active ? ' active' : '') + (active && model.fraction === null ? ' unknown' : '')
              }
            >
              <div
                className="up-fill"
                style={{ width: (i < model.segment ? 100 : active ? (model.fraction ?? 0) * 100 : 0) + '%' }}
              />
            </div>
          );
        })}
      </div>
      <div className="up-labels" style={grid}>
        {labels.map((name, i) => (
          <span key={name} className={i === model.segment ? 'active' : i < model.segment ? 'done' : ''}>
            {name}
            {i < model.segment ? ' ✓' : ''}
          </span>
        ))}
      </div>
    </>
  );
}
export function UpdateProgress({
  p,
  model,
  remaining,
  version,
  current,
  collapse,
  close,
  cancel,
  retry,
  restart,
  log,
  agent,
  error,
  working,
  copied,
}: {
  p: Progress;
  model: Model;
  remaining: number;
  version: string;
  current: string;
  collapse: () => void;
  close: () => void;
  cancel: () => void;
  retry: () => void;
  restart: () => void;
  log: () => void;
  agent: () => void;
  error: string;
  working: boolean;
  copied: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const ready = p.status === 'prepared',
    failed = p.status === 'failed',
    cancelled = p.status === 'cancelled';
  const mb = (bytes: number) => Number((bytes / 1_000_000).toFixed(1)).toLocaleString('zh-CN');
  const detail =
    model.segment === 0
      ? p.totalBytes
        ? mb(p.downloadedBytes || 0) + ' / ' + mb(p.totalBytes) + ' MB'
        : '已下 ' + mb(p.downloadedBytes || 0) + ' MB'
      : model.percent + '%';
  const time = clock(p.elapsedMs || 0).split(':');
  const min = () => {
    const card = ref.current,
      anchor = document.getElementById('standard-update-anchor');
    const rect = card?.getBoundingClientRect();
    collapse();
    requestAnimationFrame(() => {
      if (card && rect && anchor && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const dest = anchor.getBoundingClientRect();
        const floating = card.cloneNode(true) as HTMLElement;
        floating.inert = true;
        floating.setAttribute('aria-hidden', 'true');
        document.body.append(floating);
        const animation = floating.animate(
          [
            { transform: 'none', opacity: 1 },
            {
              transform: `translate(${dest.right - rect.right}px,${dest.top - rect.top}px) scale(.12)`,
              transformOrigin: 'top right',
              opacity: 0,
            },
          ],
          { duration: 170, easing: 'ease-in' },
        );
        animation.onfinish = animation.oncancel = () => floating.remove();
      }
    });
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('#standard-update-anchor button')?.focus(),
    );
  };
  return (
    <aside className="up-card up-float" aria-label="更新进度" ref={ref}>
      <header>
        <div className="up-logo" aria-hidden="true">
          T
        </div>
        <div>
          <h3>
            {ready
              ? version + ' 已准备好'
              : failed
                ? '没有更新到 ' + version
                : cancelled
                  ? '已取消，旧版保留'
                  : '正在更新到 ' + version}
          </h3>
          <small>
            {ready
              ? `新版准备完成，用时 ${time[0]} 分 ${time[1]} 秒`
              : failed
                ? (p.rolledBack
                    ? '已回到 ' + current + '，'
                    : p.step < 4
                      ? '仍在使用 ' + current + '，'
                      : '') + '工程和设置都没动'
                : '可以继续工作，工程和设置都不动'}
          </small>
        </div>
        {!cancelled && (
          <button
            className="up-ghost"
            aria-label={failed ? '关闭更新进度' : '收起更新进度'}
            onClick={failed ? close : min}
          >
            {failed ? '×' : '–'}
          </button>
        )}
      </header>
      {failed ? (
        <>
          <div className="up-failure" role="alert">
            <i className="up-error-dot">!</i>
            <div>
              <b>{labels[model.segment]}这一步出错</b>
              <p className="up-sub">
                {/SHA-256 不一致/.test(p.error || '')
                  ? '校验码不一致，下载的文件不完整'
                  : p.error || '请查看本次更新日志。'}
              </p>
            </div>
          </div>
          <footer className="up-foot">
            <button className="up-ghost" onClick={log}>
              查看日志
            </button>
            <button onClick={agent}>{copied ? '已复制' : '交给智能体'}</button>
            <button className="up-primary" disabled={working} onClick={retry}>
              重试
            </button>
          </footer>
        </>
      ) : ready ? (
        <>
          <Segments model={model} />
          <p className="up-sub up-note">
            先保存工作、等生成和导出结束。重启后约 {duration(model.weights[3])} 装好，新版会自动打开。
          </p>
          <footer className="up-foot">
            <button className="up-ghost" onClick={min}>
              稍后
            </button>
            <button className="up-primary" disabled={working} onClick={restart}>
              已保存，重启
            </button>
          </footer>
        </>
      ) : (
        !cancelled && (
          <>
            <div className="up-now">
              <b>{['下载新版安装包', '核对校验码', '准备新版安装包', '正在安装'][model.segment]}</b>
              <span>{detail}</span>
            </div>
            <p className="up-sub">
              {model.overdue
                ? '比平常久一些，仍在进行'
                : '约 ' +
                  duration(model.weights[model.segment]) +
                  (model.segment === 2 && model.weights[2] === Math.max(...model.weights)
                    ? '，这一步最久'
                    : '')}
            </p>
            <Segments model={model} />
            <footer className="up-foot">
              <small>
                {model.segment === 0
                  ? '预计还要 '
                  : '已用 ' + clock(model.elapsed) + (remaining < 60000 ? ' · 还要' : ' · 还要约 ')}
                {minutes(remaining)}
              </small>
              <button className="up-ghost" disabled={working} onClick={cancel}>
                取消
              </button>
            </footer>
          </>
        )
      )}
      {error && (
        <p role="alert" className="up-sub">
          {error}
        </p>
      )}
    </aside>
  );
}
