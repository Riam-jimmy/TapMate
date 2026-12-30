const fs = require('fs');
const path = require('path');
const { normalizeRigData } = require('../shared/rig2d-engine');
const { normalizeFrameData, MAX_SEQ_FRAMES, VIDEO_CLIP_KEYS, MAX_CLIP_FRAMES } = require('../shared/frame-animator');
const { normalizeSmoothData } = require('../shared/sleeve-arm-renderer');

const SAFE_ID_RE = /^[a-z0-9_-]{1,40}$/;
const SAFE_FILE_RE = /^[a-zA-Z0-9_-]{1,64}\.png$/;
const BUILTIN_IDS = new Set(['whale', 'starlight', 'gemini']);

function getDefaultBaseDir() {
  const { app } = require('electron');
  return path.join(app.getPath('userData'), 'custom-characters');
}

function decodeDataUrlToPngBuffer(dataUrlOrBase64) {
  if (typeof dataUrlOrBase64 !== 'string' || !dataUrlOrBase64.trim()) {
    throw new Error('图像数据为空');
  }
  const trimmed = dataUrlOrBase64.trim();
  const match = /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  const b64 = match ? match[1].replace(/\s+/g, '') : trimmed.replace(/\s+/g, '');
  const buf = Buffer.from(b64, 'base64');
  if (!buf || buf.length < 16) {
    throw new Error('无效的图片编码数据');
  }
  return buf;
}

class CharacterStore {
  constructor(baseDir = null) {
    this._customBaseDir = baseDir ? path.resolve(baseDir) : null;
  }

  getBaseDir() {
    if (!this._customBaseDir) {
      this._customBaseDir = path.resolve(getDefaultBaseDir());
    }
    return this._customBaseDir;
  }

  getManifestPath() {
    return path.join(this.getBaseDir(), 'manifest.json');
  }

  _ensureDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
  }

  _readManifestRaw() {
    const manifestPath = this.getManifestPath();
    if (!fs.existsSync(manifestPath)) {
      return { version: 1, characters: [] };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      if (parsed && Array.isArray(parsed.characters)) {
        return { version: 1, characters: parsed.characters };
      }
    } catch {
      // 损坏的 manifest 自动回退空列表
    }
    return { version: 1, characters: [] };
  }

  _writeManifestRaw(manifest) {
    this._ensureDir(this.getBaseDir());
    fs.writeFileSync(this.getManifestPath(), JSON.stringify(manifest, null, 2), 'utf-8');
  }

  validateId(id) {
    if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
      throw new Error('角色 ID 仅允许小写字母、数字、连字符和下划线，长度 1-40 位');
    }
    if (BUILTIN_IDS.has(id)) {
      throw new Error('不能覆盖内置角色 ID');
    }
    return id;
  }

  resolveCustomAssetPath(charId, filename) {
    if (typeof charId !== 'string' || !SAFE_ID_RE.test(charId)) {
      return null;
    }
    if (typeof filename !== 'string' || !SAFE_FILE_RE.test(filename)) {
      return null;
    }
    const baseDir = path.resolve(this.getBaseDir());
    const targetPath = path.resolve(baseDir, charId, filename);
    const expectedPrefix = baseDir + path.sep;
    if (!targetPath.startsWith(expectedPrefix)) {
      return null;
    }
    return targetPath;
  }

  listCustomCharacters() {
    const manifest = this._readManifestRaw();
    return manifest.characters.map((entry) => {
      const stamp = entry.updatedAt || 1;
      const assets = {};
      for (const [assetKey, fileName] of Object.entries(entry.files || {})) {
        const resolved = this.resolveCustomAssetPath(entry.id, fileName);
        if (resolved && fs.existsSync(resolved)) {
          assets[assetKey] = `tapmate-custom://${entry.id}/${fileName}?v=${stamp}`;
        }
      }
      return {
        id: entry.id,
        name: entry.name || entry.id,
        greeting: entry.greeting || '你好呀，今天也要一起加油！',
        farewell: entry.farewell || '先休息一下咯~',
        builtin: false,
        createdAt: entry.createdAt || stamp,
        updatedAt: stamp,
        theme: entry.theme || {},
        renderMode: entry.renderMode === 'rig2d'
          ? 'rig2d'
          : (entry.renderMode === 'frames' ? 'frames' : (entry.renderMode === 'smooth' ? 'smooth' : 'sprites')),
        ...(entry.rigData ? { rigData: entry.rigData } : {}),
        ...(entry.frameData ? { frameData: entry.frameData } : {}),
        ...(entry.smoothData ? { smoothData: entry.smoothData } : {}),
        anchors: entry.anchors || undefined,
        assets
      };
    });
  }

  readCharacterAssetDataUrls(id) {
    const validId = this.validateId(id);
    const manifest = this._readManifestRaw();
    const entry = manifest.characters.find((c) => c.id === validId);
    if (!entry) {
      throw new Error(`找不到自定义角色: ${validId}`);
    }
    const result = {};
    for (const [assetKey, fileName] of Object.entries(entry.files || {})) {
      const resolved = this.resolveCustomAssetPath(validId, fileName);
      if (resolved && fs.existsSync(resolved)) {
        const b64 = fs.readFileSync(resolved).toString('base64');
        result[assetKey] = `data:image/png;base64,${b64}`;
      }
    }
    return {
      character: this.listCustomCharacters().find((c) => c.id === validId),
      dataUrls: result
    };
  }

  saveCustomCharacter(payload = {}) {
    const rawId = (payload.id || `custom_${Date.now().toString(36)}`).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const id = this.validateId(rawId);
    const name = String(payload.name || '我的桌宠').trim().slice(0, 24) || '我的桌宠';
    const greeting = String(payload.greeting || '咕噜~ 新伙伴来报到啦！').trim().slice(0, 60);
    const farewell = String(payload.farewell || '下班去喝奶茶咯~').trim().slice(0, 60);
    const renderMode = payload.renderMode === 'rig2d'
      ? 'rig2d'
      : (payload.renderMode === 'frames' ? 'frames' : (payload.renderMode === 'smooth' ? 'smooth' : 'sprites'));
    const images = { ...(payload.images || {}) };

    if (renderMode === 'rig2d') {
      if (!images.rigSource && !images.rigTorso && !images.neutral) {
        throw new Error('2D 骨骼角色必须提供原图或躯干图层 (rigSource 或 rigTorso)');
      }
      if (!images.neutral) {
        images.neutral = images.rigSource || images.rigTorso;
      }
    } else if (renderMode === 'frames') {
      if (!images.frameIdle && !images.seq0 && !images.idle_0 && !images.neutral) {
        throw new Error('2D 帧动画角色必须提供至少 1 张起始帧 (idle_0、frameIdle 或 seq0)');
      }
      if (!images.frameIdle && (images.idle_0 || images.seq0)) {
        images.frameIdle = images.idle_0 || images.seq0;
      }
      if (!images.neutral) {
        images.neutral = images.frameIdle || images.idle_0 || images.seq0;
      }
    } else if (renderMode === 'smooth') {
      if (!images.neutralArmless && !images.neutral) {
        throw new Error('60fps 丝滑模式必须提供半身正面底图 (neutralArmless 或 neutral)');
      }
      if (!images.neutral) {
        images.neutral = images.neutralArmless;
      }
      if (!images.neutralArmless) {
        images.neutralArmless = images.neutral;
      }
    } else {
      if (!images.neutral && !images.neutralArmless) {
        throw new Error('自定义角色必须提供基础坐姿立绘 (neutral 或 neutralArmless)');
      }
      if (!images.neutral && images.neutralArmless) {
        images.neutral = images.neutralArmless;
      }
    }

    const charDir = path.resolve(this.getBaseDir(), id);
    const expectedPrefix = path.resolve(this.getBaseDir()) + path.sep;
    if (!charDir.startsWith(expectedPrefix)) {
      throw new Error('非法角色存储路径');
    }
    this._ensureDir(charDir);

    const allowedKeys = [
      'neutral',
      'blink',
      'yawn',
      'daze',
      'neutralArmless',
      'blinkArmless',
      'yawnArmless',
      'dazeArmless',
      'stretch',
      'stretch1',
      'stretch3',
      'wave',
      'lifted',
      'wallPeek',
      'handType',
      'handMouse',
      'armMouseIdle',
      'armMouseClick',
      'armTypeHover',
      'armTypeTap',
      'accessory',
      'rigSource',
      'rigTorso',
      'rigLeftArm',
      'rigRightArm',
      'rigArmMask',
      'frameIdle',
      'frameTapLeft',
      'frameTapRight',
      'frameTapBoth',
      'frameBlink',
      'frameYawn',
      'frameStretch',
      'frameLifted',
      ...Array.from({ length: MAX_SEQ_FRAMES }, (_, idx) => `seq${idx}`),
      ...VIDEO_CLIP_KEYS.flatMap((clipKey) => Array.from({ length: MAX_CLIP_FRAMES }, (_, idx) => `${clipKey}_${idx}`))
    ];

    const files = {};
    for (const key of allowedKeys) {
      if (!images[key]) continue;
      const safeFile = `${key}.png`;
      const outPath = this.resolveCustomAssetPath(id, safeFile);
      if (!outPath) continue;
      const buf = decodeDataUrlToPngBuffer(images[key]);
      fs.writeFileSync(outPath, buf);
      files[key] = safeFile;
    }

    const now = Date.now();
    const manifest = this._readManifestRaw();
    const existingIdx = manifest.characters.findIndex((c) => c.id === id);
    const sanitizedAnchors = sanitizeCustomAnchors(payload.anchors);
    const sanitizedRigData = renderMode === 'rig2d' ? normalizeRigData(payload.rigData || {}) : null;
    const sanitizedFrameData = renderMode === 'frames' ? normalizeFrameData(payload.frameData || {}) : null;
    const sanitizedSmoothData = renderMode === 'smooth' ? normalizeSmoothData(payload.smoothData || {}) : null;
    const record = {
      id,
      name,
      greeting,
      farewell,
      createdAt: existingIdx >= 0 ? (manifest.characters[existingIdx].createdAt || now) : now,
      updatedAt: now,
      theme: payload.theme || {},
      renderMode,
      ...(sanitizedRigData ? { rigData: sanitizedRigData } : {}),
      ...(sanitizedFrameData ? { frameData: sanitizedFrameData } : {}),
      ...(sanitizedSmoothData ? { smoothData: sanitizedSmoothData } : {}),
      ...(sanitizedAnchors ? { anchors: sanitizedAnchors } : {}),
      files
    };

    if (existingIdx >= 0) {
      manifest.characters[existingIdx] = record;
    } else {
      manifest.characters.push(record);
    }
    this._writeManifestRaw(manifest);

    return this.listCustomCharacters().find((c) => c.id === id);
  }

  deleteCustomCharacter(id) {
    this.validateId(id);
    const manifest = this._readManifestRaw();
    const nextChars = manifest.characters.filter((c) => c.id !== id);
    if (nextChars.length === manifest.characters.length) {
      return false;
    }
    manifest.characters = nextChars;
    this._writeManifestRaw(manifest);

    const charDir = path.resolve(this.getBaseDir(), id);
    const expectedPrefix = path.resolve(this.getBaseDir()) + path.sep;
    if (charDir.startsWith(expectedPrefix) && fs.existsSync(charDir)) {
      fs.rmSync(charDir, { recursive: true, force: true });
    }
    return true;
  }
}

function clampNumber(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function sanitizeArmAnchor(src) {
  if (!src || typeof src !== 'object') return null;
  const out = {};
  for (const field of ['pivotX', 'pivotY', 'destX', 'destY', 'scale', 'baseRotDeg', 'clickRotDeg']) {
    if (typeof src[field] === 'number' && Number.isFinite(src[field])) {
      out[field] = src[field];
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeCustomAnchors(anchors) {
  if (!anchors || typeof anchors !== 'object') return null;
  const out = {};

  if (typeof anchors.bodyBottomY === 'number' && Number.isFinite(anchors.bodyBottomY)) {
    out.bodyBottomY = clampNumber(anchors.bodyBottomY, 180, 520);
  }
  if (typeof anchors.bodyWidth === 'number' && Number.isFinite(anchors.bodyWidth)) {
    out.bodyWidth = clampNumber(anchors.bodyWidth, 140, 420);
  }
  if (typeof anchors.bodyHeight === 'number' && Number.isFinite(anchors.bodyHeight)) {
    out.bodyHeight = clampNumber(anchors.bodyHeight, 140, 420);
  }

  const full = anchors.fullArms;
  if (full && typeof full === 'object') {
    const cleanFull = {};
    for (const part of ['mouse', 'typeHover', 'typeTap']) {
      const cleanPart = sanitizeArmAnchor(full[part]);
      if (cleanPart) cleanFull[part] = cleanPart;
    }
    if (Object.keys(cleanFull).length > 0) {
      out.fullArms = cleanFull;
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}

module.exports = {
  CharacterStore
};
