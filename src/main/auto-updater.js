const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_REPO = 'Riam-jimmy/TapMate';

function parseSemver(version) {
  const cleaned = String(version || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => parseInt(n, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0
  ];
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function normalizeMirrorPrefix(mirrorPrefix = '') {
  const raw = String(mirrorPrefix || '').trim();
  if (!raw) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('下载加速前缀必须是合法的 https:// 网址');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('下载加速前缀仅支持 https:// 协议');
  }
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function buildDownloadUrl(rawUrl, mirrorPrefix = '') {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('无效的更新包下载地址');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('更新包下载地址仅支持 https:// 协议');
  }
  const normalizedMirror = normalizeMirrorPrefix(mirrorPrefix);
  return normalizedMirror ? `${normalizedMirror}${parsed.toString()}` : parsed.toString();
}

function selectReleaseAsset(assets = [], { isPortable = false } = {}) {
  const list = Array.isArray(assets) ? assets : [];
  const exes = list.filter((a) => {
    const name = String(a?.name || '').toLowerCase();
    return name.endsWith('.exe') && !name.includes('__uninstaller');
  });
  if (exes.length === 0) return null;

  if (isPortable) {
    return exes.find((a) => String(a.name).toLowerCase().includes('portable'))
      || exes[0];
  }
  return exes.find((a) => String(a.name).toLowerCase().includes('setup'))
    || exes.find((a) => !String(a.name).toLowerCase().includes('portable'))
    || exes[0];
}

class AppUpdater {
  constructor({
    currentVersion = '1.0.0',
    repo = DEFAULT_REPO,
    isPortable = false,
    fetchImpl = globalThis.fetch
  } = {}) {
    this.currentVersion = String(currentVersion || '1.0.0').replace(/^v/i, '');
    this.repo = repo;
    this.isPortable = Boolean(isPortable);
    this.fetchImpl = fetchImpl;
  }

  async checkForUpdates({ mirrorPrefix = '' } = {}) {
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('当前环境缺少 fetch 网络能力');
    }
    const apiUrl = `https://api.github.com/repos/${this.repo}/releases/latest`;
    const res = await this.fetchImpl(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `TapMate/${this.currentVersion}`
      }
    });
    if (!res.ok) {
      throw new Error(`检查更新失败 (HTTP ${res.status})`);
    }
    const release = await res.json();
    const latestVersion = String(release.tag_name || release.name || '').replace(/^v/i, '').trim() || this.currentVersion;
    const hasUpdate = compareSemver(latestVersion, this.currentVersion) > 0;
    const asset = selectReleaseAsset(release.assets, { isPortable: this.isPortable });
    const downloadUrl = asset?.browser_download_url
      ? buildDownloadUrl(asset.browser_download_url, mirrorPrefix)
      : null;

    return {
      currentVersion: this.currentVersion,
      latestVersion,
      hasUpdate,
      releaseName: release.name || `v${latestVersion}`,
      releaseNotes: String(release.body || '').trim(),
      htmlUrl: release.html_url || `https://github.com/${this.repo}/releases`,
      publishedAt: release.published_at || '',
      asset: asset
        ? {
            name: asset.name,
            size: Number(asset.size || 0),
            browser_download_url: asset.browser_download_url,
            downloadUrl
          }
        : null
    };
  }

  async downloadUpdate({
    asset,
    mirrorPrefix = '',
    destDir,
    onProgress = null,
    minBytes = 512 * 1024
  } = {}) {
    if (!asset?.browser_download_url) {
      throw new Error('该版本未找到可下载的 Windows 更新包 (.exe)');
    }
    if (!destDir) {
      throw new Error('缺少更新包下载保存目录');
    }

    const safeName = path.basename(String(asset.name || 'TapMate-Update.exe')).replace(/[^a-zA-Z0-9._-]/g, '_');
    const url = buildDownloadUrl(asset.browser_download_url, mirrorPrefix);
    fs.mkdirSync(destDir, { recursive: true });
    const destPath = path.join(destDir, safeName);
    const partPath = `${destPath}.part`;

    const res = await this.fetchImpl(url, {
      headers: { 'User-Agent': `TapMate/${this.currentVersion}` }
    });
    if (!res.ok) {
      throw new Error(`下载更新失败 (HTTP ${res.status})`);
    }

    const totalHeader = Number(res.headers?.get?.('content-length') || asset.size || 0);
    let transferred = 0;

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const ws = fs.createWriteStream(partPath);
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          transferred += chunk.length;
          ws.write(chunk);
          if (typeof onProgress === 'function') {
            const total = totalHeader || transferred;
            const percent = total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
            onProgress({ percent, transferred, total });
          }
        }
        await new Promise((resolve, reject) => {
          ws.on('finish', resolve);
          ws.on('error', reject);
          ws.end();
        });
      } catch (err) {
        ws.destroy();
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        throw err;
      }
    } else {
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      transferred = buf.length;
      fs.writeFileSync(partPath, buf);
      if (typeof onProgress === 'function') {
        onProgress({ percent: 100, transferred, total: transferred });
      }
    }

    if (transferred < minBytes) {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      throw new Error(`下载文件过小 (${transferred} 字节)，可能被网络拦截或加速镜像异常`);
    }

    const fd = fs.openSync(partPath, 'r');
    const magic = Buffer.alloc(2);
    try {
      fs.readSync(fd, magic, 0, 2, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (magic[0] !== 0x4d || magic[1] !== 0x5a) {
      fs.unlinkSync(partPath);
      throw new Error('下载文件不是有效的 Windows 可执行文件 (缺少 PE 文件头)');
    }

    if (fs.existsSync(destPath)) {
      fs.unlinkSync(destPath);
    }
    fs.renameSync(partPath, destPath);
    return {
      filePath: destPath,
      fileName: safeName,
      bytes: transferred
    };
  }

  installUpdate({ filePath, isPortable = this.isPortable, onBeforeQuit = null } = {}) {
    if (!filePath || !fs.existsSync(filePath) || !String(filePath).toLowerCase().endsWith('.exe')) {
      throw new Error('更新安装包不存在或格式无效');
    }
    if (isPortable) {
      const { shell } = require('electron');
      shell.showItemInFolder(filePath);
      return { mode: 'portable', filePath };
    }
    const child = spawn(filePath, [], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    if (typeof onBeforeQuit === 'function') {
      onBeforeQuit();
    }
    return { mode: 'installer', filePath };
  }
}

module.exports = {
  DEFAULT_REPO,
  parseSemver,
  compareSemver,
  normalizeMirrorPrefix,
  buildDownloadUrl,
  selectReleaseAsset,
  AppUpdater
};
