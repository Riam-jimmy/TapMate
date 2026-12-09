import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parseVisionRigResponse,
  resolveVisionModel
} = require('../src/main/rig-vision.js');
const {
  BgModelManager,
  applyMirrorPrefix
} = require('../src/main/bg-remover.js');

test('parseVisionRigResponse 兼容 Markdown 围栏、别名字段并自动插值补全缺失关节', () => {
  const raw = `
  \`\`\`json
  {
    "headTop": { "x": 0.5, "y": 0.06 },
    "left_eye": { "x": 0.42, "y": 0.28 },
    "right_eye": { "x": 0.58, "y": 0.28 },
    "mouth": { "x": 0.5, "y": 0.38 },
    "neck": { "x": 0.5, "y": 0.47 },
    "hip": { "x": 0.5, "y": 0.90 },
    "leftArmShoulder": { "x": 0.3, "y": 0.54 },
    "leftArmWrist": { "x": 0.22, "y": 0.84 },
    "armsSeparated": false,
    "armWidthRatio": 0.16,
    "palette": { "sleeveMain": "#aa88ff" }
  }
  \`\`\`
  `;

  const parsed = parseVisionRigResponse(raw);
  assert.equal(parsed.armsSeparated, false);
  assert.equal(parsed.recommendedArmMode, 'procedural');
  assert.equal(parsed.rigData.armMode, 'procedural');
  // 缺失 headCenter 与 chest 由眼睛及颈腰中点自动插值
  assert.ok(Math.abs(parsed.rigData.joints.headCenter.x - 0.5) < 0.001);
  assert.ok(Math.abs(parsed.rigData.joints.chest.y - 0.685) < 0.001);
  assert.equal(parsed.rigData.palette.sleeveMain, '#AA88FF');
});

test('resolveVisionModel 智能跳过纯文生图模型名或优先尊重自定义 visionModel', () => {
  assert.equal(resolveVisionModel('gemini', { model: 'gemini-2.5-flash-image' }), 'gemini-2.5-flash');
  assert.equal(resolveVisionModel('openai', { model: 'gpt-image-1' }), 'gpt-4o-mini');
  assert.equal(
    resolveVisionModel('openai', { model: 'gpt-image-1', visionModel: 'gpt-4.1-mini' }),
    'gpt-4.1-mini'
  );
  assert.equal(resolveVisionModel('gemini', { model: 'gemini-2.5-pro' }), 'gemini-2.5-pro');
});

test('BgModelManager 路径安全检查、状态查询与缓存删除正常工作', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-bg-'));
  try {
    const mgr = new BgModelManager(tmpDir);
    const initial = mgr.getModelStatus();
    assert.equal(initial.hasAnyDownloaded, false);
    assert.equal(initial.activeModelId, null);

    // 写入模拟合法模型文件（>100KB）
    const p = mgr.resolveModelPath('u2netp');
    fs.writeFileSync(p, Buffer.alloc(150 * 1024, 1));
    const afterWrite = mgr.getModelStatus();
    assert.equal(afterWrite.hasAnyDownloaded, true);
    assert.equal(afterWrite.activeModelId, 'u2netp');

    const bytes = mgr.readModelBytes('u2netp');
    assert.equal(bytes.length, 150 * 1024);

    assert.equal(mgr.deleteModel('u2netp'), true);
    assert.equal(mgr.getModelStatus().hasAnyDownloaded, false);

    assert.throws(() => mgr.getModelDef('../evil'), /未知的抠图模型/);
    assert.equal(mgr.getModelDef('modnet').fileName, 'modnet_q8.onnx');
    assert.equal(mgr.getModelDef('silueta').fileName, 'silueta.onnx');
    assert.equal(mgr.getModelDef('rmbg14').id, 'silueta');
    assert.equal(
      applyMirrorPrefix('https://huggingface.co/a/b.onnx', 'https://hf-mirror.com'),
      'https://hf-mirror.com/a/b.onnx'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
