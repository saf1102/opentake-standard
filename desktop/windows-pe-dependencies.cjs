'use strict';
// Static PE inspection only: never load/execute inspected files.
// Format: https://learn.microsoft.com/en-us/windows/win32/debug/pe-format
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Windows 11 Home/Pro (non-N) desktop inbox components; optional products/features and VC redistributables
// deliberately absent. Names are exact (case-insensitive), not arbitrary *.dll matches.
const SYSTEM_DLLS = new Set(`
avicap32.dll bthprops.cpl d3dcompiler_47.dll fwpuclnt.dll mmdevapi.dll tdh.dll urlmon.dll
mf.dll mfplat.dll mfreadwrite.dll
dhcpcsvc.dll esent.dll fontsub.dll ndfapi.dll tbs.dll uiautomationcore.dll winusb.dll

advapi32.dll avrt.dll bcrypt.dll bcryptprimitives.dll cabinet.dll cfgmgr32.dll clbcatq.dll
combase.dll comctl32.dll comdlg32.dll credui.dll crypt32.dll cryptbase.dll cryptnet.dll
cryptsp.dll cryptui.dll d2d1.dll d3d11.dll d3d12.dll d3d9.dll dcomp.dll dbghelp.dll
dnsapi.dll dsound.dll dwmapi.dll dwrite.dll dxgi.dll dxva2.dll faultrep.dll gdi32.dll
gdi32full.dll gdiplus.dll hid.dll imagehlp.dll imm32.dll iphlpapi.dll kernel32.dll kernelbase.dll ksuser.dll
logoncli.dll mpr.dll msacm32.dll msasn1.dll mscms.dll msimg32.dll msvcrt.dll ncrypt.dll
netapi32.dll nsi.dll ntdll.dll ntmarta.dll ole32.dll oleacc.dll oleaut32.dll opengl32.dll
pdh.dll powrprof.dll profapi.dll propsys.dll psapi.dll rasapi32.dll rpcrt4.dll rsaenh.dll
sechost.dll secur32.dll setupapi.dll shell32.dll shlwapi.dll shcore.dll sspicli.dll
user32.dll userenv.dll usp10.dll ucrtbase.dll uxtheme.dll version.dll wevtapi.dll
win32u.dll windowscodecs.dll winhttp.dll wininet.dll winmm.dll winspool.drv wintrust.dll
wldap32.dll ws2_32.dll wtsapi32.dll
`.trim().split(/\s+/));
function isSystemDll(name) {
  name = String(name).toLowerCase();
  if (/^(?:msvcp|vcruntime|concrt)\d.*\.dll$/.test(name)) return false;
  return SYSTEM_DLLS.has(name) || /^api-ms-win-[a-z0-9-]+-l\d+-\d+-\d+\.dll$/.test(name);
}

function parsePeImports(input, label = '<buffer>') {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const fail = message => { throw Error(`PE 导入表无效（${label}）：${message}`); };
  function range(offset, size) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0 || offset > bytes.length - size) fail('数据越界或文件截断');
    return offset;
  }
  const u16 = offset => bytes.readUInt16LE(range(offset, 2));
  const u32 = offset => bytes.readUInt32LE(range(offset, 4));
  if (bytes.length < 64 || bytes.toString('ascii', 0, 2) !== 'MZ') fail('缺少 MZ 文件头');
  const pe = u32(0x3c); range(pe, 24);
  if (bytes.toString('ascii', pe, pe + 4) !== 'PE\0\0') fail('缺少 PE 签名');
  const machine = u16(pe + 4), sectionCount = u16(pe + 6), optionalSize = u16(pe + 20), optional = pe + 24;
  range(optional, optionalSize);
  const magic = u16(optional), is64 = magic === 0x20b;
  if (magic !== 0x10b && !is64) fail('不支持的可选文件头');
  const directoryStart = is64 ? 112 : 96, countOffset = is64 ? 108 : 92;
  if (optionalSize < directoryStart) fail('可选文件头不完整');
  const imageBase = is64 ? bytes.readBigUInt64LE(range(optional + 24, 8)) : BigInt(u32(optional + 28));
  const headerSize = u32(optional + 60), directoryCount = u32(optional + countOffset);
  if (directoryCount > Math.floor((optionalSize - directoryStart) / 8)) fail('数据目录超出可选文件头');
  if (headerSize > bytes.length) fail('文件头大小超出文件');
  const sections = [], sectionTable = optional + optionalSize;
  range(sectionTable, sectionCount * 40);
  for (let index = 0; index < sectionCount; index++) {
    const at = sectionTable + index * 40;
    const section = { virtualSize: u32(at + 8), rva: u32(at + 12), rawSize: u32(at + 16), raw: u32(at + 20) };
    range(section.raw, section.rawSize);
    sections.push(section);
  }
  function mapped(rva, size) {
    if (!Number.isSafeInteger(rva) || rva < 0 || rva > 0xffffffff || size < 0) fail('无效 RVA');
    if (rva < headerSize && size <= headerSize - rva) return { offset: range(rva, size), available: headerSize - rva };
    const matches = sections.filter(section => rva >= section.rva && rva - section.rva < Math.max(section.virtualSize, section.rawSize));
    if (matches.length !== 1) fail('RVA 未映射或节地址重叠');
    const section = matches[0], delta = rva - section.rva;
    if (delta > section.rawSize || size > section.rawSize - delta) fail('RVA 指向未存储的数据');
    return { offset: range(section.raw + delta, size), available: section.rawSize - delta };
  }
  function dllName(rva) {
    if (!rva) fail('DLL 名称地址为空');
    const {offset, available} = mapped(rva, 1);
    const end = bytes.indexOf(0, offset);
    if (end < offset || end >= offset + Math.min(available, 512)) fail('DLL 名称未终止或过长');
    const raw = bytes.subarray(offset, end);
    if (!raw.length || raw.some(byte => byte < 0x21 || byte > 0x7e)) fail('DLL 名称不是可打印 ASCII');
    const name = raw.toString('ascii').toLowerCase();
    if (!/^[a-z0-9_+.@-]+\.(?:dll|drv|cpl|exe|pyd|node)$/.test(name)) fail('DLL 名称含路径或格式错误：' + name);
    return name;
  }
  function directory(index, stride, delayed) {
    if (directoryCount <= index) return [];
    const at = optional + directoryStart + index * 8, rva = u32(at), size = u32(at + 4);
    if (!rva && !size) return [];
    if (!rva || size < stride) fail('导入目录地址或长度不完整');
    const {offset} = mapped(rva, size), names = [];
    for (let cursor = 0; cursor + stride <= size; cursor += stride) {
      const row = offset + cursor;
      if (bytes.subarray(row, row + stride).every(byte => byte === 0)) return [...new Set(names)];
      let nameRva = u32(row + (delayed ? 4 : 12));
      if (delayed) {
        const attributes = u32(row);
        if (attributes & ~1) fail('延迟导入属性含保留位');
        if (!(attributes & 1)) {
          const relative = BigInt(nameRva) - imageBase;
          if (relative < 0n || relative > 0xffffffffn) fail('延迟导入 VA 无法转换为 RVA');
          nameRva = Number(relative);
        }
      }
      names.push(dllName(nameRva));
    }
    fail('导入目录缺少空终止项');
  }
  const imports = directory(1, 20, false), delayImports = directory(13, 32, true);
  return { machine, format: is64 ? 'PE32+' : 'PE32', imports, delayImports, dependencies: [...new Set([...imports, ...delayImports])].sort() };
}

// The audited NumPy/SciPy/Shapely/llvmlite wheels use delvewheel to register their sibling
// <package>.libs directory in __init__.py. Restrict each allowance to that package,
// and require the actual initializer to retain this registration before accepting it.
function windowsDependencyOptions(root) {
  root = path.resolve(root);
  const loadGroups = [], nodeHosts = [];
  const hosts = ['OpenTake Pro.exe', 'OpenTake Standard.exe'].map(name => path.join(root, name)).filter(file => fs.existsSync(file));
  if (hosts.length > 1) throw Error('包根存在多个 Node/Electron 宿主，拒绝猜测');
  // @img/sharp-win32-x64 0.35.5, fixed npm archive verified against package-lock
  // integrity; /DELAYLOAD:node.exe uses the node-gyp hook in the Electron process.
  // https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules
  const sharpSha256 = '971048779f9c8598df14641dfc03c625885c93f473a788e65ca2deb50d0b083e';
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const child = path.join(dir, entry.name);
      if (entry.isFile() && hosts.length && entry.name === 'sharp-win32-x64-0.35.5.node' && path.basename(dir) === 'lib' && path.basename(path.dirname(dir)) === 'sharp-win32-x64' && path.basename(path.dirname(path.dirname(dir))) === '@img') {
        const digest = crypto.createHash('sha256').update(fs.readFileSync(child)).digest('hex');
        if (digest !== sharpSha256) throw Error('sharp 宿主映射的二进制 SHA 与审核版本不符');
        nodeHosts.push({module: path.relative(root, child), executable: path.relative(root, hosts[0]), sha256: sharpSha256});
      }
      if (!entry.isDirectory()) continue;
      if (['numpy', 'scipy', 'shapely', 'llvmlite'].includes(entry.name) && path.basename(dir).toLowerCase() === 'site-packages') {
        const library = path.join(dir, entry.name + '.libs'), init = path.join(child, '__init__.py');
        if (fs.existsSync(library) && fs.existsSync(init)) {
          if (fs.lstatSync(library).isSymbolicLink() || fs.lstatSync(init).isSymbolicLink()) throw Error('DLL 初始化路径不接受符号链接');
          const source = fs.readFileSync(init, 'utf8');
          const normalized = source.replaceAll('"', "'");
          if (normalized.includes("os.path.join(os.path.dirname(__file__), os.pardir, '" + entry.name + ".libs')") && /os\.add_dll_directory\(libs_dir\)/.test(source)) {
            loadGroups.push({root: path.relative(root, child), directories: [path.relative(root, library)]});
          }
        }
      }
      visit(child);
    }
  }
  visit(root);
  return {loadGroups, nodeHosts};
}

function scanWindowsDependencies(root, options = {}) {
  root = path.resolve(root);
  const files = [], names = new Map(), directories = new Map(), errors = [];
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw Error('Windows 依赖扫描不接受符号链接：' + relative(file));
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && /\.(?:exe|dll|pyd|node)$/i.test(entry.name)) {
        const key = file.toLowerCase();
        if (names.has(key)) throw Error('Windows 文件名大小写冲突：' + relative(file));
        names.set(key, file);
        if (!directories.has(dir)) directories.set(dir, []);
        directories.get(dir).push(file);
        files.push(file);
      }
    }
  }
  visit(root);
  const within = (file, base = root) => file === base || file.startsWith(base + path.sep);
  function localPath(value) {
    if (typeof value !== 'string' || !value) throw Error('Windows DLL 搜索目录无效');
    const resolved = path.resolve(root, value);
    if (!within(resolved) || !fs.statSync(resolved).isDirectory()) throw Error('Windows DLL 搜索目录必须位于包内：' + value);
    return resolved;
  }
  const groups = (options.loadGroups || []).map(group => ({root: localPath(group.root), directories: group.directories.map(localPath)}));
  const rows = [], missing = [], parsedFiles = new Map();
  for (const file of files) {
    try {parsedFiles.set(file, parsePeImports(fs.readFileSync(file), relative(file)));}
    catch (error) { errors.push({file: relative(file), message: error.message}); }
  }
  const nodeHosts = new Map();
  for (const mapping of options.nodeHosts || []) {
    const module = path.resolve(root, mapping.module), executable = path.resolve(root, mapping.executable);
    if (!within(module) || !within(executable) || !/\.node$/i.test(module) || !/\.exe$/i.test(executable) || !parsedFiles.has(module) || !parsedFiles.has(executable) || !/^[a-f0-9]{64}$/.test(mapping.sha256 || '')) throw Error('Node/Electron 延迟导入宿主映射无效');
    if (crypto.createHash('sha256').update(fs.readFileSync(module)).digest('hex') !== mapping.sha256) throw Error('Node 原生模块宿主映射 SHA 不符');
    if (nodeHosts.has(module)) throw Error('Node 原生模块存在多个宿主映射');
    nodeHosts.set(module, executable);
  }
  for (const file of files) {
    const parsed = parsedFiles.get(file);
    if (!parsed) continue;
    // Same-directory dependencies and the executable's directory are loader-visible.
    // Other directories must be explicitly backed by loader configuration; never use
    // a package-wide basename index (it could hide a missing DLL in another runtime).
    const search = [path.dirname(file)];
    for (let dir = path.dirname(file); within(dir); dir = path.dirname(dir)) {
      if ((directories.get(dir) || []).some(entry => /\.exe$/i.test(entry))) { search.push(dir); break; }
      if (dir === root) break;
    }
    for (const group of groups) if (within(file, group.root)) search.push(...group.directories);
    const resolved = parsed.dependencies.map(dll => {
      const bundled = [...new Set(search)].map(dir => names.get(path.join(dir, dll).toLowerCase())).find(candidate => candidate && parsedFiles.get(candidate)?.machine === parsed.machine);
      const host = nodeHosts.get(file);
      const mappedHost = !bundled && /^(?:node\.exe|node\.dll)$/.test(dll) && parsed.delayImports.includes(dll) && !parsed.imports.includes(dll) && host && parsedFiles.get(host)?.machine === parsed.machine ? host : null;
      const result = {dll, kind: bundled ? 'bundled' : mappedHost ? 'bundled-host' : isSystemDll(dll) ? 'windows11' : 'missing'};
      if (bundled || mappedHost) result.path = relative(bundled || mappedHost);
      if (mappedHost) result.loader = 'node-gyp-delay-load-hook';
      if (result.kind === 'missing') missing.push({file: relative(file), dll, delayed: parsed.delayImports.includes(dll)});
      return result;
    });
    rows.push({file: relative(file), ...parsed, resolved});
  }
  return {schema: 1, root, policy: 'windows11-home-pro-non-n-inbox-and-loader-visible-bundle', ok: !missing.length && !errors.length, fileCount: files.length, missing, errors, files: rows};
}
function assertWindowsDependencies(root, options) {
  const report = scanWindowsDependencies(root, options);
  if (!report.ok) {
    const error = Error('干净 Windows 依赖检查失败：\n' + [...report.errors.map(row => row.message), ...report.missing.map(row => `${row.file} 缺少 ${row.dll}${row.delayed ? '（延迟导入）' : ''}`)].join('\n'));
    error.code = 'WINDOWS_DEPENDENCY_MISSING'; error.report = report; throw error;
  }
  return report;
}
module.exports = {parsePeImports, isSystemDll, windowsDependencyOptions, scanWindowsDependencies, assertWindowsDependencies};
if (require.main === module) {
  const root = process.argv[2];
  if (!root || process.argv.length > 3) throw Error('用法：node windows-pe-dependencies.cjs 包目录');
  const report = scanWindowsDependencies(root, windowsDependencyOptions(root));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}
