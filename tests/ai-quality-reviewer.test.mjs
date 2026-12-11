import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parseReferenceValidationResponse,
  parseAssetReviewResponse
} = require('../src/main/ai-quality-reviewer.js');
const {
  generateSlotWithQualityLoop,
  runAgenticPetPipeline
} = require('../src/main/ai-pet-generator.js');

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('parseReferenceValidationResponse 与 parseAssetReviewResponse 容错解析 Markdown 围栏与评分阈值', () => {
  const valOk = parseReferenceValidationResponse(`\`\`\`json
  {
    "usable": true,
    "score": 92,
    "issues": [],
    "characterSummary": "silver hair maid chibi",
    "recommendedMode": "auto"
  }
  \`\`\``);
  assert.equal(valOk.usable, true);
  assert.equal(valOk.score, 92);
  assert.equal(valOk.characterSummary, 'silver hair maid chibi');

  // score < 40 即使 usable 标错也视为不可用
  const valLow = parseReferenceValidationResponse('{"usable": true, "score": 25, "issues": ["非人物风景图"]}');
  assert.equal(valLow.usable, false);

  const revFail = parseAssetReviewResponse('{"passed": true, "score": 65, "defects": ["多了第三只手"], "fixPrompt": "Remove extra arm"}');
  assert.equal(revFail.passed, false);
  assert.equal(revFail.fixPrompt, 'Remove extra arm');
});

test('generateSlotWithQualityLoop 低分自动带反馈重绘，且若仍未满分时择优保留历史最高分版本', async () => {
  const promptsSeen = [];
  let callCount = 0;

  // 第1轮 52分(带反馈) -> 第2轮 91分(通过并提前终止，不再浪费第3轮)
  const resEarlyPass = await generateSlotWithQualityLoop({
    slotKey: 'armMouseIdle',
    referenceImageDataUrl: TINY_PNG,
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    maxRetries: 2,
    generatorFn: async ({ customNote }) => {
      callCount++;
      promptsSeen.push(customNote);
      return { key: 'armMouseIdle', dataUrl: `${TINY_PNG}#v${callCount}` };
    },
    reviewerFn: async () => {
      if (callCount === 1) {
        return { passed: false, score: 52, defects: ['颜色不对'], fixPrompt: 'Match blue sleeve color' };
      }
      return { passed: true, score: 91, defects: [], fixPrompt: '' };
    }
  });

  assert.equal(callCount, 2);
  assert.equal(resEarlyPass.passed, true);
  assert.equal(resEarlyPass.score, 91);
  assert.match(promptsSeen[1], /Match blue sleeve color/);

  // 测试3轮都不达标时，自动保留最高分那一版（第2轮74分高于第3轮60分）
  let round = 0;
  const resBestPicked = await generateSlotWithQualityLoop({
    slotKey: 'armTypeTap',
    referenceImageDataUrl: TINY_PNG,
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    maxRetries: 2,
    generatorFn: async () => {
      round++;
      return { key: 'armTypeTap', dataUrl: `${TINY_PNG}#r${round}` };
    },
    reviewerFn: async () => {
      const scores = [55, 74, 60];
      const s = scores[round - 1];
      return { passed: false, score: s, defects: ['未达标'], fixPrompt: 'Retry' };
    }
  });
  assert.equal(round, 3);
  assert.equal(resBestPicked.score, 74);
  assert.ok(resBestPicked.dataUrl.endsWith('#r2'));
});

test('runAgenticPetPipeline 在原图检验不通过时阻止生图，通过时生成全套 10 槽并将摘要注入提示词', async () => {
  await assert.rejects(
    () => runAgenticPetPipeline({
      referenceImageDataUrl: TINY_PNG,
      imageAiConfig: { apiKey: 'img-k' },
      chatAiConfig: { apiKey: 'chat-k' },
      validatorFn: async () => ({ usable: false, score: 15, issues: ['纯白空白图'], suggestions: [], characterSummary: '' }),
      generatorFn: async () => { throw new Error('should not run'); }
    }),
    /未通过检验/
  );

  const generatedKeys = [];
  const res = await runAgenticPetPipeline({
    referenceImageDataUrl: TINY_PNG,
    includeExtended: true,
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    validatorFn: async () => ({
      usable: true,
      score: 94,
      issues: [],
      suggestions: [],
      characterSummary: 'pastel pink cat girl'
    }),
    generatorFn: async ({ slotKey, customNote }) => {
      generatedKeys.push(slotKey);
      assert.match(customNote, /pastel pink cat girl/);
      return { key: slotKey, dataUrl: TINY_PNG };
    },
    reviewerFn: async () => ({ passed: true, score: 90, defects: [], fixPrompt: '' })
  });

  assert.equal(generatedKeys.length, 10);
  assert.ok(generatedKeys.includes('yawn'));
  assert.ok(generatedKeys.includes('daze'));
  assert.equal(Object.keys(res.images).length, 10);
});
