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

test('v2.0 创意互动：HYPER狂暴打字与冷却、Backspace/Enter彩蛋及滚轮DIZZY', () => {
  const sm = new PetStateMachine({ initialHour: 10 });
  // 2s 内连续 12 次按键触发 isHyper
  for (let i = 0; i < 12; i++) {
    sm.onKeyDown(0x41, i * 100);
    sm.onKeyUp(0x41, i * 100 + 40);
  }
  assert.equal(sm.isHyper, true);

  // 停手超过 1.25s 冷却并发出 justCooledDown 事件
  sm.update(1.3, 2500);
  assert.equal(sm.isHyper, false);
  assert.equal(sm.consumeEvents().justCooledDown, true);

  // 连按 4 次 Backspace 触发吐槽；按下 Enter 触发鼓励
  for (let i = 0; i < 4; i++) {
    sm.onKeyDown(0x08, 3000 + i * 50);
  }
  assert.equal(sm.consumeEvents().backspaceGrumble, true);
  sm.onKeyDown(0x0d, 3300);
  assert.equal(sm.consumeEvents().enterCelebrate, true);

  // 1.2s 内滚轮滚动 6 次触发 DIZZY，持续 1.2s 后回 ACTIVE
  for (let i = 0; i < 6; i++) {
    sm.onMouseWheel(120, 4000 + i * 100);
  }
  assert.equal(sm.mode, 'DIZZY');
  assert.equal(sm.consumeEvents().justStartedDizzy, true);
  sm.update(1.3, 5300);
  assert.equal(sm.mode, 'ACTIVE');
});

test('v2.0 互动扩展：POKE戳脸、FEED喂食、REMIND喝水提醒、VISITOR串门与4阶段伸懒腰', () => {
  const sm = new PetStateMachine({ random: () => 0.0, initialHour: 10 });

  // 1. 戳脸与喂食
  assert.equal(sm.triggerPoke(100), true);
  assert.equal(sm.mode, 'POKE');
  assert.equal(sm.getExpression(), 'daze');

  assert.equal(sm.triggerFeed(500), true);
  assert.equal(sm.mode, 'FEED');
  sm.update(3.3, 3800);
  assert.equal(sm.mode, 'ACTIVE');

  // 2. 整点触发 REMIND 喝水提醒，点击关闭
  const onHourDate = new Date(2026, 0, 1, 11, 0, 5);
  sm.update(0.016, 4000, onHourDate);
  assert.equal(sm.mode, 'REMIND');
  sm.dismissReminder(4500);
  assert.equal(sm.mode, 'ACTIVE');

  // 3. 搭档串门触发与自动回 IDLE_CALM
  assert.equal(sm.triggerVisitor(5000), true);
  assert.equal(sm.mode, 'VISITOR');
  assert.equal(sm.consumeEvents().justTriggeredVisitor, true);
  sm.update(4.6, 9600);
  assert.equal(sm.mode, 'IDLE_CALM');

  // 4. 4 阶段流畅伸懒腰（stretch1 -> stretch -> stretch3 -> stretch1）
  sm.triggerIdleAction('STRETCH', 10000);
  assert.equal(sm.getExpression(), 'stretch1');
  sm.update(0.8, 10800);
  assert.equal(sm.getExpression(), 'stretch');
  sm.update(1.0, 11800);
  assert.equal(sm.getExpression(), 'stretch3');
  sm.update(1.5, 13300);
  assert.equal(sm.getExpression(), 'stretch1');
});
