import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  compareSemver,
  normalizeMirrorPrefix,
  buildDownloadUrl,
  selectReleaseAsset,
  AppUpdater
} = require('../src/main/auto-updater.js');

test('compareSemver 正确比较语义化版本号与 v 前缀', () => {
  assert.equal(compareSemver('v1.2.0', '1.1.9'), 1);
  assert.equal(compareSemver('1.0.0', 'v1.0.0'), 0);
  assert.equal(compareSemver('1.0.1', '1.1.0'), -1);
  assert.equal(compareSemver('2.0.0-beta.1', '1.9.9'), 1);
});

test('selectReleaseAsset 正确区分安装版与便携版资产并排除卸载器', () => {
  const assets = [
    { name: 'TapMate-Setup-1.1.0.__uninstaller.exe', browser_download_url: 'https://example.com/uninst.exe' },
    { name: 'TapMate-Setup-1.1.0.exe', browser_download_url: 'https://example.com/setup.exe' },
    { name: 'TapMate-1.1.0-portable.exe', browser_download_url: 'https://example.com/portable.exe' }
  ];

  assert.equal(selectReleaseAsset(assets, { isPortable: false })?.name, 'TapMate-Setup-1.1.0.exe');
  assert.equal(selectReleaseAsset(assets, { isPortable: true })?.name, 'TapMate-1.1.0-portable.exe');
  assert.equal(selectReleaseAsset([], { isPortable: false }), null);
});

test('buildDownloadUrl 校验 https 协议并正确拼接可选国内加速前缀', () => {
  const raw = 'https://github.com/Riam-jimmy/TapMate/releases/download/v1.1.0/TapMate-Setup-1.1.0.exe';
  assert.equal(buildDownloadUrl(raw, ''), raw);
  assert.equal(normalizeMirrorPrefix('https://ghproxy.net'), 'https://ghproxy.net/');
  assert.equal(buildDownloadUrl(raw, 'https://ghproxy.net'), `https://ghproxy.net/${raw}`);
  assert.throws(() => buildDownloadUrl('http://insecure.example.com/a.exe', ''));
  assert.throws(() => normalizeMirrorPrefix('http://bad.mirror.com'));
});

test('AppUpdater 可检查新版本、流式下载校验 PE 头并报告进度', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-upd-'));
  try {
    const fakePe = Buffer.alloc(1024, 0x90);
    fakePe[0] = 0x4d; // 'M'
    fakePe[1] = 0x5a; // 'Z'

    const mockFetch = async (url) => {
      if (url.includes('api.github.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            tag_name: 'v1.2.0',
            name: 'TapMate v1.2.0',
            body: '- 工坊升级\n- 新增更新器',
            html_url: 'https://github.com/Riam-jimmy/TapMate/releases/tag/v1.2.0',
            published_at: '2026-12-06T12:00:00Z',
            assets: [
              {
                name: 'TapMate-Setup-1.2.0.exe',
                size: fakePe.length,
                browser_download_url: 'https://github.com/Riam-jimmy/TapMate/releases/download/v1.2.0/TapMate-Setup-1.2.0.exe'
              }
            ]
          })
        };
      }
      const chunks = [fakePe.subarray(0, 512), fakePe.subarray(512)];
      let idx = 0;
      return {
        ok: true,
        status: 200,
        headers: { get: () => String(fakePe.length) },
        body: {
          getReader: () => ({
            read: async () => (idx < chunks.length ? { done: false, value: chunks[idx++] } : { done: true })
          })
        }
      };
    };

    const updater = new AppUpdater({
      currentVersion: '1.0.0',
      isPortable: false,
      fetchImpl: mockFetch
    });

    const check = await updater.checkForUpdates({ mirrorPrefix: 'https://ghproxy.net/' });
    assert.equal(check.hasUpdate, true);
    assert.equal(check.latestVersion, '1.2.0');
    assert.equal(check.asset.name, 'TapMate-Setup-1.2.0.exe');
    assert.ok(check.asset.downloadUrl.startsWith('https://ghproxy.net/https://github.com/'));

    const progresses = [];
    const dl = await updater.downloadUpdate({
      asset: check.asset,
      mirrorPrefix: 'https://ghproxy.net/',
      destDir: tmpDir,
      minBytes: 512,
      onProgress: (p) => progresses.push(p.percent)
    });

    assert.equal(dl.fileName, 'TapMate-Setup-1.2.0.exe');
    assert.equal(fs.existsSync(dl.filePath), true);
    assert.deepEqual(progresses, [50, 100]);

    // 校验拦截非 PE 伪造文件
    const badFetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => '1024' },
      arrayBuffer: async () => Buffer.alloc(1024, 0x3c) // '<<<' html
    });
    const badUpdater = new AppUpdater({ currentVersion: '1.0.0', fetchImpl: badFetch });
    await assert.rejects(
      () => badUpdater.downloadUpdate({ asset: check.asset, destDir: tmpDir, minBytes: 512 }),
      /缺少 PE 文件头/
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
