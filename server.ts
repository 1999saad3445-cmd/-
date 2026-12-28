import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { VOICE_PRESETS, type SpeedOptionValue } from './src/data/voices';
import {
  buildStyleDirective,
  hasVocalTags,
  MAX_AUDIO_BYTES,
  validateTtsInput,
} from './src/utils/studio';
import {
  ensureWavBuffer,
  extractGenerateContentAudio,
  extractInteractionAudio,
  parseRateLimitCooldownMs,
} from './src/utils/wav';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read public Firebase project ID for verifying Firebase Auth ID tokens (no IAM required).
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  }
} catch {
  firebaseProjectId = '';
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}
let googleCertCache: CertCache | null = null;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && googleCertCache.expiresAt > now) {
    return googleCertCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Failed to load Google public certificates');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  googleCertCache = { certs, expiresAt: now + ttlSec * 1000 };
  return certs;
}

function decodeBase64UrlJson(part: string): Record<string, unknown> | null {
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const json = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string } | null> {
  if (!firebaseProjectId || !token) return null;
  const segments = token.split('.');
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = segments;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);
  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigPadded = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigBuf = Buffer.from(sigPadded + '='.repeat((4 - (sigPadded.length % 4)) % 4), 'base64');
  if (!verifier.verify(certPem, sigBuf)) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const expectedIss = `https://securetoken.google.com/${firebaseProjectId}`;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const emailVerified = payload.email_verified === true;

  if (payload.aud !== firebaseProjectId) return null;
  if (payload.iss !== expectedIss) return null;
  if (exp <= nowSec || iat > nowSec + 60) return null;
  if (!sub || sub.length > 128) return null;
  if (!emailVerified) return null;

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'تکایە سەرەتا بە هەژماری گووگڵ بچۆ ژوورەوە.' });
    return;
  }
  try {
    const verified = await verifyFirebaseIdToken(match[1].trim());
    if (!verified) {
      res.status(401).json({ error: 'پشکنینی هەژمارەکە سەرکەوتوو نەبوو. تکایە دووبارە بچۆ ژوورەوە.' });
      return;
    }
    (req as Request & { authUser?: { uid: string; email?: string } }).authUser = verified;
    next();
  } catch {
    res.status(401).json({ error: 'نەتوانرا پشتڕاستکردنەوەی هەژمارەکە ئەنجام بدرێت.' });
  }
}

// Dedicated module-scope audio client using v1beta for Gemini 3.5 Transcribe & 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Short-lived bounded in-memory cache so WAV downloads work reliably with
// Content-Disposition: attachment across mobile browsers and iframe WebViews.
interface CachedAudio {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  createdAt: number;
}
const MAX_CACHED_AUDIOS = 20;
const AUDIO_CACHE_TTL_MS = 15 * 60 * 1000;
const audioDownloadCache = new Map<string, CachedAudio>();

function pruneAudioCache() {
  const now = Date.now();
  for (const [id, entry] of audioDownloadCache.entries()) {
    if (now - entry.createdAt > AUDIO_CACHE_TTL_MS) {
      audioDownloadCache.delete(id);
    }
  }
  while (audioDownloadCache.size > MAX_CACHED_AUDIOS) {
    const oldestKey = audioDownloadCache.keys().next().value;
    if (!oldestKey) break;
    audioDownloadCache.delete(oldestKey);
  }
}

function storeAudioForDownload(buffer: Buffer, mimeType: string, filename: string): string {
  pruneAudioCache();
  // Cryptographically unguessable capability ID (144 bits entropy)
  const id = crypto.randomBytes(18).toString('base64url');
  audioDownloadCache.set(id, { buffer, mimeType, filename, createdAt: Date.now() });
  return id;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403') || !process.env.GEMINI_API_KEY) {
    return {
      status: 401,
      message: 'کلیلی خزمەتگوزاری نەدۆزرایەوە یان دروست نییە. تکایە لە بەشی Settings > Secrets دڵنیابەرەوە.',
    };
  }
  if (lower.includes('abort') || lower.includes('timeout') || lower.includes('timed out')) {
    return {
      status: 504,
      message: 'کاتی چاوەڕوانکردن تەواو بوو. تکایە دەقێکی کورتتر تاقی بکەرەوە یان دووبارە هەوڵبدەرەوە.',
    };
  }
  if (lower.includes('per day') || lower.includes('daily')) {
    return {
      status: 429,
      message: 'سنووری ڕۆژانەی مۆدێلی دەنگ لەسەر ئەم کلیلە خۆڕاییە تەواو بووە (١٠ داواکاری/ڕۆژ). تکایە دواتر تاقی بکەرەوە یان لە ڕێکخستنی پڕۆژە ئاستی کلیلەکە بەرز بکەرەوە.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota') || lower.includes('too_many_requests')) {
    return {
      status: 429,
      message: 'داواکارییەکان لەم خولەکەدا زۆر بوون. تکایە چەند چرکەیەکی تر دووبارە هەوڵبدەرەوە.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'مۆدێلی دەنگ یان گۆڕینی دەنگ بەردەست نەبوو. تکایە دووبارە هەوڵبدەرەوە.',
    };
  }
  return {
    status: 500,
    message: `هەڵەیەک لە پرۆسەکەدا ڕوویدا: ${raw.slice(0, 180)}`,
  };
}

type TtsModelId =
  | 'gemini-3.8-flash-lite-tts'
  | 'gemini-3.8-flash-tts'
  | 'gemini-3.1-flash-tts-preview'
  | 'gemini-4-live'
  | 'gemini-2.5-flash-native-audio-latest';

interface TtsRoute {
  transport: 'interactions' | 'generateContent' | 'live';
  model: TtsModelId;
  key: string;
}

interface ModelCooldown {
  until: number;
  isDaily: boolean;
  message: string;
}

interface CachedTtsResult {
  wavBuffer: Buffer;
  mimeType: string;
  modelUsed: TtsModelId;
  usedFallback: boolean;
  createdAt: number;
}

const modelCooldowns = new Map<string, ModelCooldown>();
const MAX_CACHED_TTS_RESULTS = 40;
const TTS_RESULT_TTL_MS = 30 * 60 * 1000;
const ttsResultCache = new Map<string, CachedTtsResult>();

function pruneTtsResultCache() {
  const now = Date.now();
  for (const [k, v] of ttsResultCache.entries()) {
    if (now - v.createdAt > TTS_RESULT_TTL_MS) ttsResultCache.delete(k);
  }
  while (ttsResultCache.size > MAX_CACHED_TTS_RESULTS) {
    const oldest = ttsResultCache.keys().next().value;
    if (!oldest) break;
    ttsResultCache.delete(oldest);
  }
}

const TTS_REQUEST_TIMEOUT_MS = 40000;

async function synthesizeWithLive(params: {
  model: 'gemini-4-live' | 'gemini-2.5-flash-native-audio-latest';
  text: string;
  style: string;
  voiceName: string;
}): Promise<{ wavBuffer: Buffer; mimeType: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('api_key_invalid: GEMINI_API_KEY is not configured');
  }

  const chunks: Buffer[] = [];
  let finished = false;
  const sessionRef: { current: { close: () => void } | null } = { current: null };

  const systemInstruction = [
    'You are a verbatim text-to-speech voice actor.',
    `Performance style and pace: ${params.style}.`,
    'Read ONLY the exact text the user sends aloud, word for word, in its exact script and language.',
    'Do NOT answer questions, do NOT greet, do NOT comment, do NOT translate, and do NOT add any extra words before or after the text.',
  ].join(' ');

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          reject(new Error('request_timeout: Live TTS generation exceeded 45s limit'));
        }
      }, 45000);

      audioAi.live
        .connect({
          model: params.model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: params.voiceName },
              },
            },
            systemInstruction,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const sc = message.serverContent;
              for (const part of sc?.modelTurn?.parts ?? []) {
                if (part?.inlineData?.data) {
                  chunks.push(Buffer.from(part.inlineData.data, 'base64'));
                }
              }
              if (sc?.turnComplete && !finished) {
                finished = true;
                clearTimeout(timer);
                resolve();
              }
            },
            onerror: (event: ErrorEvent) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                reject(new Error(event?.message || `Live WS error on ${params.model}`));
              }
            },
            onclose: (event: CloseEvent) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                if (chunks.length > 0) {
                  resolve();
                } else {
                  reject(
                    new Error(
                      `Live WS closed (${event?.code ?? 'unknown'}): ${event?.reason || 'no audio returned'}`
                    )
                  );
                }
              }
            },
          },
        })
        .then((connected) => {
          sessionRef.current = connected;
          if (finished) {
            try {
              connected.close();
            } catch {
              // ignore close errors
            }
            return;
          }
          connected.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: params.text }] }],
            turnComplete: true,
          });
        })
        .catch((err) => {
          if (!finished) {
            finished = true;
            clearTimeout(timer);
            reject(err);
          }
        });
    });
  } finally {
    try {
      sessionRef.current?.close();
    } catch {
      // ignore close errors
    }
  }

  const pcm = Buffer.concat(chunks);
  if (pcm.length === 0) {
    throw new Error(`No audio chunks returned by ${params.model}`);
  }
  const wavBuffer = ensureWavBuffer(pcm, 24000, 1, 16);
  return { wavBuffer, mimeType: 'audio/wav' };
}

async function synthesizeWithRoute(params: {
  route: TtsRoute;
  text: string;
  style: string;
  speechEntry: { voice: string; language?: string };
}): Promise<{ wavBuffer: Buffer; mimeType: string }> {
  if (params.route.transport === 'live') {
    return synthesizeWithLive({
      model:
        params.route.model === 'gemini-2.5-flash-native-audio-latest'
          ? 'gemini-2.5-flash-native-audio-latest'
          : 'gemini-4-live',
      text: params.text,
      style: params.style,
      voiceName: params.speechEntry.voice,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    throw new Error('api_key_invalid: GEMINI_API_KEY is not configured');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TTS_REQUEST_TIMEOUT_MS);
  let res: globalThis.Response;

  try {
    if (params.route.transport === 'generateContent') {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${params.route.model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: params.text }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: params.speechEntry.voice },
                },
              },
            },
          }),
          signal: controller.signal,
        }
      );
    } else {
      // gemini-3.1-flash-tts-preview rejects speech_metadata annotations, so send plain text.
      const inputPayload =
        params.route.model === 'gemini-3.1-flash-tts-preview'
          ? params.text
          : [
              {
                type: 'text',
                text: params.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: params.style,
                  },
                ],
              },
            ];

      res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          model: params.route.model,
          input: inputPayload,
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [params.speechEntry],
          },
          stream: false,
          store: false,
        }),
        signal: controller.signal,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (controller.signal.aborted || msg.toLowerCase().includes('abort')) {
      throw new Error('request_timeout: TTS generation exceeded 40s limit');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = {};
  }

  if (!res.ok) {
    const errObj = parsed.error as Record<string, unknown> | undefined;
    const msg = typeof errObj?.message === 'string' ? errObj.message : rawText.slice(0, 300);
    if (res.status === 429) {
      const { isDaily, cooldownMs } = parseRateLimitCooldownMs(msg);
      modelCooldowns.set(params.route.key, {
        until: Date.now() + cooldownMs,
        isDaily,
        message: msg,
      });
    }
    const err = new Error(`HTTP ${res.status}: ${msg}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  if (params.route.transport === 'generateContent') {
    const extracted = extractGenerateContentAudio(parsed);
    if (!extracted) {
      throw new Error(`No audio data returned by ${params.route.key}`);
    }
    const rawBuffer = Buffer.from(extracted.data, 'base64');
    const wavBuffer = ensureWavBuffer(rawBuffer, extracted.sampleRate, 1, 16);
    return { wavBuffer, mimeType: 'audio/wav' };
  }

  const extracted = extractInteractionAudio(parsed);
  if (!extracted) {
    throw new Error(`No audio data returned by ${params.route.key}`);
  }

  // Ensure every response is wrapped in a standard playable RIFF WAV header (24kHz mono 16-bit PCM).
  const rawBuffer = Buffer.from(extracted.data, 'base64');
  const wavBuffer = ensureWavBuffer(rawBuffer, 24000, 1, 16);
  return { wavBuffer, mimeType: 'audio/wav' };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '28mb' }));

  app.get('/api/voices', (_req: Request, res: Response) => {
    res.json({ count: VOICE_PRESETS.length, voices: VOICE_PRESETS });
  });

  app.get('/api/tts/file/:id', (req: Request, res: Response) => {
    pruneAudioCache();
    const id = String(req.params.id || '');
    const entry = audioDownloadCache.get(id);
    if (!entry) {
      res.status(404).send('فایلە دەنگییەکە بەسەرچووە؛ تکایە دووبارە دەنگ دروست بکەرەوە.');
      return;
    }
    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`);
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(entry.buffer);
  });

  app.post('/api/tts', requireFirebaseAuth, async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const text = typeof body.text === 'string' ? body.text : '';
    const voiceId = typeof body.voiceId === 'string' ? body.voiceId : '';
    const speed: SpeedOptionValue =
      body.speed === 'slow' || body.speed === 'normal' || body.speed === 'brisk' || body.speed === 'fast'
        ? body.speed
        : 'normal';
    const customStyle = typeof body.customStyle === 'string' ? body.customStyle.slice(0, 300) : '';
    const language = typeof body.language === 'string' ? body.language : 'auto';
    // Only attempt the heavier expressive model when the user explicitly opts in
    // or inserts vocal tags (<breath>, <laugh>, <gasp>, <sigh>).
    const wantsExpressive = body.expressiveMode === true || hasVocalTags(text);

    const validation = validateTtsInput(text, voiceId);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const voice = VOICE_PRESETS.find((v) => v.id === voiceId);
    if (!voice) {
      res.status(400).json({ error: 'دەنگی هەڵبژێردراو نەدۆزرایەوە.' });
      return;
    }

    const styleDirective = buildStyleDirective(voice.stylePrompt, speed, customStyle);

    // Only pass BCP-47 language code when explicitly selected and standard; omit for auto/Kurdish to let model read naturally
    const standardLanguageCodes = new Set(['ar', 'fa', 'tr', 'en-US']);
    const speechEntry: { voice: string; language?: string } = {
      voice: voice.geminiVoice,
    };
    if (standardLanguageCodes.has(language)) {
      speechEntry.language = language;
    }

    const languageInstruction =
      language === 'ckb'
        ? ' Read naturally in Central Kurdish (Sorani) pronunciation.'
        : language === 'kmr'
          ? ' Read naturally in Northern Kurdish (Kurmanji / Badini) pronunciation.'
          : '';
    const fullStyle = `${styleDirective}${languageInstruction}`.trim();
    const cleanText = text.trim();

    // Serve repeated identical requests from short-lived server cache to respond in ~10ms and save API quota.
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${voice.id}|${speed}|${language}|${wantsExpressive}|${customStyle}|${cleanText}`)
      .digest('hex');
    pruneTtsResultCache();
    const cached = ttsResultCache.get(cacheKey);
    if (cached) {
      const downloadId = storeAudioForDownload(cached.wavBuffer, cached.mimeType, `dangsaz-${voice.id}.wav`);
      res.json({
        audioBase64: cached.wavBuffer.toString('base64'),
        mimeType: cached.mimeType,
        downloadUrl: `/api/tts/file/${downloadId}`,
        modelUsed: cached.modelUsed,
        usedFallback: cached.usedFallback,
        voiceId: voice.id,
        voiceName: voice.name,
        geminiVoice: voice.geminiVoice,
      });
      return;
    }

    const r38Lite: TtsRoute = { transport: 'interactions', model: 'gemini-3.8-flash-lite-tts', key: 'interactions:3.8-lite' };
    const r38Flash: TtsRoute = { transport: 'interactions', model: 'gemini-3.8-flash-tts', key: 'interactions:3.8-flash' };
    const rLive4: TtsRoute = { transport: 'live', model: 'gemini-4-live', key: 'live:gemini-4-live' };
    const rLive25: TtsRoute = { transport: 'live', model: 'gemini-2.5-flash-native-audio-latest', key: 'live:gemini-2.5-native' };
    const r31Int: TtsRoute = { transport: 'interactions', model: 'gemini-3.1-flash-tts-preview', key: 'interactions:3.1-flash' };
    const r31Gen: TtsRoute = { transport: 'generateContent', model: 'gemini-3.1-flash-tts-preview', key: 'generateContent:3.1-flash' };

    // Order places high-quota real-time Live audio engines immediately after 3.8 TTS so the app works
    // seamlessly even when Free Tier daily TTS quotas are exhausted.
    const candidateRoutes: TtsRoute[] = wantsExpressive
      ? [r38Flash, rLive4, rLive25, r38Lite, r31Int, r31Gen]
      : [r38Lite, rLive4, rLive25, r31Int, r31Gen, r38Flash];
    const preferredKey = candidateRoutes[0].key;

    const now = Date.now();
    const activeRoutes = candidateRoutes.filter((r) => {
      const cd = modelCooldowns.get(r.key);
      return !cd || cd.until <= now;
    });

    if (activeRoutes.length === 0) {
      const anyDaily = Array.from(modelCooldowns.values()).some((cd) => cd.isDaily);
      res.status(429).json({
        error: anyDaily
          ? 'سنووری ڕۆژانەی مۆدێلی دەنگ لەسەر ئەم کلیلە خۆڕاییە تەواو بووە (١٠ داواکاری/ڕۆژ). تکایە دواتر تاقی بکەرەوە یان لە ڕێکخستنی پڕۆژە ئاستی کلیلەکە بەرز بکەرەوە.'
          : 'داواکارییەکان لەم خولەکەدا زۆر بوون. تکایە چەند چرکەیەکی تر دووبارە هەوڵبدەرەوە.',
      });
      return;
    }

    let lastErr: unknown = null;
    for (const route of activeRoutes) {
      try {
        const { wavBuffer, mimeType } = await synthesizeWithRoute({
          route,
          text: cleanText,
          style: fullStyle,
          speechEntry,
        });

        const usedFallback = route.key !== preferredKey;
        ttsResultCache.set(cacheKey, {
          wavBuffer,
          mimeType,
          modelUsed: route.model,
          usedFallback,
          createdAt: Date.now(),
        });

        const safeFileBase = `dangsaz-${voice.id}`;
        const downloadId = storeAudioForDownload(wavBuffer, mimeType, `${safeFileBase}.wav`);

        res.json({
          audioBase64: wavBuffer.toString('base64'),
          mimeType,
          downloadUrl: `/api/tts/file/${downloadId}`,
          modelUsed: route.model,
          usedFallback,
          voiceId: voice.id,
          voiceName: voice.name,
          geminiVoice: voice.geminiVoice,
        });
        return;
      } catch (err) {
        lastErr = err;
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const status = (err as { status?: number })?.status;
        // Stop immediately on invalid API key (401/403); otherwise try the next healthy route.
        if (status === 401 || status === 403 || msg.includes('api_key_invalid')) {
          break;
        }
      }
    }

    const formatted = formatGeminiError(lastErr);
    res.status(formatted.status).json({ error: formatted.message });
  });

  app.post('/api/transcribe', requireFirebaseAuth, async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'audio/webm';
    const language = typeof body.language === 'string' ? body.language : 'auto';
    const includePunctuation = body.includePunctuation !== false;

    if (!audioBase64) {
      res.status(400).json({ error: 'تکایە سەرەتا دەنگێک تۆمار بکە یان فایلێک هەڵبژێرە.' });
      return;
    }

    const estimatedBytes = Math.floor((audioBase64.length * 3) / 4);
    if (estimatedBytes > MAX_AUDIO_BYTES) {
      res.status(413).json({ error: 'قەبارەی دەنگەکە زۆر گەورەیە؛ تکایە فایلێکی کەمتر لە ١٨ مێگابایت هەڵبژێرە.' });
      return;
    }

    const allowedMimes = new Set([
      'audio/mp3',
      'audio/wav',
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/aac',
      'audio/flac',
    ]);
    const safeMime = allowedMimes.has(mimeType) ? mimeType : 'audio/webm';

    const languageHints: Record<string, string> = {
      ckb: 'The audio is spoken in Central Kurdish (Sorani). Transcribe accurately in standard Kurdish Sorani Arabic script (ئەلفوبێی کوردی).',
      kmr: 'The audio is spoken in Northern Kurdish (Badini / Kurmanji). Transcribe faithfully in the natural Kurdish script.',
      ar: 'The audio is spoken in Arabic. Transcribe accurately in Arabic script.',
      fa: 'The audio is spoken in Persian (Farsi). Transcribe accurately in Persian script.',
      tr: 'The audio is spoken in Turkish. Transcribe accurately in Turkish.',
      'en-US': 'The audio is spoken in English. Transcribe accurately in English.',
      auto: 'Automatically detect the spoken language (pay special attention to Central Kurdish/Sorani, Kurmanji, Arabic, Persian, Turkish, or English) and transcribe faithfully in its native script.',
    };

    const promptText = [
      'Transcribe this audio accurately word-for-word. Output only the transcription text with no commentary or introduction.',
      languageHints[language] || languageHints.auto,
      includePunctuation
        ? 'Include natural punctuation (، . ؟ !) and paragraph breaks where appropriate.'
        : 'Keep transcription plain without extra punctuation.',
    ].join(' ');

    try {
      const interaction = (await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: safeMime,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        stream: false,
        store: false,
      } as Parameters<typeof audioAi.interactions.create>[0])) as {
        output_text?: string;
      };

      const transcript = (interaction.output_text ?? '').trim();
      if (!transcript) {
        res.status(422).json({ error: 'هیچ قسەیەکی ڕوون لەم تۆمارە دەنگییەدا نەدۆزرایەوە.' });
        return;
      }

      const words = transcript.split(/\s+/).filter(Boolean).length;
      res.json({
        text: transcript,
        wordCount: words,
        modelUsed: 'gemini-3.5-transcribe',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  app.get('/manifest.webmanifest', (req: Request, res: Response, next) => {
    res.type('application/manifest+json');
    const manifestPath = isProd
      ? path.join(distDir, 'manifest.webmanifest')
      : path.resolve(__dirname, 'public', 'manifest.webmanifest');
    if (fs.existsSync(manifestPath)) {
      res.sendFile(manifestPath);
      return;
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Dangsaz server listening on http://localhost:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
