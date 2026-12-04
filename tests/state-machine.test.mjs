import test from 'node:test';
import assert from 'node:assert/strict';
import { PetStateMachine } from '../src/renderer/engine/state-machine.js';

test('左手按键时立即伸出，松开所有键 140ms 防抖后自动收回', () => {
  const sm = new PetStateMachine({ leftHandRetractDelayMs: 140 });
  assert.equal(sm.isLeftHandExtended(1000), false);

  sm.onKeyDown(0x41, 1000); // A -> left
  assert.equal(sm.activeKeyZone, 'left');
  assert.equal(sm.isLeftHandExtended(1000), true);

  sm.onKeyUp(0x41, 1050);
  // 防抖窗口内仍保持伸出，避免快速连打鬼畜
  assert.equal(sm.isLeftHandExtended(1150), true);
  // 超过 140ms 后自然收回
  assert.equal(sm.isLeftHandExtended(1200), false);
});

test('组合键松开其中一个键时只要还有键按住就保持伸出', () => {
  const sm = new PetStateMachine({ leftHandRetractDelayMs: 140 });
  sm.onKeyDown(0xa0, 100); // LShift
  sm.onKeyDown(0x4f, 120); // O -> right
  assert.equal(sm.activeKeyZone, 'right');

  sm.onKeyUp(0x4f, 160);
  assert.equal(sm.isLeftHandExtended(500), true);

  sm.onKeyUp(0xa0, 520);
  assert.equal(sm.isLeftHandExtended(700), false);
});

test('无输入达到 3s 进入 IDLE_CALM，达到 10s 触发闲置表演，任意输入立即打断', () => {
  // 固定随机数选中 YAWN
  const sm = new PetStateMachine({
    random: () => 0.01,
    calmThresholdMs: 3000,
    actionThresholdMs: 10000,
    dozeThresholdMs: 45000
  });

  sm.onKeyDown(0x41, 0);
  sm.onKeyUp(0x41, 50);

  sm.update(0.016, 3500);
  assert.equal(sm.mode, 'IDLE_CALM');

  sm.update(0.016, 10200);
  assert.equal(sm.mode, 'YAWN');
  assert.equal(sm.getExpression(), 'yawn');

  // 动一下鼠标立即平滑打断回 ACTIVE
  sm.onMouseMove(0.8, 0.4, 10500);
  assert.equal(sm.mode, 'ACTIVE');
});

test('深度闲置 45s 进入 DOZE 打盹，输入后触发惊醒 STARTLED 再恢复 ACTIVE', () => {
  const sm = new PetStateMachine({
    random: () => 0.5,
    dozeThresholdMs: 45000
  });

  sm.update(0.016, 45500);
  assert.equal(sm.mode, 'DOZE');
  assert.equal(sm.getExpression(), 'blink');

  sm.onKeyDown(0x20, 46000);
  assert.equal(sm.mode, 'STARTLED');

  sm.update(0.3, 46300);
  assert.equal(sm.mode, 'ACTIVE');
});

test('拖拽拎起、摸摸头连点续期与边缘挂壁自动探头状态流转正确', () => {
  const sm = new PetStateMachine({ random: () => 0.0 });

  // 1. 拖拽拎起 -> 放下回 ACTIVE
  sm.setDragged(true, 100);
  assert.equal(sm.mode, 'DRAGGED');
  assert.equal(sm.getExpression(), 'lifted');
  sm.onKeyDown(0x41, 150);
  assert.equal(sm.mode, 'DRAGGED'); // 拎起期间不被后台按键打断
  sm.setDragged(false, 200);
  assert.equal(sm.mode, 'ACTIVE');

  // 2. 点击摸摸头与连点续期
  assert.equal(sm.triggerPat(300), true);
  assert.equal(sm.mode, 'PAT');
  assert.equal(sm.patCombo, 1);
  assert.equal(sm.getExpression(), 'blink');
  sm.update(1.0, 1300);
  assert.equal(sm.mode, 'PAT');
  sm.triggerPat(1350);
  assert.equal(sm.patCombo, 2);
  sm.update(1.8, 3150);
  assert.equal(sm.mode, 'ACTIVE');
  assert.equal(sm.patCombo, 0);

  // 3. 左右边缘挂壁 -> 自动探头 -> 缩回 -> 解除挂壁
  sm.setDockSide('right', 4000);
  assert.equal(sm.mode, 'WALL_HANG');
  sm.onMouseMove(0.2, 0.3, 4100);
  assert.equal(sm.mode, 'WALL_HANG'); // 挂壁不因桌外鼠标移动脱离
  sm.update(6.2, 10300);
  assert.equal(sm.mode, 'WALL_PEEK');
  sm.update(3.5, 13800);
  assert.equal(sm.mode, 'WALL_HANG');
  sm.setDockSide(null, 14000);
  assert.equal(sm.mode, 'ACTIVE');
});
