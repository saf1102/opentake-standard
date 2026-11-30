import {renameWithRetrySync} from '../file-ops.ts';
import {resolvePython} from './python-runtime.ts';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
/**
 * 联网 lets the agent find material online (pictures, sound, music, data), never software (S先生 2026-10-26: 下载软件、
 * 插件、代码这些在后台关闭). Three layers, whether the switch is on or off:
 * - the package managers are offline and point nowhere, and git reaches only local files;
 * - their commands in the agent's PATH refuse at once;
 * - after every turn, anything in the film folder that is software (installers, archives, programs, package folders,
 *   code libraries other than the kit's own) is moved aside to agent/blocked/, not deleted, and named in the conversation.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const NOWHERE = 'http://127.0.0.1:9/';
/** Environment that keeps package managers from fetching anything. */
export const OFFLINE_PACKAGES: NodeJS.ProcessEnv = {
  npm_config_offline: 'true', npm_config_registry: NOWHERE, npm_config_audit: 'false', npm_config_fund: 'false',
  YARN_ENABLE_NETWORK: '0', YARN_NPM_REGISTRY_SERVER: NOWHERE, BUN_CONFIG_REGISTRY: NOWHERE,
  PIP_NO_INDEX: '1', PIP_INDEX_URL: NOWHERE, PIP_DISABLE_PIP_VERSION_CHECK: '1', UV_OFFLINE: '1', UV_INDEX_URL: NOWHERE,
  CARGO_NET_OFFLINE: 'true', GOPROXY: 'off', GOFLAGS: '-mod=mod', GEM_HOST: NOWHERE,
  HOMEBREW_NO_AUTO_UPDATE: '1', HOMEBREW_NO_INSTALL_FROM_API: '1',
  // git may read the folder, not clone or fetch from anywhere
  GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0',
};
/** Commands that install or fetch software; in the agent's PATH they refuse. */
export const REFUSED_COMMANDS = ['npm', 'npx', 'pnpm', 'pnpx', 'yarn', 'bun', 'bunx', 'pip', 'pip3', 'pipx', 'uv', 'uvx', 'conda', 'mamba', 'brew', 'port', 'gem', 'cargo', 'go', 'deno', 'installer', 'softwareupdate'];
export const refusal = (name: string) => `#!/bin/sh\necho "OpenTake：出片时不能下载或安装软件、插件、代码（${name}）。要找素材可以直接下载图片、音频、数据文件。" >&2\nexit 126\n`;

const PACKAGE_DIRS = new Set(['node_modules', '.git', 'site-packages', '__pypackages__', '.venv', 'venv', 'bower_components', 'jspm_packages']);
const PACKAGE_FILES = /\.(zip|tar|tgz|gz|bz2|xz|7z|rar|whl|egg|dmg|pkg|mpkg|app|exe|msi|deb|rpm|jar|crx|xpi|vsix|dylib|so|node|wasm)$/i;
const CODE = /\.(m?js|cjs|py|sh|rb|pl|php|lua)$/i;
/** Folders the agent's own work lives in, or ours: not looked at. */
const SKIP = new Set(['.tmp', '.tmp-look', '.opentake', 'look', 'render', 'out']);

const hash = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function binary(file: string) {
  try {
    const fd = fs.openSync(file, 'r'), head = Buffer.alloc(4);
    fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
    const m = head.readUInt32BE(0);
    // Mach-O (both byte orders, 32/64-bit, universal) and ELF
    return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0x7f454c46].includes(m);
  } catch { return false; }
}

/**
 * Move the software found in `work` to `dest`. Code is allowed where the agent writes its own (the pages and their
 * folders); a code library in assets/ or vendor/ must be one we allow (`allowed`: sha256 of the copies that are fine).
 */
function savedVersionArchive(work: string, rel: string) {
  const match = /^versions\/v([1-9]\d*)\.zip$/.exec(rel);
  if (!match) return false;
  const project = path.dirname(work), n = match[1];
  // This host-owned snapshot is outside the agent's writable work directory.
  // An archive name alone never grants an exception: every byte must match.
  const snapshot = path.join(project, 'versions', `v${n}`, 'work');
  const result = spawnSync(resolvePython(), [
    fileURLToPath(new URL('./version-archive.py', import.meta.url)), path.join(work, rel), snapshot,
    path.join(project, 'versions', `v${n}.mp4`),
  ], {timeout: 30000, stdio: 'ignore'});
  if(result.error||result.signal||result.status===null||![0,1].includes(result.status))throw Error('版本 ZIP 校验工具未正常运行；原文件保留，请检查 Python 配置后重试。');
  return result.status === 0;
}

/** The film's pages: index.html (and any other page at the top) and every page under compositions/. */
function pages(work: string) {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(work, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (dir === 'compositions' || rel.startsWith('compositions/') || (!dir && entry.name === 'compositions')) walk(rel); }
      else if (/\.html?$/i.test(entry.name) && (!dir || rel.startsWith('compositions/'))) found.push(rel);
    }
  };
  if (fs.existsSync(work)) walk('');
  return found;
}
/** How `page` would write the path to `rel`: relative to the page's own folder. */
const linkFrom = (page: string, rel: string) => path.posix.relative(path.posix.dirname(page), rel) || rel;
const quoted = (text: string, link: string) =>
  new RegExp(`(["'\`(])(\\./)?${link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(["'\`)?#])`).test(text);

/**
 * 11-29: an agent sometimes writes its own drawing script into assets/; moving it aside broke the render
 * (「画面资源加载失败 … assets/chalk.js」). With the network off the agent cannot have downloaded it, so a script in
 * assets/ that a page loads is the agent's own: it moves to compositions/ and the pages are pointed at it there.
 * With the network on it still goes aside, as before.
 */
function relocateOwnScript(work: string, rel: string) {
  const users = pages(work).filter((page) => quoted(fs.readFileSync(path.join(work, page), 'utf8'), linkFrom(page, rel)));
  if (!users.length) return undefined;
  const base = path.posix.basename(rel), ext = path.posix.extname(base);
  let target = `compositions/${base}`;
  for (let n = 2; fs.existsSync(path.join(work, target)); n++) target = `compositions/${base.slice(0, base.length - ext.length)}-${n}${ext}`;
  fs.mkdirSync(path.join(work, 'compositions'), { recursive: true });
  renameWithRetrySync(path.join(work, rel), path.join(work, target));
  for (const page of users) {
    const file = path.join(work, page), from = linkFrom(page, rel), to = linkFrom(page, target);
    const text = fs.readFileSync(file, 'utf8');
    const next = text.split(from).join(to);
    if (next !== text) fs.writeFileSync(file, next);
  }
  return target;
}

export function quarantineSoftware(work: string, dest: string, allowed: string[] = KEPT_LIBRARIES, options: { relocateOwnScripts?: boolean; relocated?: string[] } = {}) {
  const ok = new Set(allowed);
  const moved: string[] = [];
  const move = (rel: string) => {
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    renameWithRetrySync(path.join(work, rel), fs.existsSync(target) ? `${target}.${Date.now()}` : target);
    moved.push(rel);
  };
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(work, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!dir && SKIP.has(entry.name)) continue;
        if (PACKAGE_DIRS.has(entry.name) || /\.(app|framework|bundle)$/i.test(entry.name)) { move(rel); continue; }
        walk(rel); continue;
      }
      const top = rel.split('/')[0];
      if (PACKAGE_FILES.test(entry.name) || binary(path.join(work, rel))) { if (!savedVersionArchive(work, rel)) move(rel); continue; }
      if (CODE.test(entry.name) && (top === 'assets' || top === 'vendor') && !ok.has(hash(path.join(work, rel)))) {
        const target = top === 'assets' && /\.(m?js|cjs)$/i.test(entry.name) && options.relocateOwnScripts ? relocateOwnScript(work, rel) : undefined;
        if (target) options.relocated?.push(`${rel} → ${target}`);
        else move(rel);
      }
    }
  };
  if (fs.existsSync(work)) walk('');
  return moved;
}

/**
 * Code libraries a film may keep in vendor/ (sha256): GSAP 3.15.0's gsap.min.js, which HF.md had films copy until
 * S先生 dropped GSAP on 10-26 for its licence. Films made before keep their copy; new pages animate with CSS.
 */
export const KEPT_LIBRARIES = ['92bb9a96476f983d212a2bc4f54c889039c1696dd4461d40a736860938570fbb'];
