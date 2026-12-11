import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Rig2DEngine = require('../src/shared/rig2d-engine.js');

const {
  JOINT_KEYS,
  normalizeRigData,
  extractForegroundBBox,
  buildHeuristicRigFromBBox,
  samplePaletteFromImageData,
  smartRemoveBackground,
  generateAutoArmMask,
  segmentCharacterLayers,
  solveTwoBoneIK,
  buildGridMesh,
  deformTorsoMesh,
  deformArmMesh,
  computeRigPose,
  validateUploadedImageLocal,
  snapRigJointsToForeground,
  createImageData
} = Rig2DEngine;

function fillRect(img, x0, y0, x1, y1, r, g, b, a = 255) {
  const { width, height, data } = img;
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) {
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
}

test('normalizeRigData 完整校验 14 关节点并安全钳位异常数值', () => {
  const rig = normalizeRigData({
    armMode: 'procedural',
    bodyOffsetY: 999,
    bodyScale: 0.1,
    armWidthRatio: 2.0,
    joints: {
      headTop: { x: 1.5, y: -0.5 },
      leftEye: { x: 0.65, y: 0.3 },
      rightEye: { x: 0.35, y: 0.3 }
    },
    palette: {
      sleeveMain: '#ff5599',
      bowColor: 'bad-hex'
    }
  });

  assert.equal(JOINT_KEYS.length, 14);
  for (const key of JOINT_KEYS) {
    assert.ok(rig.joints[key].x >= 0.01 && rig.joints[key].x <= 0.99);
    assert.ok(rig.joints[key].y >= 0.01 && rig.joints[key].y <= 0.99);
  }
  assert.equal(rig.armMode, 'procedural');
  assert.equal(rig.bodyOffsetY, 80);
  assert.equal(rig.bodyScale, 0.65);
  assert.equal(rig.armWidthRatio, 0.24);
  // 反转的左右眼自动纠偏
  assert.ok(rig.joints.leftEye.x < rig.joints.rightEye.x);
  assert.equal(rig.palette.sleeveMain, '#FF5599');
  assert.equal(rig.palette.bowColor, '#F472B6');
});

test('smartRemoveBackground 外围泛洪去背且保护轮廓内部同色服装/眼白', () => {
  const w = 40;
  const h = 40;
  const img = createImageData(w, h);
  // 白底背景
  fillRect(img, 0, 0, w - 1, h - 1, 255, 255, 255, 255);
  // 深色描边盒子 [10..29, 10..29] + 内部纯白衣领 [13..26, 13..26]
  fillRect(img, 10, 10, 29, 29, 30, 35, 60, 255);
  fillRect(img, 13, 13, 26, 26, 255, 255, 255, 255);

  const cleaned = smartRemoveBackground(img, { tolerance: 40 });
  // 外角背景透明
  assert.equal(cleaned.data[(2 * w + 2) * 4 + 3], 0);
  // 被描边围住的内部白衣领严格保留不透明
  assert.equal(cleaned.data[(20 * w + 20) * 4 + 3], 255);
  // 深色描边保留不透明
  assert.ok(cleaned.data[(11 * w + 20) * 4 + 3] > 200);
});

test('smartRemoveBackground 对已带透明底 PNG 直接跳过不误伤', () => {
  const w = 32;
  const h = 32;
  const img = createImageData(w, h);
  fillRect(img, 8, 8, 23, 23, 250, 250, 250, 255);

  const res = smartRemoveBackground(img);
  assert.equal(res.data[(0 * w + 0) * 4 + 3], 0);
  assert.equal(res.data[(16 * w + 16) * 4 + 3], 255);
});

test('extractForegroundBBox、buildHeuristicRigFromBBox 与 samplePaletteFromImageData 联动正确', () => {
  const w = 100;
  const h = 100;
  const img = createImageData(w, h);
  // 绘制躯干袖色 (120, 160, 240) 与脸部肤色
  fillRect(img, 20, 10, 79, 94, 120, 160, 240, 255);
  fillRect(img, 35, 20, 65, 45, 255, 224, 210, 255);

  const bbox = extractForegroundBBox(img);
  assert.equal(bbox.minX, 20);
  assert.equal(bbox.maxX, 79);
  assert.equal(bbox.width, 60);
  assert.equal(bbox.height, 85);

  const rig = buildHeuristicRigFromBBox(bbox, w, h);
  assert.ok(rig.joints.headTop.y < rig.joints.neck.y);
  assert.ok(rig.joints.neck.y < rig.joints.hip.y);
  assert.ok(rig.joints.leftArmShoulder.x < rig.joints.rightArmShoulder.x);

  const palette = samplePaletteFromImageData(img, rig);
  assert.match(palette.sleeveMain, /^#[0-9A-F]{6}$/);
  assert.match(palette.skin, /^#[0-9A-F]{6}$/);
});

test('generateAutoArmMask 与 segmentCharacterLayers 准确拆分左右臂并修补躯干交界空洞', () => {
  const w = 100;
  const h = 100;
  const img = createImageData(w, h);
  // 中心躯干 + 头
  fillRect(img, 36, 12, 64, 92, 90, 130, 210, 255);
  // 画面左臂与右臂像素（向外伸展）
  fillRect(img, 14, 52, 37, 86, 80, 120, 200, 255);
  fillRect(img, 63, 52, 86, 86, 80, 120, 200, 255);

  const rig = normalizeRigData({
    armWidthRatio: 0.14,
    joints: {
      headTop: { x: 0.5, y: 0.12 },
      headCenter: { x: 0.5, y: 0.28 },
      leftEye: { x: 0.44, y: 0.28 },
      rightEye: { x: 0.56, y: 0.28 },
      mouth: { x: 0.5, y: 0.36 },
      neck: { x: 0.5, y: 0.46 },
      chest: { x: 0.5, y: 0.64 },
      hip: { x: 0.5, y: 0.90 },
      leftArmShoulder: { x: 0.34, y: 0.56 },
      leftArmElbow: { x: 0.22, y: 0.70 },
      leftArmWrist: { x: 0.20, y: 0.84 },
      rightArmShoulder: { x: 0.66, y: 0.56 },
      rightArmElbow: { x: 0.78, y: 0.70 },
      rightArmWrist: { x: 0.80, y: 0.84 }
    }
  });

  const { torsoData, leftArmData, rightArmData, armMask } = segmentCharacterLayers(img, rig);
  // 左臂中心像素应属于左臂 mask=1
  assert.equal(armMask[70 * w + 22], 1);
  assert.equal(leftArmData.data[(70 * w + 22) * 4 + 3], 255);
  // 右臂中心像素应属于右臂 mask=2
  assert.equal(armMask[70 * w + 78], 2);
  assert.equal(rightArmData.data[(70 * w + 78) * 4 + 3], 255);
  // 头部与躯干中心严格留在 torsoData，不被切成手臂
  assert.equal(armMask[25 * w + 50], 0);
  assert.equal(torsoData.data[(64 * w + 50) * 4 + 3], 255);
  // 肩部交界处至少有部分被手臂占走的位置由纹理扩散填补出非零 alpha
  assert.ok(torsoData.data[(60 * w + 35) * 4 + 3] > 0);
});

test('solveTwoBoneIK 精确求解目标并软钳位极限/过近距离杜绝 NaN', () => {
  const shoulder = { x: 100, y: 100 };
  const target = { x: 150, y: 140 };
  const len1 = 50;
  const len2 = 45;
  const ik = solveTwoBoneIK(shoulder, target, len1, len2, 1);

  assert.equal(ik.clamped, false);
  const d1 = Math.hypot(ik.elbow.x - ik.shoulder.x, ik.elbow.y - ik.shoulder.y);
  const d2 = Math.hypot(ik.wrist.x - ik.elbow.x, ik.wrist.y - ik.elbow.y);
  assert.ok(Math.abs(d1 - len1) < 1e-3);
  assert.ok(Math.abs(d2 - len2) < 1e-3);
  assert.ok(Math.hypot(ik.wrist.x - target.x, ik.wrist.y - target.y) < 1e-3);

  // 超出最大臂展与零距离极端情况验证无 NaN 且合法软钳位
  const farIK = solveTwoBoneIK(shoulder, { x: 500, y: 500 }, 40, 40, -1);
  assert.equal(farIK.clamped, true);
  assert.ok(Number.isFinite(farIK.elbow.x) && Number.isFinite(farIK.wrist.x));

  const zeroIK = solveTwoBoneIK(shoulder, shoulder, 40, 40, 1);
  assert.equal(zeroIK.clamped, true);
  assert.ok(Number.isFinite(zeroIK.elbow.x) && Number.isFinite(zeroIK.wrist.y));
});

test('buildGridMesh、deformTorsoMesh 与 deformArmMesh 正确变形躯干与眼嘴微变形', () => {
  const w = 120;
  const h = 120;
  const alphaData = new Uint8Array(w * h);
  alphaData.fill(255);
  const mesh = buildGridMesh({ minX: 0, minY: 0, width: w, height: h }, 10, 12, alphaData, w, h);
  assert.ok(mesh.indices.length > 0);

  const rig = normalizeRigData({
    eyeRadius: 0.06,
    mouthRadius: 0.05
  });

  const poseNeutral = computeRigPose({ mode: 'ACTIVE', time: 0, expression: 'neutral' });
  const poseBlink = computeRigPose({ mode: 'ACTIVE', time: 0, expression: 'blink' });
  assert.equal(poseNeutral.blinkAmount, 0);
  assert.equal(poseBlink.blinkAmount, 1);

  const vNeutral = deformTorsoMesh(mesh, rig, poseNeutral, w, h);
  const vBlink = deformTorsoMesh(mesh, rig, poseBlink, w, h);
  // 存在顶点位置受眨眼局部压扁产生变化
  let maxDelta = 0;
  for (let i = 0; i < vNeutral.length; i++) {
    maxDelta = Math.max(maxDelta, Math.abs(vBlink[i] - vNeutral[i]));
  }
  assert.ok(maxDelta > 0.2, `blink should deform eye vertices cleanly, maxDelta=${maxDelta}`);

  const deformedArm = deformArmMesh(
    mesh,
    { x: 20, y: 20 },
    { x: 35, y: 55 },
    { x: 75, y: 80 },
    { x: 20, y: 20 },
    { x: 25, y: 55 },
    { x: 25, y: 90 }
  );
  assert.equal(deformedArm.length, mesh.vertices.length);
  for (let i = 0; i < deformedArm.length; i++) {
    assert.ok(Number.isFinite(deformedArm[i]));
  }
});

test('validateUploadedImageLocal 准确拦截过小/空白图并放行清晰人物图', () => {
  const tiny = createImageData(64, 64);
  fillRect(tiny, 10, 10, 50, 50, 120, 140, 200, 255);
  const resTiny = validateUploadedImageLocal(tiny);
  assert.equal(resTiny.usable, false);
  assert.equal(resTiny.status, 'error');

  const blank = createImageData(300, 300);
  const resBlank = validateUploadedImageLocal(blank);
  assert.equal(resBlank.usable, false);

  const good = createImageData(320, 320);
  fillRect(good, 0, 0, 319, 319, 255, 255, 255, 255);
  fillRect(good, 80, 30, 240, 290, 90, 120, 210, 255);
  const resGood = validateUploadedImageLocal(good);
  assert.equal(resGood.usable, true);
  assert.equal(resGood.status, 'ok');
});

test('snapRigJointsToForeground 自动将漂移出背景外的关节点吸附回前景轮廓内', () => {
  const w = 100;
  const h = 100;
  const img = createImageData(w, h);
  // 人物实际站在 x=[25..74], y=[15..88]
  fillRect(img, 25, 15, 74, 88, 110, 150, 220, 255);

  const drifted = normalizeRigData({
    joints: {
      headTop: { x: 0.5, y: 0.02 },
      leftArmWrist: { x: 0.05, y: 0.70 }, // 飘出左侧透明区域外
      rightArmWrist: { x: 0.95, y: 0.70 } // 飘出右侧透明区域外
    }
  });

  const snapped = snapRigJointsToForeground(drifted, img);
  assert.ok(snapped.joints.headTop.y >= 0.10, `headTop should snap down toward 0.15+, got ${snapped.joints.headTop.y}`);
  assert.ok(snapped.joints.leftArmWrist.x >= 0.24, `left wrist should snap inside fg x>=0.25, got ${snapped.joints.leftArmWrist.x}`);
  assert.ok(snapped.joints.rightArmWrist.x <= 0.76, `right wrist should snap inside fg x<=0.74, got ${snapped.joints.rightArmWrist.x}`);
});
