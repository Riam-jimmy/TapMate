import test from 'node:test';
import assert from 'node:assert/strict';
import { mapVkToZone } from '../src/renderer/config/keymap.js';

test('空格键映射为 space', () => {
  assert.equal(mapVkToZone(0x20), 'space');
});

test('常见左侧键盘键位映射为 left', () => {
  for (const vk of [0x1b, 0x09, 0x51, 0x57, 0x45, 0x41, 0x53, 0x44, 0x5a, 0x58, 0xa0, 0xa2]) {
    assert.equal(mapVkToZone(vk), 'left', `vk 0x${vk.toString(16)} 应映射为 left`);
  }
});

test('常见中间键盘键位映射为 mid', () => {
  for (const vk of [0x54, 0x59, 0x55, 0x47, 0x48, 0x4a, 0x42, 0x4e, 0x4d, 0x36]) {
    assert.equal(mapVkToZone(vk), 'mid', `vk 0x${vk.toString(16)} 应映射为 mid`);
  }
});

test('常见右侧键盘键位映射为 right', () => {
  for (const vk of [0x49, 0x4f, 0x50, 0x4b, 0x4c, 0x0d, 0x08, 0x25, 0x26, 0x27, 0x28]) {
    assert.equal(mapVkToZone(vk), 'right', `vk 0x${vk.toString(16)} 应映射为 right`);
  }
});

test('未收录的扩展键码也能安全回退为合法键区', () => {
  const valid = new Set(['left', 'mid', 'right', 'space']);
  assert.ok(valid.has(mapVkToZone(0xff)));
  assert.ok(valid.has(mapVkToZone(0xee)));
});
