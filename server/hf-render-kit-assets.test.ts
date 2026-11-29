import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kitAssetFile } from './general/hf-render.ts';

// 2026-11-28：用 /_kit/three 引 three.js 的片子在编辑页能放、导出却报「画面资源加载失败」。
test('导出渲染器能找到 kit 的离线库（three、three-post），只认 /_kit/ /_fonts/ /_icons/，不越出目录', async () => {
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-kit-assets-'));
 try {
  const three = await kitAssetFile('/_kit/three/build/three.module.js', work);
  assert.ok(three && three.endsWith(path.join('three', 'build', 'three.module.js')));
  const post = await kitAssetFile('/_kit/web/three-post.js', work);
  assert.ok(post && post.endsWith(path.join('kit', 'web', 'three-post.js')));
  assert.equal(await kitAssetFile('/assets/app.js', work), undefined);
  const escape = await kitAssetFile('/_kit/three/../../../package.json', work); // 「..」被收在库目录里，出不去
  assert.ok(!escape || escape.includes(path.join('node_modules', 'three') + path.sep));
  assert.equal(await kitAssetFile('/_kit/not-a-library/x.js', work), undefined);
 } finally { fs.rmSync(work, { recursive: true, force: true }); }
});
