import test from 'node:test';
import assert from 'node:assert/strict';
import { HandoverDirector, HANDOVER_DURATION } from '../src/renderer/engine/handover.js';

test('换班动画经历告别、交汇击掌、落座三个阶段并防重入', () => {
  const director = new HandoverDirector();
  assert.equal(director.start('whale', 'whale'), false);
  assert.equal(director.start('whale', 'starlight'), true);
  // 进行中禁止重复启动
  assert.equal(director.start('starlight', 'whale'), false);

  const s1 = director.step(0.2);
  assert.equal(s1.frame.phase, 'farewell');
  assert.equal(s1.frame.outgoing.waving, true);
  assert.equal(s1.frame.incoming, null);

  let clapCount = 0;
  let landCount = 0;
  let completed = false;
  let sawExchange = false;
  let sawSettle = false;

  for (let i = 0; i < 40; i++) {
    const res = director.step(0.05);
    if (res.justClapped) clapCount += 1;
    if (res.justLanded) landCount += 1;
    if (res.frame.phase === 'exchange') sawExchange = true;
    if (res.frame.phase === 'settle') sawSettle = true;
    if (res.completed) {
      completed = true;
      break;
    }
  }

  assert.equal(sawExchange, true);
  assert.equal(sawSettle, true);
  assert.equal(clapCount, 1);
  assert.equal(landCount, 1);
  assert.equal(completed, true);
  assert.equal(director.active, false);
  assert.ok(Math.abs(director.elapsed - HANDOVER_DURATION) < 1e-6);
});
