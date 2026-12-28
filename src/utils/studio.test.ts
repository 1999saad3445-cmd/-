import test from 'node:test';
import assert from 'node:assert/strict';
import { VOICE_PRESETS, VOICE_CATEGORIES } from '../data/voices';
import {
  addHistoryEntry,
  buildStyleDirective,
  countTextStats,
  filterVoices,
  formatDuration,
  hasVocalTags,
  insertExpressionTag,
  parseStoredHistory,
  removeHistoryEntry,
  validateAudioFile,
  validateTtsInput,
} from './studio';
import {
  ensureWavBuffer,
  extractGenerateContentAudio,
  extractInteractionAudio,
  parseRateLimitCooldownMs,
} from './wav';

test('catalog contains exactly 27 unique voices across 5 categories', () => {
  assert.equal(VOICE_PRESETS.length, 27);
  const ids = new Set(VOICE_PRESETS.map((v) => v.id));
  assert.equal(ids.size, 27);

  const validCategoryIds = new Set(VOICE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id));
  for (const voice of VOICE_PRESETS) {
    assert.ok(validCategoryIds.has(voice.category), `Invalid category for ${voice.id}`);
    assert.ok(voice.name.length > 0);
    assert.ok(voice.stylePrompt.length > 10);
    assert.ok(voice.sampleText.length > 5);
  }
});

test('filterVoices narrows by category, gender, query, and favorites', () => {
  const newsOnly = filterVoices(VOICE_PRESETS, {
    category: 'news',
    gender: 'all',
    query: '',
    favoritesOnly: false,
    favoriteIds: [],
  });
  assert.equal(newsOnly.length, 5);

  const femaleOnly = filterVoices(VOICE_PRESETS, {
    category: 'all',
    gender: 'female',
    query: '',
    favoritesOnly: false,
    favoriteIds: [],
  });
  assert.ok(femaleOnly.length > 0 && femaleOnly.every((v) => v.gender === 'female'));

  const searched = filterVoices(VOICE_PRESETS, {
    category: 'all',
    gender: 'all',
    query: 'پۆدکاست',
    favoritesOnly: false,
    favoriteIds: [],
  });
  assert.equal(searched.length, 2);

  const favs = filterVoices(VOICE_PRESETS, {
    category: 'all',
    gender: 'all',
    query: '',
    favoritesOnly: true,
    favoriteIds: ['voice-01', 'voice-16'],
  });
  assert.equal(favs.length, 2);
});

test('validateTtsInput catches empty, oversized, and missing voice errors', () => {
  assert.equal(validateTtsInput('   ', 'voice-01').valid, false);
  assert.equal(validateTtsInput('سڵاو', '').valid, false);
  assert.equal(validateTtsInput('ا'.repeat(4001), 'voice-01').valid, false);
  assert.equal(validateTtsInput('سڵاو هاوڕێیان', 'voice-01').valid, true);
});

test('buildStyleDirective merges base style, speed directive, and custom notes', () => {
  const result = buildStyleDirective('Warm narrator', 'slow', 'gentle pause at end');
  assert.ok(result.includes('Warm narrator'));
  assert.ok(result.includes('slowly'));
  assert.ok(result.includes('gentle pause at end'));
});

test('validateAudioFile normalizes MIME types and rejects invalid files', () => {
  const mp3 = validateAudioFile({ name: 'clip.mp3', size: 1024, type: 'audio/mpeg' });
  assert.equal(mp3.valid, true);
  assert.equal(mp3.normalizedMime, 'audio/mp3');

  const m4a = validateAudioFile({ name: 'memo.m4a', size: 2048, type: '' });
  assert.equal(m4a.valid, true);
  assert.equal(m4a.normalizedMime, 'audio/mp4');

  const empty = validateAudioFile({ name: 'empty.wav', size: 0, type: 'audio/wav' });
  assert.equal(empty.valid, false);

  const badType = validateAudioFile({ name: 'doc.pdf', size: 2048, type: 'application/pdf' });
  assert.equal(badType.valid, false);

  const huge = validateAudioFile({ name: 'big.wav', size: 20 * 1024 * 1024, type: 'audio/wav' });
  assert.equal(huge.valid, false);
});

test('text stats, duration formatting, and vocal tag helpers work cleanly', () => {
  const stats = countTextStats('سڵاو بەخێر بێن <breath> بۆ ستۆدیۆی دەنگساز');
  assert.equal(stats.words, 6);
  assert.ok(stats.estimatedSeconds >= 1);

  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(75), '01:15');
  assert.equal(formatDuration(605), '10:05');

  const inserted = insertExpressionTag('سڵاوهاوڕێیان', '<laugh>', 4, 4);
  assert.equal(inserted.nextText, 'سڵاو <laugh> هاوڕێیان');
  assert.equal(hasVocalTags(inserted.nextText), true);
  assert.equal(hasVocalTags('دەقێکی ئاسایی'), false);
});

test('history helpers safely parse, prepend, cap, and remove items', () => {
  assert.deepEqual(parseStoredHistory('{invalid'), []);
  const entry1 = { id: '1', mode: 'tts' as const, text: 'سڵاو', createdAt: new Date().toISOString() };
  const entry2 = { id: '2', mode: 'stt' as const, text: 'چۆنیت', createdAt: new Date().toISOString() };
  let list = addHistoryEntry([], entry1);
  list = addHistoryEntry(list, entry2);
  assert.equal(list[0].id, '2');
  assert.equal(list.length, 2);

  const serialized = JSON.stringify(list);
  assert.equal(parseStoredHistory(serialized).length, 2);

  const afterRemove = removeHistoryEntry(list, '2');
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].id, '1');
});

test('ensureWavBuffer wraps raw PCM with valid 44-byte RIFF/WAVE header and preserves existing WAV', () => {
  const rawPcm = Buffer.alloc(4800, 1);
  const wav = ensureWavBuffer(rawPcm, 24000, 1, 16);
  assert.equal(wav.length, 44 + rawPcm.length);
  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.equal(wav.readUInt32LE(4), 36 + rawPcm.length);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(40), rawPcm.length);

  // Already a WAV — must not double-wrap
  const wrappedAgain = ensureWavBuffer(wav);
  assert.equal(wrappedAgain.length, wav.length);
});

test('extractInteractionAudio parses Gemini 3.8 output_audio and Gemini 3.1 steps formats', () => {
  const v38 = extractInteractionAudio({
    output_audio: { data: 'UklGRAAA', mime_type: 'audio/wav' },
  });
  assert.deepEqual(v38, { data: 'UklGRAAA', mimeType: 'audio/wav' });

  const v31 = extractInteractionAudio({
    steps: [{ content: [{ data: 'AAAA//8=', mime_type: 'audio/l16' }] }],
  });
  assert.deepEqual(v31, { data: 'AAAA//8=', mimeType: 'audio/l16' });

  assert.equal(extractInteractionAudio({}), null);
});

test('parseRateLimitCooldownMs distinguishes daily free-tier limits from per-minute limits', () => {
  const daily = parseRateLimitCooldownMs(
    'Rate limit exceeded for model gemini-3.8-flash-lite-tts (limit: 10 requests per day on Free Tier). Please retry in 16h22m58s.'
  );
  assert.equal(daily.isDaily, true);
  assert.ok(daily.cooldownMs >= 60_000 && daily.cooldownMs <= 15 * 60_000);

  const rpm = parseRateLimitCooldownMs('Too many requests. Please retry in 15s.');
  assert.equal(rpm.isDaily, false);
  assert.equal(rpm.cooldownMs, 15_000);
});

test('extractGenerateContentAudio parses inlineData PCM and sample rate', () => {
  const parsed = extractGenerateContentAudio({
    candidates: [
      {
        content: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/l16; rate=24000; channels=1',
                data: 'AAAA//8=',
              },
            },
          ],
        },
      },
    ],
  });
  assert.deepEqual(parsed, {
    data: 'AAAA//8=',
    mimeType: 'audio/l16; rate=24000; channels=1',
    sampleRate: 24000,
  });
  assert.equal(extractGenerateContentAudio({ candidates: [{ finishReason: 'OTHER' }] }), null);
});
