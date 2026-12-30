import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CharacterStore } = require('../src/main/character-store.js');

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('CharacterStore 支持自定义角色保存、读取、删除与 manifest 持久化', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-store-'));
  try {
    const store = new CharacterStore(tmpDir);
    assert.deepEqual(store.listCustomCharacters(), []);

    const saved = store.saveCustomCharacter({
      id: 'straw_bunny',
      name: '草莓兔',
      greeting: '蹦蹦跳跳来上班！',
      theme: { bowColor: '#F472B6' },
      anchors: {
        bodyBottomY: 318,
        bodyWidth: 282,
        bodyHeight: 282,
        fullArms: {
          mouse: { destX: 168, destY: 240, scale: 0.142 },
          typeHover: { destX: 249, destY: 241, scale: 0.139 },
          typeTap: { destX: 250, destY: 240, scale: 0.142 }
        }
      },
      images: {
        neutralArmless: TINY_PNG_DATA_URL,
        handMouse: TINY_PNG_DATA_URL,
        armMouseIdle: TINY_PNG_DATA_URL,
        armMouseClick: TINY_PNG_DATA_URL,
        armTypeHover: TINY_PNG_DATA_URL,
        armTypeTap: TINY_PNG_DATA_URL,
        wallPeek: TINY_PNG_DATA_URL
      }
    });

    assert.equal(saved.id, 'straw_bunny');
    assert.equal(saved.name, '草莓兔');
    assert.equal(saved.builtin, false);
    assert.ok(saved.assets.neutral.startsWith('tapmate-custom://straw_bunny/neutral.png'));
    assert.ok(saved.assets.neutralArmless.startsWith('tapmate-custom://straw_bunny/neutralArmless.png'));
    assert.ok(saved.assets.armMouseIdle.startsWith('tapmate-custom://straw_bunny/armMouseIdle.png'));
    assert.equal(saved.anchors.bodyBottomY, 318);
    assert.equal(saved.anchors.bodyWidth, 282);
    assert.equal(saved.anchors.fullArms.mouse.destX, 168);
    assert.ok(fs.existsSync(path.join(tmpDir, 'straw_bunny', 'neutral.png')));
    assert.ok(fs.existsSync(path.join(tmpDir, 'straw_bunny', 'armTypeTap.png')));

    // 新实例从磁盘重新读取 manifest.json 验证持久化
    const reloaded = new CharacterStore(tmpDir);
    const list = reloaded.listCustomCharacters();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'straw_bunny');
    assert.ok(list[0].assets.wallPeek);
    assert.ok(list[0].assets.armMouseClick);
    assert.ok(list[0].assets.armTypeHover);
    assert.equal(list[0].anchors.bodyBottomY, 318);
    assert.equal(list[0].anchors.bodyHeight, 282);
    assert.equal(list[0].anchors.fullArms.typeTap.scale, 0.142);

    assert.equal(reloaded.deleteCustomCharacter('straw_bunny'), true);
    assert.equal(reloaded.listCustomCharacters().length, 0);
    assert.equal(fs.existsSync(path.join(tmpDir, 'straw_bunny')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CharacterStore 严防目录穿越与非法 ID / 内置覆盖', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-sec-'));
  try {
    const store = new CharacterStore(tmpDir);
    assert.throws(() => store.validateId('../etc'));
    assert.throws(() => store.validateId('whale'));
    assert.throws(() => store.validateId('starlight'));

    assert.equal(store.resolveCustomAssetPath('..', 'passwd.png'), null);
    assert.equal(store.resolveCustomAssetPath('ok_id', '../secret.png'), null);
    assert.equal(store.resolveCustomAssetPath('ok_id', 'evil.exe'), null);

    const safePath = store.resolveCustomAssetPath('ok_id', 'neutral.png');
    assert.ok(safePath && safePath.startsWith(path.resolve(tmpDir) + path.sep));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CharacterStore 支持 rig2d 骨骼宠物保存、rigData 持久化与二次编辑素材回读', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-rig-store-'));
  try {
    const store = new CharacterStore(tmpDir);
    const saved = store.saveCustomCharacter({
      id: 'fox_rig_demo',
      name: '小狐狸骨骼版',
      renderMode: 'rig2d',
      rigData: {
        armMode: 'cutout',
        bodyOffsetY: -12,
        bodyScale: 1.08,
        armWidthRatio: 0.14,
        palette: { sleeveMain: '#FF8A65', bowColor: '#FF4081' }
      },
      images: {
        rigSource: TINY_PNG_DATA_URL,
        rigTorso: TINY_PNG_DATA_URL,
        rigLeftArm: TINY_PNG_DATA_URL,
        rigRightArm: TINY_PNG_DATA_URL,
        rigArmMask: TINY_PNG_DATA_URL,
        blink: TINY_PNG_DATA_URL
      }
    });

    assert.equal(saved.renderMode, 'rig2d');
    assert.equal(saved.rigData.armMode, 'cutout');
    assert.equal(saved.rigData.bodyOffsetY, -12);
    assert.equal(saved.rigData.palette.sleeveMain, '#FF8A65');
    assert.ok(saved.assets.rigTorso.startsWith('tapmate-custom://fox_rig_demo/rigTorso.png'));
    assert.ok(saved.assets.neutral.startsWith('tapmate-custom://fox_rig_demo/neutral.png'));

    const reloaded = new CharacterStore(tmpDir);
    const loadedForEdit = reloaded.readCharacterAssetDataUrls('fox_rig_demo');
    assert.equal(loadedForEdit.character.id, 'fox_rig_demo');
    assert.equal(loadedForEdit.character.renderMode, 'rig2d');
    assert.ok(loadedForEdit.dataUrls.rigSource.startsWith('data:image/png;base64,'));
    assert.ok(loadedForEdit.dataUrls.rigArmMask.startsWith('data:image/png;base64,'));
    assert.ok(loadedForEdit.dataUrls.blink.startsWith('data:image/png;base64,'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CharacterStore 支持 renderMode=frames 帧动画角色与 frameData 持久化', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-frame-store-'));
  try {
    const store = new CharacterStore(tmpDir);
    const saved = store.saveCustomCharacter({
      id: 'bongo_kitty_frames',
      name: '小猫帧动画',
      renderMode: 'frames',
      frameData: {
        mode: 'sheet',
        fps: 10,
        bodyOffsetY: -6,
        bodyScale: 1.05,
        showDesk: true
      },
      images: {
        frameIdle: TINY_PNG_DATA_URL,
        frameTapLeft: TINY_PNG_DATA_URL,
        frameTapRight: TINY_PNG_DATA_URL,
        frameTapBoth: TINY_PNG_DATA_URL,
        seq0: TINY_PNG_DATA_URL
      }
    });

    assert.equal(saved.renderMode, 'frames');
    assert.equal(saved.frameData.mode, 'sheet');
    assert.equal(saved.frameData.bodyOffsetY, -6);
    assert.ok(saved.assets.frameIdle.startsWith('tapmate-custom://bongo_kitty_frames/frameIdle.png'));
    assert.ok(saved.assets.neutral.startsWith('tapmate-custom://bongo_kitty_frames/neutral.png'));

    const reloaded = new CharacterStore(tmpDir).listCustomCharacters();
    assert.equal(reloaded.length, 1);
    assert.equal(reloaded[0].renderMode, 'frames');
    assert.equal(reloaded[0].frameData.fps, 10);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
