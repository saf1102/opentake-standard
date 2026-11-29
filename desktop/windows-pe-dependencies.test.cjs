'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {parsePeImports, isSystemDll, scanWindowsDependencies, assertWindowsDependencies, windowsDependencyOptions} = require('./windows-pe-dependencies.cjs');

function pe({is64 = true, imports = [], delayed = [], legacyDelay = false} = {}) {
  const bytes = Buffer.alloc(0x1000), header = 0x80, optional = header + 24, optionalSize = is64 ? 240 : 224;
  bytes.write('MZ'); bytes.writeUInt32LE(header, 0x3c); bytes.write('PE\0\0', header);
  bytes.writeUInt16LE(is64 ? 0x8664 : 0x14c, header + 4); bytes.writeUInt16LE(1, header + 6); bytes.writeUInt16LE(optionalSize, header + 20);
  bytes.writeUInt16LE(is64 ? 0x20b : 0x10b, optional);
  if (is64) bytes.writeBigUInt64LE(0x140000000n, optional + 24); else bytes.writeUInt32LE(0x400000, optional + 28);
  bytes.writeUInt32LE(0x200, optional + 60); bytes.writeUInt32LE(16, optional + (is64 ? 108 : 92));
  const section = optional + optionalSize;
  bytes.write('.rdata', section); bytes.writeUInt32LE(0xe00, section + 8); bytes.writeUInt32LE(0x1000, section + 12); bytes.writeUInt32LE(0xe00, section + 16); bytes.writeUInt32LE(0x200, section + 20);
  let textOffset = 0x800;
  function table(names, index, offset, stride) {
    if (!names.length) return;
    const dir = optional + (is64 ? 112 : 96) + index * 8;
    bytes.writeUInt32LE(offset + 0xe00, dir); bytes.writeUInt32LE((names.length + 1) * stride, dir + 4);
    names.forEach((name, number) => {
      const at = offset + number * stride;
      if (index === 13) bytes.writeUInt32LE(legacyDelay ? 0 : 1, at);
      bytes.writeUInt32LE(textOffset + 0xe00 + (index === 13 && legacyDelay ? 0x400000 : 0), at + (index === 13 ? 4 : 12));
      bytes.write(name + '\0', textOffset); textOffset += name.length + 1;
    });
  }
  table(imports, 1, 0x200, 20); table(delayed, 13, 0x400, 32);
  return bytes;
}
function temp(t) {const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opentake-pe-')); t.after(() => fs.rmSync(root, {recursive: true, force: true})); return root;}
function put(root, file, input) {const target = path.join(root, file); fs.mkdirSync(path.dirname(target), {recursive: true}); fs.writeFileSync(target, input);}

for (const is64 of [false, true]) test(`${is64 ? 'PE32+' : 'PE32'} 普通、延迟和空导入表`, () => {
  const parsed = parsePeImports(pe({is64, imports: ['KERNEL32.dll', 'msvcp140.dll'], delayed: ['USER32.dll']}));
  assert.equal(parsed.format, is64 ? 'PE32+' : 'PE32');
  assert.deepEqual(parsed.imports, ['kernel32.dll', 'msvcp140.dll']);
  assert.deepEqual(parsed.delayImports, ['user32.dll']);
  assert.deepEqual(parsePeImports(pe({is64})).dependencies, []);
});
test('旧 PE32 延迟导入的 VA 转换', () => {
  assert.deepEqual(parsePeImports(pe({is64: false, delayed: ['msvcp140.dll'], legacyDelay: true})).delayImports, ['msvcp140.dll']);
});
test('损坏 PE、越界 RVA、截断表、未终止名称和保留位均失败', () => {
  assert.throws(() => parsePeImports(Buffer.alloc(64)), /MZ/);
  assert.throws(() => parsePeImports(pe().subarray(0, 300)), /截断/);
  const rva = pe({imports: ['kernel32.dll']}); rva.writeUInt32LE(0xfffffff0, 0x20c);
  assert.throws(() => parsePeImports(rva), /RVA/);
  const unterminated = pe({imports: ['kernel32.dll']}); unterminated.writeUInt32LE(20, 0x98 + 112 + 12);
  assert.throws(() => parsePeImports(unterminated), /终止项/);
  const badName = pe({imports: ['../evil.dll']}); assert.throws(() => parsePeImports(badName), /含路径/);
  const noNull = pe({imports: ['kernel32.dll']}); noNull.fill(65, 0x800); assert.throws(() => parsePeImports(noNull), /未终止/);
  const attributes = pe({delayed: ['kernel32.dll']}); attributes.writeUInt32LE(2, 0x400); assert.throws(() => parsePeImports(attributes), /保留位/);
});
test('保守系统白名单不能把 VC++、GPU 驱动或任意名字当作系统依赖', () => {
  for (const name of ['kernel32.dll', 'USER32.dll', 'ucrtbase.dll', 'api-ms-win-core-file-l1-2-0.dll']) assert.equal(isSystemDll(name), true, name);
  for (const name of ['msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_2.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'concrt140.dll', 'nvcuda.dll', 'cudart64_12.dll', 'vcomp140.dll', 'api-ms-win-anything.dll', '../kernel32.dll']) assert.equal(isSystemDll(name), false, name);
});
test('扫描四类 PE 文件，报告直接及延迟缺失，补齐可达 DLL 后通过', t => {
  const root = temp(t);
  put(root, 'python/python.exe', pe({imports: ['kernel32.dll', 'vcruntime140.dll']}));
  put(root, 'python/Lib/site-packages/onnx/capi/state.pyd', pe({imports: ['msvcp140.dll'], delayed: ['msvcp140_1.dll']}));
  put(root, 'python/Lib/site-packages/native.node', pe());
  let report = scanWindowsDependencies(root);
  assert.equal(report.fileCount, 3); assert.equal(report.missing.length, 3);
  assert.throws(() => assertWindowsDependencies(root), error => error.code === 'WINDOWS_DEPENDENCY_MISSING' && /state.pyd 缺少 msvcp140.dll/.test(error.message) && /延迟导入/.test(error.message));
  for (const name of ['vcruntime140.dll', 'msvcp140.dll', 'msvcp140_1.dll']) put(root, 'python/' + name, pe({imports: ['ucrtbase.dll']}));
  report = assertWindowsDependencies(root); assert.equal(report.ok, true); assert.equal(report.fileCount, 6);
});
test('另一套 Python 的同名 DLL 不会掩盖缺失；显式注册包内目录才可解析', t => {
  const root = temp(t);
  put(root, 'python/python.exe', pe());
  put(root, 'python/Lib/site-packages/numpy/core.pyd', pe({imports: ['openblas.dll']}));
  put(root, 'python/Lib/site-packages/numpy.libs/openblas.dll', pe());
  put(root, 'qwen/python.exe', pe()); put(root, 'qwen/openblas.dll', pe());
  put(root, 'app.exe', pe()); put(root, 'openblas.dll', pe());
  assert.equal(scanWindowsDependencies(root).missing.length, 1);
  const options = {loadGroups: [{root: 'python/Lib/site-packages/numpy', directories: ['python/Lib/site-packages/numpy.libs']}]};
  assert.equal(assertWindowsDependencies(root, options).ok, true);
  assert.throws(() => scanWindowsDependencies(root, {loadGroups: [{root: '.', directories: ['..']}]}), /包内/);
});
test('解析错误不能静默忽略，也拒绝符号链接', t => {
  const root = temp(t); put(root, 'broken.dll', Buffer.alloc(10));
  assert.equal(scanWindowsDependencies(root).errors.length, 1);
  assert.throws(() => assertWindowsDependencies(root), /broken.dll/);
  fs.symlinkSync(path.join(root, 'broken.dll'), path.join(root, 'linked.dll'));
  assert.throws(() => scanWindowsDependencies(root), /符号链接/);
});

test('已核对的 delvewheel 初始化只放行自身包，不能泄漏到邻居包', t => {
  const root = temp(t);
  put(root, 'python/python.exe', pe());
  put(root, 'python/Lib/site-packages/numpy/core.pyd', pe({imports: ['blas.dll']}));
  put(root, 'python/Lib/site-packages/numpy.libs/blas.dll', pe());
  assert.equal(windowsDependencyOptions(root).loadGroups.length, 0);
  put(root, 'python/Lib/site-packages/numpy/__init__.py', "libs_dir = os.path.join(os.path.dirname(__file__), os.pardir, 'numpy.libs')\nos.add_dll_directory(libs_dir)");
  assert.equal(assertWindowsDependencies(root, windowsDependencyOptions(root)).ok, true);
  put(root, 'python/Lib/site-packages/unrelated/core.pyd', pe({imports: ['blas.dll']}));
  assert.equal(scanWindowsDependencies(root, windowsDependencyOptions(root)).missing.length, 1);
});

test('同名但不同 CPU 架构的 DLL 不能满足依赖', t => {
  const root = temp(t);
  put(root, 'app.exe', pe({is64: false, imports: ['msvcp140.dll']}));
  put(root, 'msvcp140.dll', pe({is64: true}));
  assert.equal(scanWindowsDependencies(root).missing.length, 1);
  put(root, 'msvcp140.dll', pe({is64: false}));
  assert.equal(assertWindowsDependencies(root).ok, true);
});

test('Node 宿主映射仅限锁 SHA 的 .node 延迟导入，普通 libnode 仍缺失', t => {
  const root = temp(t), crypto = require('node:crypto');
  const native = pe({delayed: ['node.exe'], imports: ['libnode.dll']});
  put(root, 'modules/sharp.node', native); put(root, 'OpenTake Pro.exe', pe());
  const options = {nodeHosts: [{module: 'modules/sharp.node', executable: 'OpenTake Pro.exe', sha256: crypto.createHash('sha256').update(native).digest('hex')}]};
  const report = scanWindowsDependencies(root, options);
  assert.deepEqual(report.missing.map(row => row.dll), ['libnode.dll']);
  assert.equal(report.files.find(row => row.file.endsWith('.node')).resolved.find(row => row.dll === 'node.exe').kind, 'bundled-host');
  put(root, 'OpenTake Pro.exe', pe({is64: false}));
  assert.deepEqual(scanWindowsDependencies(root, options).missing.map(row => row.dll), ['libnode.dll', 'node.exe']);
  options.nodeHosts[0].sha256 = '0'.repeat(64); assert.throws(() => scanWindowsDependencies(root, options), /SHA/);
});
