/**
 * Pure audio container & rate-limit helpers shared by the server and unit tests.
 */

export function ensureWavBuffer(raw: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  if (raw.length >= 12 && raw.subarray(0, 4).toString('ascii') === 'RIFF' && raw.subarray(8, 12).toString('ascii') === 'WAVE') {
    return raw;
  }

  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + raw.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM linear format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(raw.length, 40);

  return Buffer.concat([header, raw]);
}

export function extractInteractionAudio(payload: unknown): { data: string; mimeType: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  // Gemini 3.8 TTS format: output_audio
  const outputAudio = obj.output_audio as Record<string, unknown> | undefined;
  if (outputAudio && typeof outputAudio.data === 'string' && outputAudio.data.length > 0) {
    return {
      data: outputAudio.data,
      mimeType: typeof outputAudio.mime_type === 'string' ? outputAudio.mime_type : 'audio/wav',
    };
  }

  // Gemini 3.1 TTS format: steps[].content[]
  if (Array.isArray(obj.steps)) {
    for (const step of obj.steps) {
      if (!step || typeof step !== 'object') continue;
      const content = (step as Record<string, unknown>).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (!part || typeof part !== 'object') continue;
        const p = part as Record<string, unknown>;
        if (typeof p.data === 'string' && p.data.length > 0) {
          return {
            data: p.data,
            mimeType: typeof p.mime_type === 'string' ? p.mime_type : 'audio/l16',
          };
        }
      }
    }
  }

  // Generic outputs[] fallback
  if (Array.isArray(obj.outputs)) {
    for (const out of obj.outputs) {
      if (!out || typeof out !== 'object') continue;
      const o = out as Record<string, unknown>;
      if (o.type === 'audio' && typeof o.data === 'string' && o.data.length > 0) {
        return {
          data: o.data,
          mimeType: typeof o.mime_type === 'string' ? o.mime_type : 'audio/l16',
        };
      }
    }
  }

  return null;
}

export function extractGenerateContentAudio(payload: unknown): { data: string; mimeType: string; sampleRate: number } | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const candidates = obj.candidates;
  if (!Array.isArray(candidates)) return null;

  for (const cand of candidates) {
    if (!cand || typeof cand !== 'object') continue;
    const content = (cand as Record<string, unknown>).content as Record<string, unknown> | undefined;
    if (!content || !Array.isArray(content.parts)) continue;
    for (const part of content.parts) {
      if (!part || typeof part !== 'object') continue;
      const inlineData = (part as Record<string, unknown>).inlineData as Record<string, unknown> | undefined;
      if (inlineData && typeof inlineData.data === 'string' && inlineData.data.length > 0) {
        const mimeType = typeof inlineData.mimeType === 'string' ? inlineData.mimeType : 'audio/l16';
        const rateMatch = mimeType.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, Number(rateMatch[1]))) : 24000;
        return { data: inlineData.data, mimeType, sampleRate };
      }
    }
  }
  return null;
}

export function parseRateLimitCooldownMs(message: string): { isDaily: boolean; cooldownMs: number } {
  const lower = message.toLowerCase();
  const isDaily = lower.includes('per day') || lower.includes('daily') || /\d+h/.test(lower);

  // Extract retry hints like "16h22m58s" or "45s"
  const hMatch = lower.match(/(\d+)\s*h/);
  const mMatch = lower.match(/(\d+)\s*m(?!s)/);
  const sMatch = lower.match(/(\d+)\s*s/);
  if (hMatch || mMatch || sMatch) {
    const totalMs =
      (Number(hMatch?.[1] || 0) * 3600 +
        Number(mMatch?.[1] || 0) * 60 +
        Number(sMatch?.[1] || 0)) *
      1000;
    if (totalMs > 0) {
      // Cap cooldown in memory so model recovers automatically once server limits refresh
      const capped = Math.min(totalMs, isDaily ? 15 * 60 * 1000 : 60 * 1000);
      return { isDaily, cooldownMs: Math.max(10 * 1000, capped) };
    }
  }

  return {
    isDaily,
    cooldownMs: isDaily ? 10 * 60 * 1000 : 25 * 1000,
  };
}
