const fs = require('fs');
const path = require('path');

const BG_MODELS = {
  u2netp: {
    id: 'u2netp',
    name: 'U2Net-Lite 轻量通用抠图模型',
    fileName: 'u2netp.onnx',
    approxSizeMB: 4.4,
    urls: [
      'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx'
    ]
  },
  modnet: {
    id: 'modnet',
    name: 'MODNet 轻量发丝人像抠图模型',
    fileName: 'modnet_q8.onnx',
    approxSizeMB: 6.3,
    urls: [
      'https://hf-mirror.com/Xenova/modnet/resolve/main/onnx/model_quantized.onnx',
      'https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx'
    ]
  },
  silueta: {
    id: 'silueta',
    name: 'Silueta 高精度通用抠图模型',
    fileName: 'silueta.onnx',
    approxSizeMB: 42.1,
    urls: [
      'https://github.com/danielgatis/rembg/releases/download/v0.0.0/silueta.onnx'
    ]
  }
};

const MODEL_ALIASES = {
  rmbg14: 'silueta'
};

function getDefaultModelsDir() {
  const { app } = require('electron');
  return path.join(app.getPath('userData'), 'models', 'bg-remover');
}

function applyMirrorPrefix(rawUrl, mirrorPrefix = '') {
  const prefix = String(mirrorPrefix || '').trim();
  if (!prefix) return rawUrl;
  const cleanPrefix = prefix.replace(/\/+$/, '');
  if (/hf-mirror\.com/i.test(cleanPrefix) && rawUrl.startsWith('https://huggingface.co/')) {
    return rawUrl.replace('https://huggingface.co/', 'https://hf-mirror.com/');
  }
  return `${cleanPrefix}/${rawUrl}`;
}

class BgModelManager {
  constructor(baseDir = null) {
    this._baseDir = baseDir ? path.resolve(baseDir) : null;
  }

  getBaseDir() {
    if (!this._baseDir) {
      this._baseDir = path.resolve(getDefaultModelsDir());
    }
    return this._baseDir;
  }

  getModelDef(modelId = 'u2netp') {
    const resolvedId = MODEL_ALIASES[modelId] || modelId;
    const def = BG_MODELS[resolvedId];
    if (!def) {
      throw new Error(`未知的抠图模型 ID: ${modelId}`);
    }
    return def;
  }

  resolveModelPath(modelId = 'u2netp') {
    const def = this.getModelDef(modelId);
    const baseDir = path.resolve(this.getBaseDir());
    const targetPath = path.resolve(baseDir, def.fileName);
    const expectedPrefix = baseDir + path.sep;
    if (!targetPath.startsWith(expectedPrefix)) {
      throw new Error('非法的模型存储路径');
    }
    return targetPath;
  }

  getModelStatus(modelId = null) {
    const ids = modelId ? [modelId] : Object.keys(BG_MODELS);
    const models = ids.map((id) => {
      const def = this.getModelDef(id);
      const filePath = this.resolveModelPath(id);
      const exists = fs.existsSync(filePath);
      const sizeBytes = exists ? fs.statSync(filePath).size : 0;
      return {
        id: def.id,
        name: def.name,
        fileName: def.fileName,
        approxSizeMB: def.approxSizeMB,
        downloaded: exists && sizeBytes > 1024 * 100,
        sizeBytes,
        filePath
      };
    });
    const active = models.find((m) => m.downloaded) || models[0];
    return {
      baseDir: this.getBaseDir(),
      hasAnyDownloaded: models.some((m) => m.downloaded),
      activeModelId: active?.downloaded ? active.id : null,
      models
    };
  }

  readModelBytes(modelId = 'u2netp') {
    const filePath = this.resolveModelPath(modelId);
    if (!fs.existsSync(filePath)) {
      throw new Error('本地抠图模型尚未下载');
    }
    return fs.readFileSync(filePath);
  }

  deleteModel(modelId = 'u2netp') {
    const filePath = this.resolveModelPath(modelId);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  }

  async downloadModel({ modelId = 'u2netp', mirrorPrefix = '', onProgress = null } = {}) {
    const def = this.getModelDef(modelId);
    const destPath = this.resolveModelPath(modelId);
    const tmpPath = `${destPath}.tmp`;
    fs.mkdirSync(this.getBaseDir(), { recursive: true });

    const candidates = [];
    if (mirrorPrefix) {
      candidates.push(applyMirrorPrefix(def.urls[0], mirrorPrefix));
    }
    for (const u of def.urls) {
      if (!candidates.includes(u)) candidates.push(u);
    }

    const errors = [];
    for (const url of candidates) {
      try {
        const res = await fetch(url, {
          redirect: 'follow',
          headers: {
            'User-Agent': 'TapMate-Desktop'
          }
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }
        const totalBytes = Number(res.headers.get('content-length') || 0);
        const reader = res.body.getReader();
        const writeStream = fs.createWriteStream(tmpPath);
        let receivedBytes = 0;

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            receivedBytes += value.byteLength;
            await new Promise((resolve, reject) => {
              writeStream.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
            });
            if (typeof onProgress === 'function') {
              onProgress({
                modelId: def.id,
                receivedBytes,
                totalBytes,
                percent: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0
              });
            }
          }
          await new Promise((resolve) => writeStream.end(resolve));
        } catch (streamErr) {
          writeStream.destroy();
          throw streamErr;
        }

        const stat = fs.statSync(tmpPath);
        if (stat.size < 1024 * 100) {
          throw new Error('下载的文件体积异常过小');
        }
        if (fs.existsSync(destPath)) {
          fs.unlinkSync(destPath);
        }
        fs.renameSync(tmpPath, destPath);
        return this.getModelStatus(def.id);
      } catch (err) {
        errors.push(`${url} -> ${err?.message || '未知错误'}`);
        if (fs.existsSync(tmpPath)) {
          try {
            fs.unlinkSync(tmpPath);
          } catch {
            // ignore
          }
        }
      }
    }

    throw new Error(`抠图模型下载失败 (${errors.join('；') || '网络不可用'})`);
  }
}

module.exports = {
  BG_MODELS,
  BgModelManager,
  applyMirrorPrefix
};
